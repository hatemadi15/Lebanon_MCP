import { z } from 'zod';

/**
 * All configuration comes from environment variables. Secrets are never
 * hard-coded; see .env.example for the full list.
 */
const csv = (s: string | undefined) =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Public base URL of this deployment, e.g. https://planner.example.com (no trailing slash). */
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'),
  PORT: z.coerce.number().int().positive().default(3000),

  /** "fixture" serves the bundled snapshot; "postgres" reads the ingested catalog. */
  CATALOG_SOURCE: z.enum(['fixture', 'postgres']).default('fixture'),
  DATABASE_URL: z.string().optional(),
  /** TLS for Postgres: verify-full (default), require (encrypt without verification), disable (local only). */
  DATABASE_SSL: z.enum(['verify-full', 'require', 'disable']).default('verify-full'),

  /** Comma-separated allowlist of university email domains for magic-link sign-in. */
  AUTH_EMAIL_DOMAINS: z.string().default('mail.aub.edu,aub.edu.lb,lau.edu,lau.edu.lb'),
  /** HMAC key used to hash IPs / emails for rate limiting and lookups. 32+ random bytes. */
  HASH_SECRET: z.string().min(32).optional(),
  /** Encryption key (base64, 32 bytes) for third-party tokens at rest, e.g. future Resis tokens. */
  TOKEN_ENCRYPTION_KEY: z.string().optional(),

  /** Email delivery for magic links: "resend" (production), "dev-console" (local only), or "disabled". */
  EMAIL_TRANSPORT: z.enum(['resend', 'dev-console', 'disabled']).default('disabled'),
  /** Sender, e.g. "Lebanon Course Planner <signin@mail.example.com>", on a domain verified with the provider. */
  EMAIL_FROM: z.string().optional(),
  /** Secret. Resend API key with sending access only. */
  RESEND_API_KEY: z.string().optional(),

  /** Extra allowed browser Origins for the MCP endpoint (comma-separated). */
  ALLOWED_ORIGINS: z.string().default('https://claude.ai,https://chatgpt.com'),
  /** User-Agent pattern that identifies ChatGPT, which wants tool-level auth challenges instead of HTTP 401. */
  CHATGPT_UA_PATTERN: z.string().default('openai|chatgpt'),

  /**
   * Per IP address. Tool calls come from Claude's and ChatGPT's servers, so one IP stands for many
   * students at once: this guards against floods, not individuals (RATE_LIMIT_PER_MINUTE_USER does).
   */
  RATE_LIMIT_PER_MINUTE_IP: z.coerce.number().int().positive().default(1200),
  RATE_LIMIT_PER_MINUTE_USER: z.coerce.number().int().positive().default(60),

  /**
   * Domain-verification token from OpenAI's plugin portal, served as plain text at
   * /.well-known/openai-apps-challenge. Not a secret: the portal checks that this URL returns it.
   */
  OPENAI_APPS_CHALLENGE: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().min(8).max(512).regex(/^\S+$/).optional()),

  /** Banner ingestion is OFF unless explicitly enabled (see README "Data source and terms"). */
  BANNER_INGEST_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  BANNER_BASE_URL: z.string().url().default('https://www-banner.aub.edu.lb/pls/weba'),
  BANNER_USER_AGENT: z.string().default('LebanonCoursePlannerBot/0.1 (+contact: see README)'),
  BANNER_MIN_DELAY_MS: z.coerce.number().int().min(500).default(2000),

  /** Resis read-only API (data source agreed with Resis's author). Off until a key is issued. */
  RESIS_INGEST_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  RESIS_API_URL: z.string().url().default('https://resis.org/api/'),
  /** Secret. Sent only in the Authorization header, never in URLs or logs. */
  RESIS_API_KEY: z.string().optional(),
  /** Resis allows about 5 requests per minute; stay safely under it. */
  RESIS_MIN_DELAY_MS: z.coerce.number().int().min(1000).default(13_000),
  /** How many of the newest semesters per university to keep in sync. These are the current terms: the ones schedules are built for. */
  RESIS_TERMS_PER_UNI: z.coerce.number().int().min(1).max(6).default(2),
  /**
   * Older semesters per university kept for history ("when was this course last offered, who taught it?").
   * Never used for schedules. Each is downloaded once, since a finished semester no longer changes.
   */
  RESIS_PAST_TERMS_PER_UNI: z.coerce.number().int().min(0).max(12).default(6),
  /** The daily job starts no past-term download after this many seconds, so a first backfill spreads over a few runs. */
  RESIS_INGEST_BUDGET_SECONDS: z.coerce.number().int().min(30).max(800).default(150),

  /** Secret. Vercel sends it as "Authorization: Bearer <CRON_SECRET>" to scheduled jobs. */
  CRON_SECRET: z.string().min(32).optional(),
  /** Secret. Connection string for the planner_ingest role, used by the scheduled sync. */
  INGEST_DATABASE_URL: z.string().optional(),
});

export type Config = z.infer<typeof EnvSchema> & {
  authEmailDomains: string[];
  allowedOrigins: string[];
  mcpUrl: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // The production Vercel project stores the Resend key as RESIS_MCP_RESEND (sensitive variables
  // cannot be renamed in Vercel); accept it as an alias for RESEND_API_KEY.
  if (!env.RESEND_API_KEY && env.RESIS_MCP_RESEND) env = { ...env, RESEND_API_KEY: env.RESIS_MCP_RESEND };
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    // Only report variable names, never values.
    const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid configuration for: ${names}`);
  }
  const c = parsed.data;
  if (c.NODE_ENV === 'production') {
    // Hashes are only persisted when a database is configured; without one, rate-limit buckets live in memory.
    if (c.DATABASE_URL && !c.HASH_SECRET) throw new Error('HASH_SECRET is required in production when DATABASE_URL is set');
    if (c.EMAIL_TRANSPORT === 'dev-console') throw new Error('EMAIL_TRANSPORT=dev-console is not allowed in production');
    if (!c.PUBLIC_BASE_URL.startsWith('https://')) throw new Error('PUBLIC_BASE_URL must be https in production');
  }
  if (c.EMAIL_TRANSPORT === 'resend' && (!c.RESEND_API_KEY || !c.EMAIL_FROM)) {
    throw new Error('EMAIL_TRANSPORT=resend requires RESEND_API_KEY and EMAIL_FROM');
  }
  const base = c.PUBLIC_BASE_URL.replace(/\/+$/, '');
  return {
    ...c,
    PUBLIC_BASE_URL: base,
    authEmailDomains: csv(c.AUTH_EMAIL_DOMAINS),
    allowedOrigins: csv(c.ALLOWED_ORIGINS),
    mcpUrl: `${base}/mcp`,
  };
}
