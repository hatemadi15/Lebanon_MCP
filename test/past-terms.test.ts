import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import type { CatalogSnapshot, Course, Section, Term } from '../src/domain/types.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { createApp } from '../src/http/app.js';
import { ingestResis, type SnapshotStore } from '../src/ingest/resis.js';
import { resolveTerm, withStatus } from '../src/mcp/server.js';
import { MemoryRateLimiter } from '../src/security/rate-limit.js';
import type { ResisSource } from '../src/sources/resis/client.js';
import type { ResisInstitution, ResisSemester } from '../src/sources/resis/parse.js';
import { resisRaw } from './helpers.js';

/**
 * Past terms answer history questions ("was EECE 503F offered before, and who taught it?") but are
 * never used for planning. The newest two terms with data at each university are current.
 */
const TERMS: Term[] = [
  { code: '202720', name: 'Spring 2026-2027', viewOnly: null },
  { code: '202710', name: 'Fall 2026-2027', viewOnly: null },
  { code: '202620', name: 'Spring 2025-2026', viewOnly: null },
  { code: '202610', name: 'Fall 2025-2026', viewOnly: null },
];

const course = (key: string, title: string): Course => {
  const [subject, number] = key.split(' ') as [string, string];
  return { key, subject, number, title, credits: 3, attributes: [] } as unknown as Course;
};
const section = (termCode: string, crn: string, key: string, title: string, instructors: string[]): Section => {
  const [subject, number] = key.split(' ') as [string, string];
  return {
    id: `${termCode}:${crn}`,
    termCode,
    crn,
    subject,
    courseNumber: number,
    courseKey: key,
    section: '1',
    title,
    scheduleType: 'Lecture',
    credits: 3,
    attributes: [],
    levels: ['Undergraduate'],
    campus: 'Main Campus',
    instructionalMethod: null,
    meetings: [{ days: ['T', 'R'], start: 750, end: 825, location: null, scheduleType: 'Lecture', startDate: null, endDate: null, instructors }],
    instructors,
    seats: { capacity: 30, enrolled: 30, remaining: 0, waitlistCapacity: null, waitlistEnrolled: null },
    restrictions: [],
    updatedAt: null,
  } as unknown as Section;
};
const snapshot = (term: Term, rows: [key: string, title: string, instructors: string[]][]): CatalogSnapshot =>
  ({
    institution: 'AUB',
    source: 'Resis (resis.org), test snapshot',
    sourceUrl: 'https://resis.org',
    term,
    fetchedAt: '2026-11-13T20:00:00Z',
    courses: rows.map(([k, t]) => course(k, t)),
    sections: rows.map(([k, t, who], i) => section(term.code, `${term.code.slice(-3)}${10 + i}`, k, t, who)),
    linkRules: [],
  }) as unknown as CatalogSnapshot;

const catalog = MemoryCatalog.fromFixtures([
  { terms: TERMS, snapshot: snapshot(TERMS[0]!, [['EECE 230', 'Intro to Programming', ['Ali Haidar']]]) },
  {
    terms: TERMS,
    snapshot: snapshot(TERMS[1]!, [
      ['EECE 230', 'Intro to Programming', ['Ali Haidar']],
      ['EECE 503G', 'Sp.Tp.in Ethical Hacking', ['Rana Khalil']],
    ]),
  },
  // A past term: Spring 2025-2026 is loaded, Fall 2025-2026 is listed without data.
  {
    terms: TERMS,
    snapshot: snapshot(TERMS[2]!, [
      ['EECE 230', 'Intro to Programming', ['Ali Haidar']],
      ['EECE 503F', 'Sp.Tp: Data Center Networking', ['Jane Doe']],
    ]),
  },
]);

const app = createApp({
  config: loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://planner.test' } as NodeJS.ProcessEnv),
  catalog,
  rateLimiter: new MemoryRateLimiter(),
});
async function call(name: string, args: Record<string, unknown>, path = '/mcp') {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`https://planner.test${path}`), { fetch: async (url, init) => app.fetch(new Request(url, init)) }));
  const r = await client.callTool({ name, arguments: args });
  return { isError: Boolean(r.isError), data: r.structuredContent as Record<string, any>, text: JSON.stringify(r.content) };
}

