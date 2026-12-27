import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { BUNDLED_FIXTURES } from '../src/data/fixtures.js';
import { createApp, type AuthIntegration } from '../src/http/app.js';
import { page, smart } from '../src/http/pages.js';
import { MemoryRateLimiter } from '../src/security/rate-limit.js';
import { loadFixture } from './helpers.js';

const config = loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://planner.test' } as NodeJS.ProcessEnv);
const { terms, snapshot } = loadFixture();
const catalog = MemoryCatalog.fromSnapshot(snapshot, terms);

// Sign-in always comes with an account store in production; tests that enable auth get a stub.
const stubAccounts = {
  saveSchedule: async () => {
    throw new Error('not used');
  },
  listSchedules: async () => [],
  deleteAllData: async () => ({ savedSchedulesDeleted: 0 }),
};

function makeApp(opts: { auth?: AuthIntegration; ipLimit?: number } = {}) {
  return createApp({
    config: { ...config, RATE_LIMIT_PER_MINUTE_IP: opts.ipLimit ?? 1000 },
    catalog,
    rateLimiter: new MemoryRateLimiter(),
    auth: opts.auth,
    accounts: opts.auth ? stubAccounts : undefined,
  });
}

async function connect(app: Hono, path = '/mcp') {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`https://planner.test${path}`), {
    fetch: async (url, init) => app.fetch(new Request(url, init)),
  });
  await client.connect(transport);
  return client;
}

const data = (r: { structuredContent?: unknown }) => r.structuredContent as Record<string, any>;

