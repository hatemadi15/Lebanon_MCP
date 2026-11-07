import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { MemoryCatalog } from '../src/data/memory.js';
import { PostgresAccountStore } from '../src/data/accounts.js';
import { createApp } from '../src/http/app.js';
import { createAuthServer } from '../src/auth/server.js';
import { ClientRegistry, isCimdClientId, redirectUriMatches, validRedirectUri, type MetadataFetcher } from '../src/auth/clients.js';
import { MagicLinkProvider } from '../src/auth/providers/magic-link.js';
import { ResisAuthProvider } from '../src/auth/providers/resis.js';
import { MemoryEmailSender } from '../src/auth/email.js';
import { MemoryRateLimiter } from '../src/security/rate-limit.js';
import { pkceChallenge, randomToken } from '../src/security/crypto.js';
import { createTestDb } from '../src/data/pglite.js';
import { loadFixture } from './helpers.js';

const BASE = 'https://planner.test';
const CLAUDE_CLIENT = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const CLAUDE_CB = 'https://claude.ai/api/mcp/auth_callback';
const SECRET = 'test-hash-secret-0123456789-0123456789-abcdef';
const CHATGPT_CLIENT = 'https://chatgpt.com/oauth/client.json';
const CHATGPT_CB = 'https://chatgpt.com/connector_platform_oauth_redirect';
/** ChatGPT's published client metadata (fetched 2026-11-07): prefers private_key_jwt, also supports none. */
const chatgptDocument = {
  client_id: CHATGPT_CLIENT,
  client_uri: 'https://chatgpt.com/',
  redirect_uris: [CHATGPT_CB],
  token_endpoint_auth_method: 'private_key_jwt',
  token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  client_name: 'ChatGPT',
  token_endpoint_auth_signing_alg: 'RS256',
  jwks_uri: 'https://chatgpt.com/oauth/jwks.json',
};

async function setup(opts: { fetchMetadata?: MetadataFetcher } = {}) {
  const config = loadConfig({ NODE_ENV: 'test', PUBLIC_BASE_URL: BASE, HASH_SECRET: SECRET } as NodeJS.ProcessEnv);
  const { as, admin } = await createTestDb();
  const db = as('planner_app');
  const email = new MemoryEmailSender();
  const rateLimiter = new MemoryRateLimiter();
  const clients = new ClientRegistry(
    db,
    opts.fetchMetadata ??
      (async (url) => ({
        client_id: url,
        client_name: 'Claude',
        redirect_uris: [CLAUDE_CB],
        token_endpoint_auth_method: 'none',
      })),
  );
  const providers = [
    new MagicLinkProvider({ db, email, rateLimiter, hashSecret: SECRET, baseUrl: BASE, allowedDomains: ['mail.aub.edu'], senderAddress: 'signin@planner.test' }),
    new ResisAuthProvider(),
  ];
  const auth = createAuthServer({ config, db, rateLimiter, providers, clients, hashSecret: SECRET });
  const { terms, snapshot } = loadFixture();
  const app = createApp({
    config,
    catalog: MemoryCatalog.fromSnapshot(snapshot, terms),
    rateLimiter,
    auth,
    accounts: new PostgresAccountStore(db),
  });
  return { app, email, admin };
}

type App = Awaited<ReturnType<typeof setup>>['app'];

const form = (data: Record<string, string>) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(data).toString(),
});

const unescapeHtml = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e]!);

/** The "signed in" page moves on by itself to the client's redirect URI; returns that URL. */
async function handoffTarget(res: Response): Promise<URL> {
  expect(res.status).toBe(200);
  expect(res.headers.get('location')).toBeNull();
  const html = await res.text();
  const refresh = /<meta http-equiv="refresh" content="1;url=([^"]+)">/.exec(html)![1]!;
  expect(html).toContain(`href="${refresh}"`); // the same URL as a link, in case the refresh doesn't run
  return new URL(unescapeHtml(refresh));
}