describe('current and past terms', () => {
  it('treats the newest two terms with data at each university as current', async () => {
    const statuses = withStatus(await catalog.listTerms('AUB')).map((t) => [t.code, t.status]);
    expect(statuses).toEqual([
      ['202720', 'current'],
      ['202710', 'current'],
      ['202620', 'past'],
      ['202610', 'not loaded'],
    ]);
    // Universities are counted separately.
    const mixed = withStatus([
      { institution: 'LAU', code: '202630', name: 'Summer 2026', viewOnly: null, source: 'x', sourceUrl: null, fetchedAt: '2026-11-11T00:00:00Z' },
      { institution: 'AUB', code: '202720', name: 'Spring 2026-2027', viewOnly: null, source: 'x', sourceUrl: null, fetchedAt: '2026-11-11T00:00:00Z' },
    ]);
    expect(mixed.map((t) => t.status)).toEqual(['current', 'current']);
  });

  it('list_terms marks each term and explains what past terms are for', async () => {
    const { data } = await call('list_terms', { institution: 'AUB' });
    expect(data.terms.map((t: { code: string; status: string }) => [t.code, t.status])).toEqual([
      ['202720', 'current'],
      ['202710', 'current'],
      ['202620', 'past'],
      ['202610', 'not loaded'],
    ]);
    expect(data.status_note).toMatch(/never use a past term for planning/);
  });

  it('reads a bare season as the current term, and a named year as that term', async () => {
    const spring = await resolveTerm(catalog, 'AUB', 'spring');
    expect(typeof spring === 'string' ? spring : spring.code).toBe('202720');
    const spring2026 = await resolveTerm(catalog, 'AUB', 'Spring 2026');
    expect(typeof spring2026 === 'string' ? spring2026 : [spring2026.code, spring2026.status]).toEqual(['202620', 'past']);
    const notLoaded = await resolveTerm(catalog, 'AUB', 'Fall 2025-2026');
    expect(notLoaded).toMatch(/Current terms: 202720 \(Spring 2026-2027\), 202710 \(Fall 2026-2027\)\. Past terms, for history only: 202620/);
  });

  it('never builds or checks a schedule for a past term, and points to the current ones', async () => {
    for (const [tool, args] of [
      ['generate_schedules', { term: 'Spring 2025-2026', required_courses: ['EECE 230'] }],
      ['check_conflicts', { term: 'Spring 2025-2026', crns: ['62010'] }],
    ] as const) {
      for (const path of ['/mcp', '/public/mcp']) {
        const { isError, text } = await call(tool, args, path);
        expect(isError, `${tool} ${path}`).toBe(true);
        expect(text).toMatch(/Spring 2025-2026 is a past term/);
        expect(text).toMatch(/current terms: Spring 2026-2027 \(202720\), Fall 2026-2027 \(202710\)/);
      }
    }
    // The same request for a current term works.
    const ok = await call('generate_schedules', { term: 'Spring 2026-2027', required_courses: ['EECE 230'] });
    expect(ok.isError).toBe(false);
    expect(ok.data.found).toBe(1);
  });

  it('answers history questions from past terms, labelled as past', async () => {
    const { isError, data } = await call('get_sections', { term: 'Spring 2025-2026', course: 'EECE 503F' });
    expect(isError).toBe(false);
    expect(data.term_status).toBe('past');
    expect(data.past_term_note).toMatch(/kept for history/);
    expect(data.sections[0].instructors).toEqual(['Jane Doe']);

    const current = await call('get_sections', { term: 'Spring 2026-2027', course: 'EECE 230' });
    expect(current.data.term_status).toBeUndefined();
  });

  it('get_course_info says when a course was last offered and who taught it', async () => {
    const { isError, data } = await call('get_course_info', { course: 'EECE 503F' });
    expect(isError).toBe(false);
    expect(data.offered).toEqual([]);
    expect(data.offered_note).toBe('No sections in Spring 2026-2027 or Fall 2026-2027. Last offered in Spring 2025-2026, taught by Jane Doe.');
    expect(data.offered_before).toEqual([
      { term: '202620', term_name: 'Spring 2025-2026', sections: 1, instructors: ['Jane Doe'], section_titles: ['Sp.Tp: Data Center Networking'] },
    ]);
    expect(data.history_note).toBe('Past terms loaded: Spring 2025-2026. Earlier offerings are not known here. Past terms are history, not for planning.');
  });

  it('get_course_info says plainly when a course ran in no past term either', async () => {
    const { data } = await call('get_course_info', { course: 'EECE 503Z' });
    expect(data.offered_note).toBe('No sections in Spring 2026-2027 or Fall 2026-2027. No sections in Spring 2025-2026 either.');
    expect(data.offered_before).toBeUndefined();
    expect(data.same_number_offered[0].courses.map((c: { course: string }) => c.course)).toEqual(['EECE 503G']);
  });

  it('current offerings name their instructors too', async () => {
    const { data } = await call('get_course_info', { course: 'EECE 230' });
    expect(data.offered.map((o: { term: string; instructors: string[] }) => [o.term, o.instructors])).toEqual([
      ['202720', ['Ali Haidar']],
      ['202710', ['Ali Haidar']],
    ]);
    expect(data.offered_before).toEqual([
      { term: '202620', term_name: 'Spring 2025-2026', sections: 1, instructors: ['Ali Haidar'], section_titles: ['Intro to Programming'] },
    ]);
  });

  it('a course missing this term points to past terms that had it', async () => {
    const { data } = await call('get_sections', { term: 'Fall 2026-2027', course: 'EECE 503F' });
    expect(data.offered).toBe(false);
    expect(data.offered_in_other_terms).toEqual([{ term: '202620', term_name: 'Spring 2025-2026', status: 'past' }]);
  });
});

