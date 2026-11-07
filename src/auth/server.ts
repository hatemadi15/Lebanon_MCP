import type { AuthInfo } from '@modelcontextprotocol/server';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { cors } from 'hono/cors';
import type { Config } from '../config.js';
import type { Db } from '../data/db.js';
import { escapeHtml, icon, page, type PageOptions } from '../http/pages.js';
import { USER_SCOPE } from '../mcp/server.js';
import { hmac, pkceChallenge, randomToken, safeEqual, sha256 } from '../security/crypto.js';
import type { RateLimiter } from '../security/rate-limit.js';
import { ClientError, ClientRegistry, clientLabel, redirectUriMatches } from './clients.js';
import type { AuthProvider, PendingAuthorization, ProviderHost, VerifiedIdentity } from './types.js';

export const ACCESS_TOKEN_TTL_SEC = 3600;
export const REFRESH_TOKEN_TTL_SEC = 30 * 24 * 3600;
const AUTH_REQUEST_TTL_SEC = 15 * 60;
const CODE_TTL_SEC = 5 * 60;
const SUPPORTED_SCOPES = [USER_SCOPE];

export interface AuthServerDeps {
  config: Config;
  db: Db;
  rateLimiter: RateLimiter;
  providers: AuthProvider[];
  clients?: ClientRegistry;
  hashSecret: string;
}

export class InvalidTokenError extends Error {}

