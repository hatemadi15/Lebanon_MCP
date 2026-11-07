import { describe, expect, it } from 'vitest';
import { ResisApiError, ResisClient } from '../src/sources/resis/client.js';
import { ingestResis, postgresSnapshotStore } from '../src/ingest/resis.js';
import { loadTermSnapshot } from '../src/data/postgres.js';
import { createTestDb } from '../src/data/pglite.js';
import { resisRaw } from './helpers.js';

const KEY = 'test-key-not-real';

function fakeResis(opts: { lastUpdate?: string; status?: number; courses?: (data: any) => any } = {}) {
  const calls: { url: URL; key: string | null; method: string; body: Record<string, string>; at: number }[] = [];
  let clock = 0;
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, string>;
    calls.push({ url, key: new Headers(init?.headers).get('x-api-key'), method: init?.method ?? 'GET', body, at: clock });
    if (opts.status) return new Response('nope', { status: opts.status });
    const uni = body.uniId === '1' ? 'aub' : 'lau';
    const semester = body.method === 'getSemester' ? body.semesterId : undefined;
    if (!semester) {
      const list = resisRaw(`${uni}_semesters.json`);
      if (opts.lastUpdate) list[0].lastUpdate = opts.lastUpdate;
      return Response.json(list);
    }
    try {
      const data = resisRaw(`${uni}_${semester}.json`);
      return Response.json(opts.courses ? opts.courses(data) : data);
    } catch {
      return new Response('not found', { status: 404 });
    }
  }) as typeof fetch;
  const client = new ResisClient({
    baseUrl: 'https://resis.example/api/',
    apiKey: KEY,
    minDelayMs: 13_000,
    fetchImpl,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
  });
  return { client, calls };
}

describe('Resis client', () => {
  it('speaks the Resis protocol: POST JSON, key in X-API-Key only, paced', async () => {
    const { client, calls } = fakeResis();
    await client.semesters('AUB');
    await client.semester('AUB', '202720');
    expect(calls.map((c) => [c.method, c.body])).toEqual([
      ['POST', { method: 'listSemesters', uniId: '1' }],
      ['POST', { method: 'getSemester', uniId: '1', semesterId: '202720' }],
    ]);
    expect(calls.every((c) => c.key === KEY && c.url.search === '')).toBe(true);
    expect(calls[1]!.at - calls[0]!.at).toBeGreaterThanOrEqual(13_000);
  });

  it('fails clearly on a rejected key without echoing it', async () => {
    const { client } = fakeResis({ status: 401 });
    const err = await client.semesters('AUB').catch((e) => e);
    expect(err).toBeInstanceOf(ResisApiError);
    expect(err.message).toBe('Resis rejected the API key (HTTP 401)');
    expect(() => new ResisClient({ baseUrl: 'https://x.example/', apiKey: '', minDelayMs: 1000 })).toThrow(/RESIS_API_KEY/);
  });
});

describe('Resis ingestion', () => {
  it('loads the newest semesters, then skips them until lastUpdate changes', async () => {
    const { as } = await createTestDb();
    const store = postgresSnapshotStore(as('planner_ingest'));
    const { client, calls } = fakeResis();
    const first = await ingestResis(client, store, { institutions: ['AUB', 'LAU'], termsPerUni: 1 });
    expect(first.map((r) => [r.institution, r.term, r.status])).toEqual([
      ['AUB', '202720', 'updated'],
      ['LAU', '202710', 'updated'],
    ]);
    const snap = await loadTermSnapshot(as('planner_app'), 'AUB', '202720');
    expect(snap!.fetchedAt).toBe('2026-11-06T18:15:25.000Z');
    expect(snap!.linkRules.find((r) => r.courseKey === 'MATH 201')!.basis).toBe('resis');
    expect(calls).toHaveLength(4); // 2 semester lists + 2 semesters

    const second = await ingestResis(client, store, { institutions: ['AUB', 'LAU'], termsPerUni: 1 });
    expect(second.map((r) => r.status)).toEqual(['up-to-date', 'up-to-date']);
    expect(calls).toHaveLength(6); // only the 2 semester lists

    const newer = fakeResis({ lastUpdate: '2026-11-06 19:15:25' });
    const third = await ingestResis(newer.client, store, { institutions: ['AUB'], termsPerUni: 1 });
    expect(third[0]!.status).toBe('updated');
  });

  it('refuses to replace stored data with a much smaller response, and survives a missing semester', async () => {
    const { as } = await createTestDb();
    const store = postgresSnapshotStore(as('planner_ingest'));
    await ingestResis(fakeResis().client, store, { institutions: ['AUB'], termsPerUni: 1 });
    const shrunk = fakeResis({
      lastUpdate: '2026-11-06 20:00:00',
      courses: (d) => ({ ...d, courses: Object.fromEntries(Object.entries(d.courses).slice(0, 5)) }),
    });
    const r = await ingestResis(shrunk.client, store, { institutions: ['AUB'], termsPerUni: 1 });
    expect(r[0]).toMatchObject({ status: 'refused-shrink', sections: 5, previousSections: 88 });
    const forced = await ingestResis(shrunk.client, store, { institutions: ['AUB'], termsPerUni: 1, force: true });
    expect(forced[0]!.status).toBe('updated');

    const missing = await ingestResis(fakeResis().client, store, { institutions: ['AUB'], terms: ['202620'] });
    expect(missing[0]).toMatchObject({ status: 'error', term: '202620' });
  });
});