function authorizeUrl(params: Record<string, string>) {
  const u = new URL(`${BASE}/authorize`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

/** Run /authorize -> e-mail -> code -> redirect. Returns the authorization code. */
async function signIn(app: App, email: MemoryEmailSender, opts: { clientId?: string; redirectUri?: string; via?: 'code' | 'link' } = {}) {
  const verifier = randomToken(32);
  const clientId = opts.clientId ?? CLAUDE_CLIENT;
  const redirectUri = opts.redirectUri ?? CLAUDE_CB;
  const res = await app.fetch(
    new Request(
      authorizeUrl({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        code_challenge: pkceChallenge(verifier),
        code_challenge_method: 'S256',
        scope: 'schedules',
        state: 'st8',
        resource: `${BASE}/mcp`,
      }),
    ),
  );
  expect(res.status).toBe(200);
  const page = await res.text();
  const ar = /name="ar" value="([^"]+)"/.exec(page)![1]!;
  const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
  const start = await app.fetch(new Request(`${BASE}/auth/magic-link/start`, { ...form({ ar, email: 'Student@Mail.AUB.edu' }), headers: { ...form({}).headers, cookie } }));
  expect(start.status).toBe(200);
  const msg = email.sent.at(-1)!;
  const otp = /code is (\d{6})/.exec(msg.text)![1]!;
  const link = /(https:\/\/\S+verify\?t=\S+)/.exec(msg.text)![1]!;
  let done: Response;
  if (opts.via === 'link') {
    const t = new URL(link).searchParams.get('t')!;
    // A mail scanner pre-fetching the link only gets a confirmation page.
    const scan = await app.fetch(new Request(link));
    expect(scan.status).toBe(200);
    expect(await scan.text()).toContain('method="post"');
    done = await app.fetch(new Request(`${BASE}/auth/magic-link/verify`, { ...form({ t }), headers: { ...form({}).headers, cookie } }));
  } else {
    done = await app.fetch(new Request(`${BASE}/auth/magic-link/code`, { ...form({ ar, code: otp }), headers: { ...form({}).headers, cookie } }));
  }
  const loc = await handoffTarget(done);
  return { loc, verifier, ar, cookie, otp, link, page, clientId, redirectUri, startPage: await start.text() };
}

async function exchange(app: App, params: Record<string, string>) {
  const res = await app.fetch(new Request(`${BASE}/token`, form(params)));
  return { status: res.status, body: (await res.json()) as Record<string, any>, headers: res.headers };
}

