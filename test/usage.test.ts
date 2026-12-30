import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { createTestDb } from '../src/data/pglite.js';
import { MemoryUsageCounter, PostgresUsageCounter, type UsageCounter } from '../src/data/usage.js';
import { createApp } from '../src/http/app.js';
import { TOOL_NAMES } from '../src/mcp/server.js';
import { MemoryRateLimiter } from '../src/security/rate-limit.js';
import { loadFixture } from './helpers.js';

/** Daily tool-call counts: how often the planner is used, with nothing about who used it. */
const { terms, snapshot } = loadFixture();
const appWith = (usage?: UsageCounter) =>
  createApp({
    config: loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://planner.test' } as NodeJS.ProcessEnv),
    catalog: MemoryCatalog.fromSnapshot(snapshot, terms),
    rateLimiter: new MemoryRateLimiter(),
    usage,
  });
async function connect(app: ReturnType<typeof appWith>, path: string) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`https://planner.test${path}`), { fetch: async (url, init) => app.fetch(new Request(url, init)) }));
  return client;
}

describe('tool-call counter', () => {
  it('knows every tool the full edition serves', async () => {
    const client = await connect(appWith(), '/mcp');
    const served = (await client.listTools()).tools.map((t) => t.name).sort();
    expect([...TOOL_NAMES].sort()).toEqual(served);
  });

  it('counts calls per edition and tool, and nothing else', async () => {
    const usage = new MemoryUsageCounter();
    const app = appWith(usage);
    const pub = await connect(app, '/public/mcp');
    await pub.callTool({ name: 'list_terms', arguments: {} });
    await pub.callTool({ name: 'list_terms', arguments: { institution: 'AUB' } });
    const full = await connect(app, '/mcp');
    await full.callTool({ name: 'search_courses', arguments: { term: '202710', query: 'MATH' } });
    // A name the server doesn't have is never stored.
    await full.callTool({ name: 'not_a_tool', arguments: {} }).catch(() => undefined);
    expect(Object.fromEntries(usage.counts)).toEqual({ 'public:list_terms': 2, 'full:search_courses': 1 });
  });

  it('never lets a counting failure affect the reply', async () => {
    const broken: UsageCounter = { record: async () => Promise.reject(new Error('database down')) };
    const client = await connect(appWith(broken), '/public/mcp');
    const r = await client.callTool({ name: 'list_terms', arguments: {} });
    expect(r.isError).toBeFalsy();
  });

  it('adds up calls per day in Postgres, as the app role', async () => {
    const { as } = await createTestDb();
    const counter = new PostgresUsageCounter(as('planner_app'));
    await counter.record('public', ['list_terms', 'list_terms', 'generate_schedules']);
    await counter.record('public', ['list_terms']);
    await counter.record('full', ['list_terms']);
    const rows = await as('planner_app').query<{ edition: string; tool: string; calls: number }>(
      `select edition, tool, calls from planner.tool_usage order by edition, tool`,
    );
    expect(rows).toEqual([
      { edition: 'full', tool: 'list_terms', calls: 1 },
      { edition: 'public', tool: 'generate_schedules', calls: 1 },
      { edition: 'public', tool: 'list_terms', calls: 3 },
    ]);
    // The table has no column that could hold a user, address or question.
    const cols = await as('planner_app').query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'planner' and table_name = 'tool_usage' order by ordinal_position`,
    );
    expect(cols.map((c) => c.column_name)).toEqual(['day', 'edition', 'tool', 'calls']);
  });
});