export function createAuthServer(deps: AuthServerDeps) {
  const { config, db, rateLimiter } = deps;
  const issuer = config.PUBLIC_BASE_URL;
  const resource = config.mcpUrl;
  const clients = deps.clients ?? new ClientRegistry(db);
  const secure = issuer.startsWith('https://');
  const COOKIE = secure ? '__Host-planner_ar' : 'planner_ar';
  const app = new Hono();

  const bucket = (kind: string, value: string) => `${kind}:${hmac(deps.hashSecret, value).toString('base64url').slice(0, 22)}`;
  const ipOf = (c: Context) => c.req.header('x-real-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  // Limits per IP address are generous on purpose. Registration, token and revocation requests come
  // from Claude's and ChatGPT's servers on behalf of many students; sign-in pages open in students'
  // browsers, and a whole campus network can share a few public addresses. They stop floods; the
  // limits per e-mail address, per sign-in attempt and per user protect individuals.
  const limited = async (c: Context, kind: string, limit: number, windowSec: number) =>
    !(await rateLimiter.hit(bucket(kind, ipOf(c)), limit, windowSec)).allowed;

  // Forms only post to this server (form-action 'self'). Browsers apply form-action to redirects
  // that follow a form post as well, so nothing here answers a POST with an off-site redirect:
  // finishing sign-in hands back to the client with a page instead (see `handoff`).
  const html = (c: Context, title: string, body: string, status = 200, opts: PageOptions = {}) => {
    c.header(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    c.header('Cache-Control', 'no-store');
    return c.html(page(title, body, opts), status as 200);
  };
  const problem = (c: Context, title: string, heading: string, text: string, status: number, iconName: 'alert' | 'clock' = 'alert') =>
    html(c, title, `<div class="status bad">${icon(iconName)}</div>\n<h1>${heading}</h1>\n${text}`, status);

  /** Who is asking and what they get; shown above the sign-in form. */
  const consentIntro = (p: PendingAuthorization) => `<p class="eyebrow">Step 1 of 2</p>
<h1>Sign in to save your schedules</h1>
<div class="request">
<p><strong>${escapeHtml(p.clientLabel)}</strong> wants to use your saved schedules.</p>
<ul>
<li class="yes">${icon('check')}<span>See and save the schedules you keep here</span></li>
<li class="no">${icon('x')}<span>It can't register you or open your university account</span></li>
</ul>
</div>`;

  /**
   * Send the browser back to the client with the authorization code. A 302 would follow the code
   * form's POST, and the page's form-action 'self' makes browsers block that cross-site redirect
   * (Chrome silently stays on the form). A page that moves on by itself, with a link as fallback,
   * is a new navigation that form-action does not govern.
   */
  const handoff = (c: Context, url: string, label: string) =>
    html(
      c,
      'Signed in',
      `<div class="status">${icon('check')}</div>
<h1>You're signed in</h1>
<p>Taking you back to <strong>${escapeHtml(label)}</strong>…</p>
<a class="button" href="${escapeHtml(url)}">Continue to ${escapeHtml(label)}</a>`,
      200,
      { head: `<meta http-equiv="refresh" content="1;url=${escapeHtml(url)}">` },
    );

  // ---- Discovery -----------------------------------------------------------------------
  const asMetadata = {
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    registration_endpoint: `${issuer}/register`,
    revocation_endpoint: `${issuer}/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: SUPPORTED_SCOPES,
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${issuer}/`,
  };
  const prMetadata = {
    resource,
    authorization_servers: [issuer],
    scopes_supported: SUPPORTED_SCOPES,
    bearer_methods_supported: ['header'],
    resource_name: 'Lebanon Course Planner',
    resource_documentation: `${issuer}/`,
    resource_policy_uri: `${issuer}/privacy`,
  };
  const publicCors = cors({ origin: '*', allowMethods: ['GET', 'POST', 'OPTIONS'], allowHeaders: ['content-type', 'authorization', 'mcp-protocol-version'], maxAge: 86400 });
  for (const p of ['/.well-known/*', '/token', '/register', '/revoke']) app.use(p, publicCors);
  app.get('/.well-known/oauth-authorization-server', (c) => c.json(asMetadata));
  app.get('/.well-known/oauth-protected-resource', (c) => c.json(prMetadata));
  app.get('/.well-known/oauth-protected-resource/mcp', (c) => c.json(prMetadata));

  // ---- Dynamic Client Registration (kept for clients without CIMD support) -------------------
  app.post('/register', async (c) => {
    if (await limited(c, 'register', 300, 3600)) return c.json({ error: 'slow_down', error_description: 'Too many registrations' }, 429);
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid_client_metadata', error_description: 'JSON body required' }, 400);
    }
    try {
      return c.json(await clients.register(body), 201, { 'Cache-Control': 'no-store' });
    } catch (e) {
      if (e instanceof ClientError) return c.json({ error: e.error, error_description: e.message }, 400);
      throw e;
    }
  });

  // ---- Authorization endpoint ------------------------------------------------------------
  app.get('/authorize', async (c) => {
    if (await limited(c, 'authorize', 300, 60))
      return problem(c, 'Slow down', 'Slow down a little', '<p>Too many sign-in attempts from this network. Wait a minute, then try again.</p>', 429, 'clock');
    const q = c.req.query();
    const errorPage = (msg: string) =>
      problem(c, 'Sign-in error', "Can't start sign-in", `<p>${escapeHtml(msg)}</p>\n<p>Go back to Claude or ChatGPT and try connecting again.</p>`, 400);
    if (!q.client_id || !q.redirect_uri) return errorPage('Missing client_id or redirect_uri.');
    let client;
    try {
      client = await clients.resolve(q.client_id);
    } catch (e) {
      return errorPage(e instanceof ClientError ? e.message : 'Unknown client.');
    }
    if (!redirectUriMatches(q.redirect_uri, client.redirectUris)) return errorPage('redirect_uri is not registered for this client.');

    // From here on, errors are returned to the client's redirect URI.
    const redirectError = (error: string, description: string) => {
      const u = new URL(q.redirect_uri!);
      u.searchParams.set('error', error);
      u.searchParams.set('error_description', description);
      if (q.state) u.searchParams.set('state', q.state);
      u.searchParams.set('iss', issuer);
      return c.redirect(u.toString(), 302);
    };
    if (q.response_type !== 'code') return redirectError('unsupported_response_type', 'Only response_type=code is supported');
    if (!q.code_challenge || !/^[A-Za-z0-9._~-]{43,128}$/.test(q.code_challenge)) return redirectError('invalid_request', 'PKCE code_challenge is required');
    if (q.code_challenge_method !== 'S256') return redirectError('invalid_request', 'code_challenge_method must be S256');
    const resourceParam = q.resource ?? resource;
    if (resourceParam.replace(/\/$/, '') !== resource) return redirectError('invalid_target', 'Unknown resource');
    const requested = (q.scope ?? USER_SCOPE).split(/\s+/).filter(Boolean);
    const scope = requested.filter((s) => SUPPORTED_SCOPES.includes(s)).join(' ') || USER_SCOPE;
    if (q.state && q.state.length > 1000) return redirectError('invalid_request', 'state too long');

    const binding = randomToken(32);
    const [row] = await db.query<{ id: string }>(
      `insert into planner.authorization_requests (browser_binding_hash, client_id, redirect_uri, code_challenge, scope, resource, state, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(secs => $8)) returning id`,
      [sha256(binding), client.clientId, q.redirect_uri, q.code_challenge, scope, resource, q.state ?? null, AUTH_REQUEST_TTL_SEC],
    );
    setCookie(c, COOKIE, binding, { httpOnly: true, secure, sameSite: 'Lax', path: '/', maxAge: AUTH_REQUEST_TTL_SEC });

    const pending: PendingAuthorization = {
      id: row!.id,
      clientId: client.clientId,
      clientLabel: clientLabel(client, q.redirect_uri),
      redirectUri: q.redirect_uri,
      scope,
      expiresAt: new Date(Date.now() + AUTH_REQUEST_TTL_SEC * 1000),
    };
    const enabled = deps.providers.filter((p) => p.enabled);
    const forms = enabled.length
      ? enabled.map((p) => p.renderStart(pending)).join('<hr>')
      : `<div class="alert">${icon('alert')}<span>Sign-in isn't available on this server yet.</span></div>`;
    return html(c, 'Sign in', `${consentIntro(pending)}\n${forms}`);
  });

  // ---- Provider host -----------------------------------------------------------------------
  const host: ProviderHost = {
    bucket,
    page: (c, title, body, status = 200) => html(c, title, body, status),
    async getPending(c, id) {
      if (!/^[0-9a-f-]{36}$/.test(id)) return null;
      const cookie = getCookie(c, COOKIE);
      if (!cookie) return null;
      const [r] = await db.query<{ id: string; client_id: string; redirect_uri: string; scope: string; expires_at: Date; browser_binding_hash: Buffer; kind: 'dcr' | 'cimd'; client_name: string | null }>(
        `select ar.id, ar.client_id, ar.redirect_uri, ar.scope, ar.expires_at, ar.browser_binding_hash, oc.kind, oc.client_name
         from planner.authorization_requests ar join planner.oauth_clients oc using (client_id)
         where ar.id = $1 and ar.consumed_at is null and ar.expires_at > now()`,
        [id],
      );
      if (!r || !safeEqual(Buffer.from(r.browser_binding_hash), sha256(cookie))) return null;
      return {
        id: r.id,
        clientId: r.client_id,
        clientLabel: clientLabel({ clientId: r.client_id, kind: r.kind, clientName: r.client_name, redirectUris: [] }, r.redirect_uri),
        redirectUri: r.redirect_uri,
        scope: r.scope,
        expiresAt: new Date(r.expires_at),
      };
    },
    async complete(c, pendingId, identity: VerifiedIdentity) {
      const expired = () =>
        problem(c, 'Sign-in expired', 'This sign-in has expired', '<p>Start again from Claude or ChatGPT.</p>', 400, 'clock');
      const pending = await host.getPending(c, pendingId);
      if (!pending) return expired();
      const [ar] = await db.query<{ client_id: string; redirect_uri: string; code_challenge: string; scope: string; resource: string; state: string | null }>(
        `update planner.authorization_requests set consumed_at = now()
         where id = $1 and consumed_at is null and expires_at > now()
         returning client_id, redirect_uri, code_challenge, scope, resource, state`,
        [pendingId],
      );
      if (!ar) return expired();
      if (identity.kind !== 'email') return problem(c, 'Not supported', "This sign-in method isn't available", '', 501);
      const [u] = await db.query<{ id: string }>(`select planner.upsert_user_by_email_hash($1, $2) as id`, [identity.emailHash, identity.emailDomain]);
      const code = randomToken(32);
      await db.query(
        `insert into planner.auth_codes (code_hash, user_id, client_id, redirect_uri, code_challenge, scope, resource, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(secs => $8))`,
        [sha256(code), u!.id, ar.client_id, ar.redirect_uri, ar.code_challenge, ar.scope, ar.resource, CODE_TTL_SEC],
      );
      deleteCookie(c, COOKIE, { path: '/', secure });
      const dest = new URL(ar.redirect_uri);
      dest.searchParams.set('code', code);
      if (ar.state) dest.searchParams.set('state', ar.state);
      dest.searchParams.set('iss', issuer);
      return handoff(c, dest.toString(), pending.clientLabel);
    },
  };
  for (const p of deps.providers) app.route(`/auth/${p.id}`, p.routes(host));

  // ---- Token endpoint ----------------------------------------------------------------------
  const tokenError = (c: Context, error: string, description: string, status = 400) =>
    c.json({ error, error_description: description }, status as 400, { 'Cache-Control': 'no-store', Pragma: 'no-cache' });

  async function issueTokens(userId: string, clientId: string, scope: string, res: string, familyId: string) {
    const access = randomToken(32);
    const refresh = randomToken(32);
    await db.query(
      `insert into planner.access_tokens (token_hash, family_id, user_id, client_id, scope, resource, expires_at)
       values ($1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7))`,
      [sha256(access), familyId, userId, clientId, scope, res, ACCESS_TOKEN_TTL_SEC],
    );
    await db.query(
      `insert into planner.refresh_tokens (token_hash, family_id, user_id, client_id, scope, resource, expires_at)
       values ($1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7))`,
      [sha256(refresh), familyId, userId, clientId, scope, res, REFRESH_TOKEN_TTL_SEC],
    );
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TOKEN_TTL_SEC, refresh_token: refresh, scope };
  }

  async function revokeFamily(familyId: string) {
    await db.query(`update planner.access_tokens set revoked_at = now() where family_id = $1 and revoked_at is null`, [familyId]);
    await db.query(`update planner.refresh_tokens set revoked_at = now() where family_id = $1 and revoked_at is null`, [familyId]);
  }

  const readForm = async (c: Context): Promise<Record<string, string>> => {
    const type = c.req.header('content-type') ?? '';
    if (!type.includes('application/x-www-form-urlencoded')) return {};
    const text = await c.req.text();
    if (text.length > 8192) return {};
    return Object.fromEntries(new URLSearchParams(text));
  };

  app.post('/token', async (c) => {
    if (await limited(c, 'token', 600, 60)) return tokenError(c, 'slow_down', 'Too many requests', 429);
    const f = await readForm(c);
    if (!f.client_id) return tokenError(c, 'invalid_client', 'client_id is required', 401);
    if (f.resource && f.resource.replace(/\/$/, '') !== resource) return tokenError(c, 'invalid_target', 'Unknown resource');

    if (f.grant_type === 'authorization_code') {
      if (!f.code || !f.code_verifier || !f.redirect_uri) return tokenError(c, 'invalid_request', 'code, code_verifier and redirect_uri are required');
      const [row] = await db.query<{ user_id: string; client_id: string; redirect_uri: string; code_challenge: string; scope: string; resource: string; family_id: string; used_at: Date | null; expired: boolean }>(
        `select user_id, client_id, redirect_uri, code_challenge, scope, resource, family_id, used_at, expires_at < now() as expired
         from planner.auth_codes where code_hash = $1`,
        [sha256(f.code)],
      );
      if (!row) return tokenError(c, 'invalid_grant', 'Unknown authorization code');
      if (row.used_at) {
        // Replay: revoke everything minted from this code.
        await revokeFamily(row.family_id);
        return tokenError(c, 'invalid_grant', 'Authorization code already used');
      }
      const [claimed] = await db.query(`update planner.auth_codes set used_at = now() where code_hash = $1 and used_at is null returning 1`, [sha256(f.code)]);
      if (!claimed) return tokenError(c, 'invalid_grant', 'Authorization code already used');
      if (row.expired) return tokenError(c, 'invalid_grant', 'Authorization code expired');
      if (row.client_id !== f.client_id || row.redirect_uri !== f.redirect_uri) return tokenError(c, 'invalid_grant', 'client_id or redirect_uri mismatch');
      if (pkceChallenge(f.code_verifier) !== row.code_challenge) return tokenError(c, 'invalid_grant', 'PKCE verification failed');
      return c.json(await issueTokens(row.user_id, row.client_id, row.scope, row.resource, row.family_id), 200, { 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    }

    if (f.grant_type === 'refresh_token') {
      if (!f.refresh_token) return tokenError(c, 'invalid_request', 'refresh_token is required');
      const [row] = await db.query<{ user_id: string; client_id: string; scope: string; resource: string; family_id: string; used_at: Date | null; revoked_at: Date | null; expired: boolean }>(
        `select user_id, client_id, scope, resource, family_id, used_at, revoked_at, expires_at < now() as expired
         from planner.refresh_tokens where token_hash = $1`,
        [sha256(f.refresh_token)],
      );
      if (!row || row.revoked_at || row.expired) return tokenError(c, 'invalid_grant', 'Refresh token is invalid or expired');
      if (row.client_id !== f.client_id) return tokenError(c, 'invalid_grant', 'client_id mismatch');
      const [claimed] = await db.query(`update planner.refresh_tokens set used_at = now() where token_hash = $1 and used_at is null returning 1`, [sha256(f.refresh_token)]);
      if (!claimed || row.used_at) {
        // Rotation reuse detected: someone else may hold this token. Revoke the whole grant.
        await revokeFamily(row.family_id);
        return tokenError(c, 'invalid_grant', 'Refresh token was already used');
      }
      const requested = f.scope ? f.scope.split(/\s+/).filter(Boolean) : row.scope.split(' ');
      if (!requested.every((s) => row.scope.split(' ').includes(s))) return tokenError(c, 'invalid_scope', 'Cannot widen scope on refresh');
      return c.json(await issueTokens(row.user_id, row.client_id, requested.join(' '), row.resource, row.family_id), 200, { 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    }
    return tokenError(c, 'unsupported_grant_type', 'Supported: authorization_code, refresh_token');
  });

  // ---- Revocation (RFC 7009) ------------------------------------------------------------------
  app.post('/revoke', async (c) => {
    if (await limited(c, 'revoke', 600, 60)) return c.body(null, 429);
    const f = await readForm(c);
    if (f.token) {
      const h = sha256(f.token);
      const rows = await db.query<{ family_id: string }>(
        `select family_id from planner.access_tokens where token_hash = $1 union select family_id from planner.refresh_tokens where token_hash = $1`,
        [h],
      );
      for (const r of rows) await revokeFamily(r.family_id);
    }
    return c.body(null, 200);
  });

  // ---- Resource-server side -------------------------------------------------------------------
  async function verifyAccessToken(token: string): Promise<AuthInfo> {
    if (token.length > 200) throw new InvalidTokenError();
    const [row] = await db.query<{ user_id: string; client_id: string; scope: string; resource: string; exp: number }>(
      `select user_id, client_id, scope, resource, extract(epoch from expires_at)::bigint as exp
       from planner.access_tokens where token_hash = $1 and revoked_at is null and expires_at > now()`,
      [sha256(token)],
    );
    if (!row || row.resource !== resource) throw new InvalidTokenError();
    return {
      token,
      clientId: row.client_id,
      scopes: row.scope.split(' '),
      expiresAt: Number(row.exp),
      resource: new URL(row.resource),
      extra: { userId: row.user_id },
    };
  }

  return { routes: app, verifyAccessToken, metadata: { authorizationServer: asMetadata, protectedResource: prMetadata } };
}
