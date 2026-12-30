import { createMcpHandler, originValidationResponse, type AuthInfo } from '@modelcontextprotocol/server';
import type { CatalogueStore } from '../catalogue/store.js';
import { Hono, type Context } from 'hono';
import type { Config } from '../config.js';
import type { CatalogRepository } from '../data/repository.js';
import type { Db } from '../data/db.js';
import type { Edition, UsageCounter } from '../data/usage.js';
import { buildServer, PROTECTED_TOOLS, TOOL_NAMES, USER_SCOPE, type AccountStore } from '../mcp/server.js';
import { timingSafeEqual } from 'node:crypto';
import { hmac } from '../security/crypto.js';
import type { RateLimiter } from '../security/rate-limit.js';
import { landingPage, privacyPage, supportPage, termsPage } from './pages.js';

export interface AuthIntegration {
  /** Verify a bearer token issued for this server. Throws on any invalid token. */
  verifyAccessToken(token: string): Promise<AuthInfo>;
  /** OAuth authorization-server routes (/authorize, /token, metadata...), mounted at the root. */
  routes: Hono;
}

export interface AppDeps {
  config: Config;
  catalog: CatalogRepository;
  rateLimiter: RateLimiter;
  accounts?: AccountStore;
  auth?: AuthIntegration;
  /** Used only by /healthz to report database reachability. */
  db?: Db;
  /** Scheduled job (Vercel Cron), authorised with a shared secret. */
  cron?: { secret: string; run: () => Promise<Record<string, unknown>> };
  /** Undergraduate catalogues per university (bundled datasets). */
  catalogues?: Partial<Record<'AUB' | 'LAU', CatalogueStore>>;
  /** Daily tool-call counts (counts only, nothing about who called). */
  usage?: UsageCounter;
}

const MAX_BODY_BYTES = 256 * 1024;

/** A parsed MCP POST: its raw text and JSON, and the JSON-RPC methods and tool names it calls. */
interface McpPost {
  text: string;
  body: unknown;
  methods: string[];
  toolCalls: string[];
}

export function clientIp(req: Request): string {
  return req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
}

/** Structured request log. Never includes IPs, tokens, e-mails or query strings. */
function log(entry: Record<string, unknown>) {
  if (process.env.NODE_ENV === 'test') return;
  console.log(JSON.stringify({ t: new Date().toISOString(), ...entry }));
}

export function resourceMetadataUrl(config: Config) {
  return `${config.PUBLIC_BASE_URL}/.well-known/oauth-protected-resource/mcp`;
}

export function bearerChallenge(config: Config, error?: { code: string; description: string }) {
  const parts = [`resource_metadata="${resourceMetadataUrl(config)}"`, `scope="${USER_SCOPE}"`];
  if (error) parts.push(`error="${error.code}"`, `error_description="${error.description}"`);
  return `Bearer ${parts.join(', ')}`;
}