// ---- Daily sync: current terms first, then past terms within a time budget ----------------------

const SEMESTERS: ResisSemester[] = [
  { code: '202720', name: 'Spring 2026-2027', lastUpdate: '2026-11-15T22:45:24Z' },
  { code: '202710', name: 'Fall 2026-2027', lastUpdate: '2026-11-16T01:00:30Z' },
  { code: '202630', name: 'Summer 2025-2026', lastUpdate: '2026-08-30T10:00:00Z' },
  { code: '202620', name: 'Spring 2025-2026', lastUpdate: '2026-06-01T10:00:00Z' },
  { code: '202610', name: 'Fall 2025-2026', lastUpdate: '2026-01-20T10:00:00Z' },
];

/** A Resis stand-in that records downloads. Any semester returns a real saved response. */
function fakeSource() {
  const downloads: string[] = [];
  const source: ResisSource & { requests: number } = {
    requests: 0,
    async semesters() {
      this.requests++;
      return SEMESTERS;
    },
    async semester(inst: ResisInstitution, code: string) {
      this.requests++;
      downloads.push(`${inst} ${code}`);
      return resisRaw(inst === 'AUB' ? 'aub_202720.json' : 'lau_202710.json');
    },
  };
  return { source, downloads };
}
function memoryStore(): SnapshotStore {
  const saved = new Map<string, { fetchedAt: string; sections: number }>();
  return {
    async current(inst, code) {
      return saved.get(`${inst}:${code}`) ?? { fetchedAt: null, sections: 0 };
    },
    async save(snapshot) {
      saved.set(`${snapshot.institution}:${snapshot.term.code}`, { fetchedAt: snapshot.fetchedAt, sections: snapshot.sections.length });
    },
  };
}

describe('syncing past terms', () => {
  it('syncs every current term first, then past ones newest first, alternating universities', async () => {
    const { source, downloads } = fakeSource();
    const results = await ingestResis(source, memoryStore(), { institutions: ['AUB', 'LAU'], termsPerUni: 2, pastTermsPerUni: 2 });
    expect(downloads).toEqual(['AUB 202720', 'AUB 202710', 'LAU 202720', 'LAU 202710', 'AUB 202630', 'LAU 202630', 'AUB 202620', 'LAU 202620']);
    expect(results.filter((r) => r.past).map((r) => `${r.institution} ${r.term}`)).toEqual(['AUB 202630', 'LAU 202630', 'AUB 202620', 'LAU 202620']);
    expect(results.every((r) => r.status === 'updated')).toBe(true);
  });

  it('downloads a past term once: later runs skip it without a request', async () => {
    const store = memoryStore();
    await ingestResis(fakeSource().source, store, { institutions: ['AUB'], termsPerUni: 2, pastTermsPerUni: 3 });
    const again = fakeSource();
    const results = await ingestResis(again.source, store, { institutions: ['AUB'], termsPerUni: 2, pastTermsPerUni: 3 });
    expect(results.map((r) => r.status)).toEqual(['up-to-date', 'up-to-date', 'up-to-date', 'up-to-date', 'up-to-date']);
    expect(again.downloads).toEqual([]);
    expect(again.source.requests).toBe(1); // the semester list only
  });

  it('leaves past downloads for the next run once the time budget is spent, but always syncs current terms', async () => {
    const { source, downloads } = fakeSource();
    const results = await ingestResis(source, memoryStore(), {
      institutions: ['AUB', 'LAU'],
      termsPerUni: 2,
      pastTermsPerUni: 2,
      deadline: 1000,
      now: () => 5000,
    });
    expect(downloads).toEqual(['AUB 202720', 'AUB 202710', 'LAU 202720', 'LAU 202710']);
    expect(results.filter((r) => r.past).map((r) => r.status)).toEqual(['deferred', 'deferred', 'deferred', 'deferred']);
  });
});
