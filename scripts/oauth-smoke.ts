/**
 * End-to-end OAuth check with the official MCP client SDK against a running
 * local server (dev mode, EMAIL_TRANSPORT=dev-console, output in a log file):
 *
 *   npm run start > server.log 2>&1 &
 *   npx tsx scripts/oauth-smoke.ts --url http://127.0.0.1:3000/mcp --log server.log --email you@mail.aub.edu
 *
 * Plays the user's part in the browser (consent page, e-mail, 6-digit code)
 * and checks that the SDK client can then call a signed-in tool.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Client, StreamableHTTPClientTransport, type OAuthClientProvider } from '@modelcontextprotocol/client';

const { values } = parseArgs({ options: { url: { type: 'string' }, log: { type: 'string' }, email: { type: 'string', default: 'smoke-test@mail.aub.edu' } } });
if (!values.url || !values.log) throw new Error('--url and --log are required');
const mcpUrl = new URL(values.url);
const REDIRECT = 'http://127.0.0.1:8765/callback';

let authUrl: URL | undefined;
const store: Record<string, unknown> = {};
const provider: OAuthClientProvider = {
  get redirectUrl() {
    return REDIRECT;
  },
  clientMetadata: { client_name: 'oauth-smoke', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' },
  clientInformation: () => store.client as never,
  saveClientInformation: (c) => void (store.client = c),
  tokens: () => store.tokens as never,
  saveTokens: (t) => void (store.tokens = t),
  redirectToAuthorization: (u) => void (authUrl = u),
  saveCodeVerifier: (v) => void (store.verifier = v),
  codeVerifier: () => store.verifier as string,
} as OAuthClientProvider;

const transport = new StreamableHTTPClientTransport(mcpUrl, { authProvider: provider });
const client = new Client({ name: 'oauth-smoke', version: '1.0.0' });
await client.connect(transport);
console.log('connected anonymously; public tool:', (await client.callTool({ name: 'list_terms', arguments: {} })).isError ? 'error' : 'ok');

try {
  await client.callTool({ name: 'get_saved_schedules', arguments: {} });
  throw new Error('expected an auth challenge');
} catch (e) {
  if (!authUrl) throw e;
  console.log('got 401 challenge; SDK built authorization URL:', authUrl.origin + authUrl.pathname, 'client_id', authUrl.searchParams.get('client_id'));
}

// --- Play the browser -------------------------------------------------------------
const page = await fetch(authUrl!, { redirect: 'manual' });
const html = await page.text();
const ar = /name="ar" value="([^"]+)"/.exec(html)?.[1];
const cookie = page.headers.get('set-cookie')?.split(';')[0];
if (!ar || !cookie) throw new Error(`no sign-in form (HTTP ${page.status})`);
const post = (path: string, data: Record<string, string>) =>
  fetch(new URL(path, mcpUrl), { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: new URLSearchParams(data) });
const before = readFileSync(values.log, 'utf8').length;
const sent = await post('/auth/magic-link/start', { ar, email: values.email! });
if (sent.status !== 200) throw new Error(`start failed: HTTP ${sent.status}`);
await new Promise((r) => setTimeout(r, 300));
const otp = /code is (\d{6})/.exec(readFileSync(values.log, 'utf8').slice(before))?.[1];
if (!otp) throw new Error('no dev e-mail found in the log (is EMAIL_TRANSPORT=dev-console?)');
const done = await post('/auth/magic-link/code', { ar, code: otp });
const location = done.headers.get('location');
if (done.status !== 302 || !location) throw new Error(`code step failed: HTTP ${done.status}`);
const cb = new URL(location);
console.log('redirected to', cb.origin + cb.pathname, 'with code, state and iss =', cb.searchParams.get('iss'));

await transport.finishAuth(cb.searchParams);
console.log('tokens saved by SDK:', Object.keys(store.tokens as object).join(', '));
const r = await client.callTool({ name: 'get_saved_schedules', arguments: {} });
console.log('signed-in tool call:', r.isError ? 'ERROR' : 'ok', JSON.stringify(r.structuredContent));
await client.close();