export function createApp(deps: AppDeps): Hono {
  const { config } = deps;
  const app = new Hono();
  const secret = config.HASH_SECRET ?? 'dev-only-hash-secret-change-me-0123456789';
  const allowedOriginHosts = [
    ...config.allowedOrigins.map((o) => {
      try {
        return new URL(o).hostname;
      } catch {
        return o;
      }
    }),
    new URL(config.PUBLIC_BASE_URL).hostname,
    ...(config.NODE_ENV === 'production' ? [] : ['localhost', '127.0.0.1', '[::1]']),
  ];
  const chatgptUa = new RegExp(config.CHATGPT_UA_PATTERN, 'i');

  const handler = createMcpHandler(
    ({ authInfo }) =>
      buildServer(
        {
          catalog: deps.catalog,
          accounts: deps.accounts,
          catalogues: deps.catalogues,
          currentTermsPerUni: config.RESIS_TERMS_PER_UNI,
          authChallenge: () => bearerChallenge(config, { code: 'insufficient_scope', description: 'Sign in to use saved schedules' }),
        },
        { authInfo },
      ),
  );

  // The no-sign-in edition: the planning tools without saved schedules (see publicOnly).
  const publicHandler = createMcpHandler(() => buildServer({ catalog: deps.catalog, catalogues: deps.catalogues, publicOnly: true, currentTermsPerUni: config.RESIS_TERMS_PER_UNI }));

  // Security headers on every response.
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('Strict-Transport-Security', 'max-age=31536000');
    if (!c.res.headers.has('Content-Security-Policy'))
      c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  });

  app.get('/', (c) => c.html(landingPage(config)));
  // OpenAI's domain check for plugin submission: the token the portal shows, as plain text.
  app.get('/.well-known/openai-apps-challenge', (c) =>
    config.OPENAI_APPS_CHALLENGE ? c.text(config.OPENAI_APPS_CHALLENGE) : c.json({ error: 'not_found' }, 404),
  );
  app.get('/privacy', (c) => c.html(privacyPage(config)));
  app.get('/support', (c) => c.html(supportPage(config)));
  app.get('/terms', (c) => c.html(termsPage(config)));
  app.get('/healthz', async (c) => {
    let db: 'ok' | 'error' | 'none' = 'none';
    if (deps.db) {
      try {
        await deps.db.query('select 1');
        db = 'ok';
      } catch (e) {
        db = 'error';
        // Error class and message only (no connection string or credentials are part of pg errors).
        const err = e as { code?: string; message?: string };
        console.error(JSON.stringify({ t: new Date().toISOString(), event: 'db_health_error', code: err.code, message: err.message?.slice(0, 200) }));
      }
    }
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: db !== 'error', db, catalog: config.CATALOG_SOURCE, signIn: Boolean(deps.auth) }, db === 'error' ? 503 : 200);
  });

  if (deps.auth) app.route('/', deps.auth.routes);

  app.get('/internal/cron', async (c) => {
    const given = Buffer.from(c.req.header('authorization') ?? '');
    const expected = Buffer.from(`Bearer ${deps.cron?.secret ?? ''}`);
    if (!deps.cron || given.length !== expected.length || !timingSafeEqual(given, expected)) return c.json({ error: 'unauthorized' }, 401);
    const started = Date.now();
    const summary = await deps.cron.run();
    log({ path: '/internal/cron', status: 200, ms: Date.now() - started, summary });
    return c.json({ ok: true, ms: Date.now() - started, ...summary });
  });

  /** Count the tool calls of a request that went through. A failure here never affects the reply. */
  const countTools = async (edition: Edition, status: number, tools: string[]) => {
    const known = tools.filter((t) => TOOL_NAMES.has(t));
    if (!deps.usage || status >= 400 || !known.length) return;
    try {
      await deps.usage.record(edition, known);
    } catch (e) {
      log({ event: 'usage_count_error', message: (e as Error).message?.slice(0, 200) });
    }
  };

  const tooMany = (c: Context, retryAfter: number) =>
    c.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Rate limit exceeded; try again shortly.' } }, 429, {
      'Retry-After': String(Math.max(1, retryAfter)),
    });

  /**
   * What both MCP endpoints check first: the Origin header and the per-IP rate limit, then for a POST
   * the body size and JSON. Returns a response to stop with, or the parsed POST (null for GET/DELETE).
   */
  const preflight = async (c: Context): Promise<{ stop: Response } | { post: McpPost | null }> => {
    const req = c.req.raw;
    const badOrigin = originValidationResponse(req, allowedOriginHosts);
    if (badOrigin) return { stop: badOrigin };

    const ipBucket = 'ip:' + hmac(secret, clientIp(req)).toString('base64url').slice(0, 22);
    const ipLimit = await deps.rateLimiter.hit(ipBucket, config.RATE_LIMIT_PER_MINUTE_IP);
    if (!ipLimit.allowed) return { stop: tooMany(c, ipLimit.retryAfterSec) };

    if (req.method !== 'POST') return { post: null };
    const len = Number(req.headers.get('content-length') ?? 0);
    if (len > MAX_BODY_BYTES) return { stop: c.json({ error: 'Request body too large' }, 413) };
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return { stop: c.json({ error: 'Request body too large' }, 413) };
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return { stop: c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400) };
    }
    const messages = (Array.isArray(body) ? body : [body]) as { method?: string; params?: { name?: string } }[];
    const toolCalls = messages.filter((m) => m?.method === 'tools/call').map((m) => String(m.params?.name ?? ''));
    return { post: { text, body, methods: messages.map((m) => m?.method).filter(Boolean) as string[], toolCalls } };
  };

  app.all('/mcp', async (c) => {
    const started = Date.now();
    const req = c.req.raw;
    const pre = await preflight(c);
    if ('stop' in pre) return pre.stop;
    if (!pre.post) return handler.fetch(req);
    const { text, body, methods, toolCalls } = pre.post;

    // Authentication is optional: catalog tools work anonymously.
    let authInfo: AuthInfo | undefined;
    const authz = req.headers.get('authorization');
    if (authz) {
      const m = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/.exec(authz);
      try {
        if (!m || !deps.auth) throw new Error('unsupported');
        authInfo = await deps.auth.verifyAccessToken(m[1]!);
      } catch {
        return c.json({ error: 'invalid_token', error_description: 'The access token is invalid or expired' }, 401, {
          'WWW-Authenticate': bearerChallenge(config, { code: 'invalid_token', description: 'The access token is invalid or expired' }),
        });
      }
      const userBucket = 'user:' + String(authInfo.extra?.userId);
      const userLimit = await deps.rateLimiter.hit(userBucket, config.RATE_LIMIT_PER_MINUTE_USER);
      if (!userLimit.allowed) return tooMany(c, userLimit.retryAfterSec);
    } else if (deps.auth && toolCalls.some((t) => PROTECTED_TOOLS.has(t))) {
      // Claude starts sign-in only on an HTTP 401 before the tool runs. ChatGPT instead expects the
      // tool result to carry _meta["mcp/www_authenticate"], so let its request through to the tool.
      if (!chatgptUa.test(req.headers.get('user-agent') ?? '')) {
        log({ path: '/mcp', status: 401, tools: toolCalls, ms: Date.now() - started });
        return c.json({ error: 'unauthorized', error_description: 'Sign in to use saved schedules' }, 401, {
          'WWW-Authenticate': bearerChallenge(config),
        });
      }
    }

    const res = await handler.fetch(new Request(req, { body: text }), { authInfo, parsedBody: body });
    await countTools('full', res.status, toolCalls);
    log({ path: '/mcp', status: res.status, methods, tools: toolCalls, authed: Boolean(authInfo), ms: Date.now() - started });
    return res;
  });

  // The no-sign-in edition, for directories that list it as "No authentication" (ChatGPT's plugin
  // directory). It has no tools that need an account, so any Authorization header is ignored.
  app.all('/public/mcp', async (c) => {
    const started = Date.now();
    const req = c.req.raw;
    const pre = await preflight(c);
    if ('stop' in pre) return pre.stop;
    if (!pre.post) return publicHandler.fetch(req);
    const { text, body, methods, toolCalls } = pre.post;
    const res = await publicHandler.fetch(new Request(req, { body: text }), { parsedBody: body });
    await countTools('public', res.status, toolCalls);
    log({ path: '/public/mcp', status: res.status, methods, tools: toolCalls, ms: Date.now() - started });
    return res;
  });

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((err, c) => {
    log({ path: new URL(c.req.url).pathname, status: 500, error: err.name });
    return c.json({ error: 'server_error' }, 500);
  });
  return app;
}