describe('MCP over HTTP', () => {
  it('lists read-only catalog tools with annotations and auth metadata', async () => {
    const client = await connect(makeApp());
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'check_conflicts',
      'delete_my_data',
      'find_programs',
      'generate_schedules',
      'get_course_info',
      'get_program_requirements',
      'get_saved_schedules',
      'get_sections',
      'list_course_attributes',
      'list_terms',
      'save_schedule',
      'search_catalogue',
      'search_courses',
    ]);
    for (const t of tools.filter((t) => ['list_terms', 'search_courses', 'get_sections', 'check_conflicts', 'generate_schedules'].includes(t.name))) {
      expect(t.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      expect(t.title).toBeTruthy();
      expect(t._meta?.securitySchemes).toEqual([{ type: 'noauth' }]);
    }
    expect(tools.find((t) => t.name === 'delete_my_data')!.annotations?.destructiveHint).toBe(true);
  });

  it.each(['/mcp', '/public/mcp'])('ends a subscriptions/listen stream at once on %s', async (path) => {
    // Left open, each stream keeps a serverless function running until the platform's time limit.
    const version = '2026-07-28';
    const res = await makeApp().fetch(
      new Request(`https://planner.test${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': version,
          'mcp-method': 'subscriptions/listen',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'subscriptions/listen',
          params: {
            notifications: { toolsListChanged: true, promptsListChanged: true, resourcesListChanged: true },
            _meta: {
              'io.modelcontextprotocol/protocolVersion': version,
              'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1.0.0' },
              'io.modelcontextprotocol/clientCapabilities': {},
            },
          },
        }),
      }),
    );
    expect(res.status).toBe(200);
    // Resolves only once the server closes the stream.
    const text = await Promise.race([res.text(), new Promise<string>((_, reject) => setTimeout(() => reject(new Error('stream still open')), 2_000))]);
    expect(text).toContain('notifications/subscriptions/acknowledged');
    expect(text).toContain('"resultType":"complete"');
  });

  it('serves the catalog tools with source and data_as_of', async () => {
    const client = await connect(makeApp());
    const terms = data(await client.callTool({ name: 'list_terms', arguments: {} }));
    expect(terms.terms.find((t: any) => t.code === '202710')).toMatchObject({ has_data: true, data_as_of: snapshot.fetchedAt });

    const search = data(await client.callTool({ name: 'search_courses', arguments: { term: 'Fall 2026-2027', query: 'calculus', days: ['Tuesday', 'Thursday'] } }));
    expect(search.data_as_of).toBe(snapshot.fetchedAt);
    expect(search.source).toMatch(/AUB Banner/);
    expect(search.notice).toMatch(/cannot register/);
    expect(search.results[0].course).toBe('MATH 201');
    for (const s of search.results[0].sections) for (const m of s.meetings) expect(['T', 'R', 'TR']).toContain(m.days);

    const secs = data(await client.callTool({ name: 'get_sections', arguments: { term: '202710', course: 'math201' } }));
    expect(secs.sections).toHaveLength(48);
    expect(secs.required_components.components).toEqual(['Lecture (credit-bearing section)', 'Recitation']);

    const check = data(await client.callTool({ name: 'check_conflicts', arguments: { term: '202710', crns: ['11341', '12153', '12175', '99999'] } }));
    expect(check.conflict_free).toBe(false);
    expect(check.conflicts[0]).toMatchObject({ day: 'Monday', overlap: '14:00-14:50' });
    expect(check.unknown_crns).toEqual(['99999']);
    expect(check.missing_components).toEqual([]);
    expect(check.warnings.join(' ')).toMatch(/11341 .* full/);

    // Numeric term codes and CRNs are accepted too.
    const lone = data(await client.callTool({ name: 'check_conflicts', arguments: { term: 202710, crns: [12175] } }));
    expect(lone.missing_components).toEqual(['MATH 201 needs a recitation section too.']);

    const gen = data(
      await client.callTool({
        name: 'generate_schedules',
        arguments: { term: '202710', required_courses: ['EECE 230', 'MATH 201', 'ECON 212'], avoid_days: ['Friday'], earliest_start: '9am', limit: 3 },
      }),
    );
    expect(gen.found).toBe(3);
    expect(gen.data_as_of).toBe(snapshot.fetchedAt);
    expect(gen.options[0].summary).toMatch(/days on campus/);
    expect(gen.notes.join(' ')).toMatch(/confirm the pairing/);
  });

  it('returns helpful errors for bad input', async () => {
    const client = await connect(makeApp());
    const bad = await client.callTool({ name: 'get_sections', arguments: { term: '202720', course: 'EECE 230' } });
    expect(bad.isError).toBe(true);
    expect(JSON.stringify(bad.content)).toMatch(/No course data has been loaded for Spring 2026-2027/);
    const invalid = await client.callTool({ name: 'search_courses', arguments: { term: '202710', days: ['Funday'] } });
    expect(invalid.isError).toBe(true);
  });

  it('serves 2025-era clients statelessly', async () => {
    const res = await makeApp().fetch(
      new Request('https://planner.test/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } } }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/"protocolVersion":"2025-06-18"/);
  });

  it('rejects disallowed browser origins and rate-limits by IP', async () => {
    const app = makeApp({ ipLimit: 2 });
    const post = (origin?: string) =>
      app.fetch(
        new Request('https://planner.test/mcp', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-real-ip': '10.0.0.1', ...(origin ? { origin } : {}) },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } } }),
        }),
      );
    expect((await post('https://evil.example')).status).toBe(403);
    expect((await post('https://claude.ai')).status).toBe(200);
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(429);
  });
});

describe('auth challenges for protected tools', () => {
  const auth: AuthIntegration = {
    async verifyAccessToken(token) {
      if (token !== 'good') throw new Error('bad');
      return { token, clientId: 'c', scopes: ['schedules'], expiresAt: Date.now() / 1000 + 60, extra: { userId: 'u1' } };
    },
    routes: new Hono(),
  };
  const call = (app: Hono, name: string, headers: Record<string, string> = {}) =>
    app.fetch(
      new Request('https://planner.test/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: {} } }),
      }),
    );

  it('answers anonymous calls to protected tools with HTTP 401 (Claude)', async () => {
    const res = await call(makeApp({ auth }), 'get_saved_schedules', { 'user-agent': 'Claude-User' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toBe('Bearer resource_metadata="https://planner.test/.well-known/oauth-protected-resource/mcp", scope="schedules"');
  });

  it('lets public tools run anonymously', async () => {
    const res = await call(makeApp({ auth }), 'list_terms', { 'user-agent': 'Claude-User' });
    expect(res.status).toBe(200);
  });

  it('rejects invalid tokens with 401 invalid_token', async () => {
    const res = await call(makeApp({ auth }), 'list_terms', { authorization: 'Bearer nope' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toMatch(/error="invalid_token"/);
  });

  it('gives ChatGPT a tool-level challenge in _meta instead', async () => {
    const res = await call(makeApp({ auth }), 'get_saved_schedules', { 'user-agent': 'openai-mcp/1.0.0' });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toMatch(/mcp\/www_authenticate/);
    expect(body).toMatch(/isError/);
  });
});

describe('no-sign-in edition (/public/mcp)', () => {
  const auth: AuthIntegration = {
    async verifyAccessToken() {
      throw new Error('never called');
    },
    routes: new Hono(),
  };

  it('serves the planning tools without the ones that need an account', async () => {
    const client = await connect(makeApp({ auth }), '/public/mcp');
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain('generate_schedules');
    expect(names).toContain('get_course_info');
    for (const signedIn of ['save_schedule', 'get_saved_schedules', 'delete_my_data']) expect(names).not.toContain(signedIn);
    const instructions = client.getInstructions() ?? '';
    expect(instructions).toMatch(/cannot save schedules/);
    expect(instructions).not.toMatch(/save_schedule/);
  });

  it('declares every tool read-only, never asks for sign-in, and runs tools anonymously', async () => {
    const client = await connect(makeApp({ auth }), '/public/mcp');
    for (const tool of (await client.listTools()).tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    }
    const r = await client.callTool({ name: 'list_terms', arguments: { institution: 'AUB' } });
    expect(r.isError).toBeFalsy();
  });

  it('ignores an Authorization header instead of challenging', async () => {
    const res = await makeApp({ auth }).fetch(
      new Request('https://planner.test/public/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer anything' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_terms', arguments: {} } }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('www-authenticate')).toBeNull();
  });

  it('applies the same per-IP rate limit', async () => {
    const app = makeApp({ ipLimit: 1 });
    const post = () =>
      app.fetch(
        new Request('https://planner.test/public/mcp', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-real-ip': '203.0.113.9' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
        }),
      );
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(429);
  });
});

describe('OpenAI domain verification', () => {
  const challenge = (token?: string) =>
    createApp({
      config: { ...config, OPENAI_APPS_CHALLENGE: token },
      catalog,
      rateLimiter: new MemoryRateLimiter(),
    }).fetch(new Request('https://planner.test/.well-known/openai-apps-challenge'));

  it('serves the token as plain text once it is configured', async () => {
    const res = await challenge('tok_abc123XYZ');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/plain/);
    expect(await res.text()).toBe('tok_abc123XYZ');
  });

  it('is not found until then', async () => {
    expect((await challenge()).status).toBe(404);
  });
});

describe('MCP tools on Resis data (AUB Spring, LAU Fall)', () => {
  const app = () => createApp({ config, catalog: MemoryCatalog.fromFixtures(BUNDLED_FIXTURES), rateLimiter: new MemoryRateLimiter() });

  it('lists AUB and LAU terms from both sources with provenance', async () => {
    const client = await connect(app());
    const aubTerms = data(await client.callTool({ name: 'list_terms', arguments: {} }));
    expect(aubTerms.terms.filter((t: any) => t.has_data).map((t: any) => t.code)).toEqual(['202720', '202710']);
    const spring = aubTerms.terms.find((t: any) => t.code === '202720');
    expect(spring).toMatchObject({ name: 'Spring 2026-2027', registration_open: false, data_as_of: '2026-11-06T18:15:25Z' });
    expect(spring.source).toMatch(/^Resis/);
    const lauTerms = data(await client.callTool({ name: 'list_terms', arguments: { institution: 'LAU' } }));
    expect(lauTerms.terms.find((t: any) => t.code === '202710')).toMatchObject({ name: 'Fall 2026', has_data: true, registration_open: null });
  });

  it('shows which sections go together and flags wrong pairings', async () => {
    const client = await connect(app());
    const secs = data(await client.callTool({ name: 'get_sections', arguments: { term: 'Spring 2026-2027', course: 'MATH 201' } }));
    expect(secs.freshness).toMatch(/out of date/);
    expect(secs.required_components.pairing).toMatch(/goes_with/);
    const l1 = secs.sections.find((s: any) => s.section === 'L1');
    const e1 = secs.sections.find((s: any) => s.section === 'E1');
    const e4 = secs.sections.find((s: any) => s.section === 'E4');
    expect(l1.goes_with).toContain(e1.crn);
    expect(e1.goes_with).toEqual([l1.crn]);

    const bad = data(await client.callTool({ name: 'check_conflicts', arguments: { term: '202720', crns: [l1.crn, e4.crn] } }));
    expect(bad.valid_combination).toBe(false);
    expect(bad.wrong_pairings[0]).toMatch(/does not go with MATH 201 L1/);
    const good = data(await client.callTool({ name: 'check_conflicts', arguments: { term: '202720', crns: [l1.crn, e1.crn] } }));
    expect(good.valid_combination).toBe(true);
  });

  it('builds LAU schedules on one campus', async () => {
    const client = await connect(app());
    const gen = data(
      await client.callTool({
        name: 'generate_schedules',
        arguments: { institution: 'LAU', term: 'Fall 2026', required_courses: ['BIO 101', 'CHM 101'], campuses: ['Byblos'], limit: 3 },
      }),
    );
    expect(gen.found).toBeGreaterThan(0);
    expect(gen.freshness).toMatch(/Resis/);
    const search = data(await client.callTool({ name: 'search_courses', arguments: { institution: 'LAU', term: '202710', query: 'BIO 101', campus: 'Byblos' } }));
    expect(search.results[0].sections.length).toBeGreaterThan(0);
  });
});

describe('scheduled job endpoint and sign-in availability', () => {
  it('requires the cron secret', async () => {
    let runs = 0;
    const app = createApp({
      config,
      catalog,
      rateLimiter: new MemoryRateLimiter(),
      cron: { secret: 'x'.repeat(40), run: async () => ({ ran: ++runs }) },
    });
    expect((await app.fetch(new Request('https://planner.test/internal/cron'))).status).toBe(401);
    expect((await app.fetch(new Request('https://planner.test/internal/cron', { headers: { authorization: 'Bearer wrong' } }))).status).toBe(401);
    const ok = await app.fetch(new Request('https://planner.test/internal/cron', { headers: { authorization: `Bearer ${'x'.repeat(40)}` } }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, ran: 1 });
    expect((await makeApp().fetch(new Request('https://planner.test/internal/cron', { headers: { authorization: 'Bearer ' } }))).status).toBe(401);
  });

  it('explains that saved schedules are unavailable when sign-in is not set up', async () => {
    const client = await connect(makeApp());
    const r = await client.callTool({ name: 'get_saved_schedules', arguments: {} });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toMatch(/not available on this server yet/);
  });
});

describe('public pages', () => {
  it('show who to contact, and a finished privacy page', async () => {
    const app = makeApp();
    for (const path of ['/', '/privacy']) {
      const html = await (await app.fetch(new Request(`https://planner.test${path}`))).text();
      expect(html).toContain('href="mailto:hbm07@mail.aub.edu"');
    }
    const privacy = await (await app.fetch(new Request('https://planner.test/privacy'))).text();
    expect(privacy).not.toMatch(/draft|not been reviewed/i);
    expect(privacy).toContain('not an official AUB or LAU service');
    expect(privacy).toContain('Resend');
    expect(privacy).toContain('delete_my_data');
  });

  it('show students how to add the connector in Claude and ChatGPT', async () => {
    const html = await (await makeApp().fetch(new Request('https://planner.test/'))).text();
    expect(html).toContain('data-copy="https://planner.test/mcp"');
    for (const step of ['Add custom connector', 'Sign in when needed', 'chatgpt.com/plugins', 'Add custom MCP server', 'OAuth', '6-digit code']) expect(html).toContain(step);
  });

  it('open Claude with the connector filled in, and copy the URL on the way to ChatGPT', async () => {
    const html = await (await makeApp().fetch(new Request('https://planner.test/'))).text();
    expect(html).toContain(
      'href="https://claude.ai/customize/connectors?modal=add-custom-connector&amp;connectorName=Lebanon%20Course%20Planner&amp;connectorUrl=https%3A%2F%2Fplanner.test%2Fmcp"',
    );
    expect(html).toContain('href="https://chatgpt.com/plugins" target="_blank" rel="noopener" data-copy-url="https://planner.test/mcp"');
  });

  it('give shared links a title, description and preview image', async () => {
    const html = await (await makeApp().fetch(new Request('https://planner.test/'))).text();
    expect(html).toContain('<link rel="canonical" href="https://planner.test/">');
    expect(html).toContain('<meta property="og:image" content="https://planner.test/og.png">');
    expect(html).toMatch(/<meta name="description" content="[^"]{40,}">/);
    expect(existsSync(join(import.meta.dirname, '..', 'public', 'og.png'))).toBe(true);
  });

  it('summarise the example week from its classes', async () => {
    const html = await (await makeApp().fetch(new Request('https://planner.test/'))).text();
    expect(html).toContain('<dt>Days on campus</dt><dd>3</dd>');
    expect(html).toContain('<dt>No classes</dt><dd>Wed, Fri</dd>');
    expect(html).toContain('<dt>Longest gap</dt><dd>1h 45m</dd>');
  });

  it('have support and terms pages, linked from every page footer', async () => {
    const app = makeApp();
    const terms = await (await app.fetch(new Request('https://planner.test/terms'))).text();
    expect(terms).toContain('<h1>Terms of use</h1>');
    expect(terms).toContain('not an official AUB or LAU service');
    const support = await (await app.fetch(new Request('https://planner.test/support'))).text();
    expect(support).toContain('<h1>Get help</h1>');
    expect(support).toContain('href="mailto:hbm07@mail.aub.edu"');
    expect(support).toContain('<summary>Can it register me for courses?</summary>');
    for (const path of ['/', '/privacy', '/terms', '/support']) {
      const html = await (await app.fetch(new Request(`https://planner.test${path}`))).text();
      expect(html).toContain('<a href="/support">Support</a>');
      expect(html).toContain('<a href="/terms">Terms</a>');
    }
  });

  it('set apostrophes and quotation marks typographically, in text only', async () => {
    expect(smart("<p>It can't, and students' plans don't either.</p>")).toBe('<p>It can’t, and students’ plans don’t either.</p>');
    expect(smart('<p>Choose (not "No sign-in") now.</p>')).toBe('<p>Choose (not “No sign-in”) now.</p>');
    // Tags, attributes and code stay exactly as written.
    const literal = `<a href="/x?y='z'" title="it's">the <code>it's "raw"</code> tool</a>`;
    expect(smart(literal)).toBe(literal);
    const home = await (await makeApp().fetch(new Request('https://planner.test/'))).text();
    expect(home).toContain('when you’d rather not have class');
    expect(home).toContain('(not “No sign-in”)');
    expect(home).toContain('<code class="tool">generate_schedules</code>');
  });

  it('use the same look on the sign-in pages, with their text set typographically', () => {
    const html = page('Signed in', "<h1>You're signed in</h1><input name=\"code\" value=\"it's\">");
    expect(html).toContain('<h1>You’re signed in</h1>');
    expect(html).toContain('value="it\'s"');
    expect(html).toContain('/fonts/young-serif-latin-400.woff2');
    expect(html).not.toContain('plus-jakarta');
  });

  it('never use the words "free" or "off" on the site', async () => {
    const app = makeApp();
    for (const path of ['/', '/privacy', '/terms', '/support']) {
      const html = await (await app.fetch(new Request(`https://planner.test${path}`))).text();
      const visible = html.replace(/<style>[\s\S]*?<\/style>/g, '');
      expect(visible, path).not.toMatch(/\b(?:free|off)\b/i);
    }
  });

  it('credit Resis, with a link, on every page', async () => {
    const app = makeApp();
    for (const path of ['/', '/privacy', '/terms', '/support']) {
      const html = await (await app.fetch(new Request(`https://planner.test${path}`))).text();
      expect(html).toContain('Timetables from <a href="https://resis.org"');
      expect(html).toContain('René Adaimi');
    }
  });
});