async function mcpCall(app: App, token: string | null, name: string, args: Record<string, unknown> = {}) {
  const res = await app.fetch(
    new Request(`${BASE}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'user-agent': 'Claude-User',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    }),
  );
  const text = await res.text();
  const json = text.startsWith('{') ? JSON.parse(text) : JSON.parse(/data: (.*)/.exec(text)![1]!);
  return { status: res.status, result: json.result, headers: res.headers };
}

describe('OAuth discovery', () => {
  it('publishes protected-resource and authorization-server metadata', async () => {
    const { app } = await setup();
    const pr = await (await app.fetch(new Request(`${BASE}/.well-known/oauth-protected-resource/mcp`))).json();
    expect(pr).toMatchObject({ resource: `${BASE}/mcp`, authorization_servers: [BASE], scopes_supported: ['schedules'] });
    const as = await (await app.fetch(new Request(`${BASE}/.well-known/oauth-authorization-server`))).json();
    expect(as).toMatchObject({
      issuer: BASE,
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });
});

describe('magic-link sign-in and tokens', () => {
  it('completes the full flow and lets the user save and list schedules', async () => {
    const { app, email, admin } = await setup();
    const anon = await mcpCall(app, null, 'get_saved_schedules');
    expect(anon.status).toBe(401);

    const s = await signIn(app, email);
    expect(s.page).toContain('claude.ai'); // consent names the CIMD host
    expect(s.loc.origin + s.loc.pathname).toBe(CLAUDE_CB);
    expect(s.loc.searchParams.get('state')).toBe('st8');
    expect(s.loc.searchParams.get('iss')).toBe(BASE);

    const tok = await exchange(app, { grant_type: 'authorization_code', code: s.loc.searchParams.get('code')!, code_verifier: s.verifier, redirect_uri: CLAUDE_CB, client_id: CLAUDE_CLIENT, resource: `${BASE}/mcp` });
    expect(tok.status).toBe(200);
    expect(tok.headers.get('cache-control')).toBe('no-store');
    expect(tok.body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'schedules' });

    const saved = await mcpCall(app, tok.body.access_token, 'save_schedule', { term: '202710', name: 'Plan A', crns: ['11341', '12175', '12153'] });
    expect(saved.status).toBe(200);
    expect(saved.result.structuredContent.saved.name).toBe('Plan A');
    // Say where it lives: models otherwise tell students it was saved "in Resis".
    expect(saved.result.structuredContent.stored_in).toMatch(/does not appear in Resis, AUBsis or Banner/);
    const list = await mcpCall(app, tok.body.access_token, 'get_saved_schedules');
    expect(list.result.structuredContent.schedules.map((x: any) => x.name)).toEqual(['Plan A']);

    // Nothing sensitive is stored in plaintext.
    const dump = JSON.stringify(await admin.query(`select * from planner.users`)) + JSON.stringify(await admin.query(`select * from planner.magic_links`)) + JSON.stringify(await admin.query(`select * from planner.access_tokens`));
    expect(dump).not.toMatch(/student@/i);
    expect(dump).not.toContain(tok.body.access_token);
  });

  it('works through the e-mailed link, and a scanner GET does not sign anyone in', async () => {
    const { app, email } = await setup();
    const s = await signIn(app, email, { via: 'link' });
    expect(s.loc.searchParams.get('code')).toBeTruthy();
  });

  it('refuses the link or code in a different browser (no binding cookie)', async () => {
    const { app, email } = await setup();
    const verifier = randomToken(32);
    const res = await app.fetch(new Request(authorizeUrl({ response_type: 'code', client_id: CLAUDE_CLIENT, redirect_uri: CLAUDE_CB, code_challenge: pkceChallenge(verifier), code_challenge_method: 'S256' })));
    const ar = /name="ar" value="([^"]+)"/.exec(await res.text())![1]!;
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    await app.fetch(new Request(`${BASE}/auth/magic-link/start`, { ...form({ ar, email: 'student@mail.aub.edu' }), headers: { ...form({}).headers, cookie } }));
    const t = new URL(/(https:\/\/\S+verify\?t=\S+)/.exec(email.sent.at(-1)!.text)![1]!).searchParams.get('t')!;
    const otp = /code is (\d{6})/.exec(email.sent.at(-1)!.text)![1]!;
    expect((await app.fetch(new Request(`${BASE}/auth/magic-link/verify`, form({ t })))).status).toBe(400);
    expect((await app.fetch(new Request(`${BASE}/auth/magic-link/code`, form({ ar, code: otp })))).status).toBe(400);
  });

  it('only accepts allowlisted university domains', async () => {
    const { app, email } = await setup();
    const res = await app.fetch(new Request(authorizeUrl({ response_type: 'code', client_id: CLAUDE_CLIENT, redirect_uri: CLAUDE_CB, code_challenge: pkceChallenge(randomToken()), code_challenge_method: 'S256' })));
    const ar = /name="ar" value="([^"]+)"/.exec(await res.text())![1]!;
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    const r = await app.fetch(new Request(`${BASE}/auth/magic-link/start`, { ...form({ ar, email: 'someone@gmail.com' }), headers: { ...form({}).headers, cookie } }));
    expect(r.status).toBe(400);
    expect(email.sent).toHaveLength(0);
  });

  it('locks out a sign-in after too many wrong codes', async () => {
    const { app, email } = await setup();
    const res = await app.fetch(new Request(authorizeUrl({ response_type: 'code', client_id: CLAUDE_CLIENT, redirect_uri: CLAUDE_CB, code_challenge: pkceChallenge(randomToken()), code_challenge_method: 'S256' })));
    const ar = /name="ar" value="([^"]+)"/.exec(await res.text())![1]!;
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    const headers = { ...form({}).headers, cookie };
    await app.fetch(new Request(`${BASE}/auth/magic-link/start`, { ...form({ ar, email: 'student@mail.aub.edu' }), headers }));
    const otp = /code is (\d{6})/.exec(email.sent.at(-1)!.text)![1]!;
    const wrong = otp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await app.fetch(new Request(`${BASE}/auth/magic-link/code`, { ...form({ ar, code: wrong }), headers }));
    const r = await app.fetch(new Request(`${BASE}/auth/magic-link/code`, { ...form({ ar, code: otp }), headers }));
    expect(r.status).toBe(400);
  });

  it('rejects bad PKCE, replayed codes (revoking issued tokens), and wrong resources', async () => {
    const { app, email } = await setup();
    const s = await signIn(app, email);
    const code = s.loc.searchParams.get('code')!;
    const bad = await exchange(app, { grant_type: 'authorization_code', code, code_verifier: randomToken(32), redirect_uri: CLAUDE_CB, client_id: CLAUDE_CLIENT });
    expect(bad.body.error).toBe('invalid_grant');

    const s2 = await signIn(app, email);
    const code2 = s2.loc.searchParams.get('code')!;
    const ok = await exchange(app, { grant_type: 'authorization_code', code: code2, code_verifier: s2.verifier, redirect_uri: CLAUDE_CB, client_id: CLAUDE_CLIENT });
    expect(ok.status).toBe(200);
    const replay = await exchange(app, { grant_type: 'authorization_code', code: code2, code_verifier: s2.verifier, redirect_uri: CLAUDE_CB, client_id: CLAUDE_CLIENT });
    expect(replay.body.error).toBe('invalid_grant');
    expect((await mcpCall(app, ok.body.access_token, 'get_saved_schedules')).status).toBe(401);

    const wrongResource = await app.fetch(
      new Request(authorizeUrl({ response_type: 'code', client_id: CLAUDE_CLIENT, redirect_uri: CLAUDE_CB, code_challenge: pkceChallenge(randomToken()), code_challenge_method: 'S256', resource: 'https://other.example/mcp' })),
    );
    expect(wrongResource.status).toBe(302);
    expect(new URL(wrongResource.headers.get('location')!).searchParams.get('error')).toBe('invalid_target');

    const noPkce = await app.fetch(new Request(authorizeUrl({ response_type: 'code', client_id: CLAUDE_CLIENT, redirect_uri: CLAUDE_CB })));
    expect(new URL(noPkce.headers.get('location')!).searchParams.get('error')).toBe('invalid_request');

    const evilRedirect = await app.fetch(new Request(authorizeUrl({ response_type: 'code', client_id: CLAUDE_CLIENT, redirect_uri: 'https://evil.example/cb', code_challenge: pkceChallenge(randomToken()), code_challenge_method: 'S256' })));
    expect(evilRedirect.status).toBe(400); // never redirect to an unregistered URI
  });

  it('rotates refresh tokens and revokes the grant when an old one is reused', async () => {
    const { app, email } = await setup();
    const s = await signIn(app, email);
    const t1 = await exchange(app, { grant_type: 'authorization_code', code: s.loc.searchParams.get('code')!, code_verifier: s.verifier, redirect_uri: CLAUDE_CB, client_id: CLAUDE_CLIENT });
    const t2 = await exchange(app, { grant_type: 'refresh_token', refresh_token: t1.body.refresh_token, client_id: CLAUDE_CLIENT });
    expect(t2.status).toBe(200);
    expect(t2.body.refresh_token).not.toBe(t1.body.refresh_token);
    expect((await mcpCall(app, t2.body.access_token, 'get_saved_schedules')).status).toBe(200);
    const reuse = await exchange(app, { grant_type: 'refresh_token', refresh_token: t1.body.refresh_token, client_id: CLAUDE_CLIENT });
    expect(reuse.body.error).toBe('invalid_grant');
    expect((await mcpCall(app, t2.body.access_token, 'get_saved_schedules')).status).toBe(401);
  });

  it('supports Dynamic Client Registration with loopback redirects on any port', async () => {
    const { app, email } = await setup();
    const reg = await app.fetch(
      new Request(`${BASE}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Inspector', redirect_uris: ['http://localhost/callback'], token_endpoint_auth_method: 'client_secret_basic' }) }),
    );
    expect(reg.status).toBe(201);
    const client = (await reg.json()) as Record<string, any>;
    expect(client.token_endpoint_auth_method).toBe('none');
    const s = await signIn(app, email, { clientId: client.client_id, redirectUri: 'http://localhost:6274/callback' });
    expect(s.loc.origin).toBe('http://localhost:6274');
    const bad = await app.fetch(new Request(`${BASE}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['http://evil.example/cb'] }) }));
    expect(bad.status).toBe(400);
  });

  it('deletes all of a user\'s data and invalidates their sessions', async () => {
    const { app, email, admin } = await setup();
    const s = await signIn(app, email);
    const t = await exchange(app, { grant_type: 'authorization_code', code: s.loc.searchParams.get('code')!, code_verifier: s.verifier, redirect_uri: CLAUDE_CB, client_id: CLAUDE_CLIENT });
    await mcpCall(app, t.body.access_token, 'save_schedule', { term: '202710', name: 'X', crns: ['11341'] });
    const del = await mcpCall(app, t.body.access_token, 'delete_my_data', { confirm: true });
    expect(del.result.structuredContent).toMatchObject({ deleted: true, savedSchedulesDeleted: 1 });
    for (const table of ['users', 'saved_schedules', 'access_tokens', 'refresh_tokens', 'auth_codes', 'magic_links'])
      expect(await admin.query(`select 1 from planner.${table}`)).toEqual([]);
    expect((await mcpCall(app, t.body.access_token, 'get_saved_schedules')).status).toBe(401);
    expect((await exchange(app, { grant_type: 'refresh_token', refresh_token: t.body.refresh_token, client_id: CLAUDE_CLIENT })).body.error).toBe('invalid_grant');
  });

  it('never answers the code or link form with an off-site redirect (CSP form-action would block it)', async () => {
    const { app, email } = await setup();
    const s = await signIn(app, email);
    // Chrome applies the form page's form-action 'self' to a redirect after the POST and silently stays
    // on the page; the hand-off page (checked in signIn) is a fresh navigation instead.
    expect(s.loc.origin + s.loc.pathname).toBe(CLAUDE_CB);
    const viaLink = await signIn(app, email, { via: 'link' });
    expect(viaLink.loc.origin + viaLink.loc.pathname).toBe(CLAUDE_CB);
  });

  it('tells people to check their Junk folder and names the sender', async () => {
    const { app, email } = await setup();
    const s = await signIn(app, email);
    expect(s.startPage).toContain('Check your Junk or Spam folder');
    expect(s.startPage).toContain('signin@planner.test');
    expect(s.startPage).toContain('Student@Mail.AUB.edu'.toLowerCase());
  });

  it("signs in ChatGPT through its client metadata document (prefers private_key_jwt, supports none)", async () => {
    const fetchMetadata: MetadataFetcher = async (url) => (url === CHATGPT_CLIENT ? chatgptDocument : { client_id: url, redirect_uris: [CLAUDE_CB] });
    const { app, email } = await setup({ fetchMetadata });
    const s = await signIn(app, email, { clientId: CHATGPT_CLIENT, redirectUri: CHATGPT_CB });
    expect(s.page).toContain('chatgpt.com');
    expect(s.loc.origin + s.loc.pathname).toBe(CHATGPT_CB);
    // ChatGPT exchanges the code as a public client (PKCE, no client authentication).
    const tok = await exchange(app, { grant_type: 'authorization_code', code: s.loc.searchParams.get('code')!, code_verifier: s.verifier, redirect_uri: CHATGPT_CB, client_id: CHATGPT_CLIENT, resource: `${BASE}/mcp` });
    expect(tok.status).toBe(200);
    expect((await mcpCall(app, tok.body.access_token, 'get_saved_schedules')).status).toBe(200);
  });

  it('refuses a client metadata document that can only use client authentication', async () => {
    const confidential = { ...chatgptDocument, token_endpoint_auth_methods_supported: ['private_key_jwt'] };
    const { app } = await setup({ fetchMetadata: async () => confidential });
    const res = await app.fetch(
      new Request(authorizeUrl({ response_type: 'code', client_id: CHATGPT_CLIENT, redirect_uri: CHATGPT_CB, code_challenge: pkceChallenge(randomToken()), code_challenge_method: 'S256' })),
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('Only public clients');
  });

  it('keeps the Resis provider disabled', async () => {
    const { app } = await setup();
    expect((await app.fetch(new Request(`${BASE}/auth/resis/start`))).status).toBe(501);
  });
});

describe('a class signing in from one campus network', () => {
  it('lets 40 students on the same public IP start sign-in within minutes', async () => {
    const { app, email } = await setup();
    const network = { 'x-real-ip': '185.0.0.1' }; // AUB Wi-Fi: many students, a few public addresses
    for (let i = 1; i <= 40; i++) {
      const res = await app.fetch(
        new Request(
          authorizeUrl({
            response_type: 'code',
            client_id: CLAUDE_CLIENT,
            redirect_uri: CLAUDE_CB,
            code_challenge: pkceChallenge(randomToken(32)),
            code_challenge_method: 'S256',
            scope: 'schedules',
            state: `s${i}`,
            resource: `${BASE}/mcp`,
          }),
          { headers: network },
        ),
      );
      expect(res.status).toBe(200);
      const ar = /name="ar" value="([^"]+)"/.exec(await res.text())![1]!;
      const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
      const start = await app.fetch(
        new Request(`${BASE}/auth/magic-link/start`, { ...form({ ar, email: `student${i}@mail.aub.edu` }), headers: { ...form({}).headers, cookie, ...network } }),
      );
      expect(start.status).toBe(200);
    }
    expect(email.sent).toHaveLength(40);
  });
});

describe('client validation helpers', () => {
  it('validates redirect URIs and loopback port matching', () => {
    expect(validRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(validRedirectUri('http://127.0.0.1/cb')).toBe(true);
    expect(validRedirectUri('http://example.com/cb')).toBe(false);
    expect(validRedirectUri('https://x.example/cb#frag')).toBe(false);
    expect(redirectUriMatches('http://127.0.0.1:5555/cb', ['http://127.0.0.1/cb'])).toBe(true);
    expect(redirectUriMatches('https://claude.ai:444/api/mcp/auth_callback', [CLAUDE_CB])).toBe(false);
    expect(redirectUriMatches('http://127.0.0.1:5555/other', ['http://127.0.0.1/cb'])).toBe(false);
  });
  it('recognises CIMD client ids', () => {
    expect(isCimdClientId(CLAUDE_CLIENT)).toBe(true);
    expect(isCimdClientId('https://claude.ai')).toBe(false);
    expect(isCimdClientId('dcr_abc')).toBe(false);
  });
});
