import { loadConfig, type Config } from './config.js';
import { BUNDLED_CATALOGUES } from './catalogue/bundled.js';
import { CatalogueStore } from './catalogue/store.js';
import { createPgDb, type Db } from './data/db.js';
import { MemoryCatalog } from './data/memory.js';
import { BUNDLED_FIXTURES } from './data/fixtures.js';
import { PostgresCatalog } from './data/postgres.js';
import { PostgresUsageCounter } from './data/usage.js';
import type { CatalogRepository } from './data/repository.js';
import { createApp, type AuthIntegration } from './http/app.js';
import { PostgresAccountStore } from './data/accounts.js';
import { createAuthServer } from './auth/server.js';
import { MagicLinkProvider } from './auth/providers/magic-link.js';
import { ResisAuthProvider } from './auth/providers/resis.js';
import { DevConsoleEmailSender, ResendEmailSender, senderAddressOf } from './auth/email.js';
import { purgeExpired } from './data/housekeeping.js';
import { ingestResis, postgresSnapshotStore } from './ingest/resis.js';
import { ResisClient } from './sources/resis/client.js';
import type { EmailSender } from './auth/types.js';
import { MemoryRateLimiter, PostgresRateLimiter, type RateLimiter } from './security/rate-limit.js';

/** Wire the app from environment configuration (shared by the dev server and the Vercel entry). */
export async function buildRuntime(env: NodeJS.ProcessEnv = process.env) {
  const config: Config = loadConfig(env);
  let db: Db | undefined;
  if (config.DATABASE_URL?.startsWith('pglite:')) {
    // Local development only: in-process Postgres with the real migrations, seeded with the fixture.
    if (config.NODE_ENV === 'production') throw new Error('pglite: databases are for local development only');
    // Variable specifier: keeps PGlite (a dev dependency with a large WASM payload) out of production bundles.
    const pgliteModule = './data/pglite.js';
    const { createTestDb } = (await import(pgliteModule)) as typeof import('./data/pglite.js');
    const { replaceTermSnapshot } = await import('./data/postgres.js');
    const local = await createTestDb(config.DATABASE_URL.slice('pglite:'.length) || undefined);
    for (const f of BUNDLED_FIXTURES) await replaceTermSnapshot(local.as('planner_ingest'), f.snapshot, f.terms);
    db = local.as('planner_app');
  } else if (config.DATABASE_URL) {
    db = await createPgDb(config.DATABASE_URL, config.DATABASE_SSL);
  }

  let catalog: CatalogRepository;
  if (config.CATALOG_SOURCE === 'postgres') {
    if (!db) throw new Error('CATALOG_SOURCE=postgres requires DATABASE_URL');
    catalog = new PostgresCatalog(db);
  } else {
    catalog = MemoryCatalog.fromFixtures(BUNDLED_FIXTURES);
  }
  const rateLimiter: RateLimiter = db ? new PostgresRateLimiter(db) : new MemoryRateLimiter();

  // Sign-in needs a database, a hashing secret and a way to send e-mail; without them only the
  // public catalog tools are served (saved-schedule tools explain that sign-in is not set up).
  let auth: AuthIntegration | undefined;
  let accounts: PostgresAccountStore | undefined;
  if (db && config.HASH_SECRET && config.EMAIL_TRANSPORT !== 'disabled') {
    const email: EmailSender =
      config.EMAIL_TRANSPORT === 'resend' ? new ResendEmailSender(config.RESEND_API_KEY!, config.EMAIL_FROM!) : new DevConsoleEmailSender();
    const providers = [
      new MagicLinkProvider({
        db,
        email,
        rateLimiter,
        hashSecret: config.HASH_SECRET,
        baseUrl: config.PUBLIC_BASE_URL,
        allowedDomains: config.authEmailDomains,
        senderAddress: senderAddressOf(config.EMAIL_FROM),
      }),
      new ResisAuthProvider(),
    ];
    auth = createAuthServer({ config, db, rateLimiter, providers, hashSecret: config.HASH_SECRET });
    accounts = new PostgresAccountStore(db);
  }

  // Daily scheduled job: sync the newest Resis semesters (and older ones kept for history), then purge expired sign-in state.
  const cron = config.CRON_SECRET
    ? {
        secret: config.CRON_SECRET,
        run: async (): Promise<Record<string, unknown>> => {
          const started = Date.now();
          const out: Record<string, unknown> = {};
          if (config.RESIS_INGEST_ENABLED && config.RESIS_API_KEY && config.INGEST_DATABASE_URL) {
            // Bulk writes: a longer per-query limit than requests get.
            const ingestDb = await createPgDb(config.INGEST_DATABASE_URL, config.DATABASE_SSL, { queryTimeoutMs: 120_000 });
            try {
              const client = new ResisClient({ baseUrl: config.RESIS_API_URL, apiKey: config.RESIS_API_KEY, minDelayMs: config.RESIS_MIN_DELAY_MS });
              out.resis = await ingestResis(client, postgresSnapshotStore(ingestDb), {
                institutions: ['AUB', 'LAU'],
                termsPerUni: config.RESIS_TERMS_PER_UNI,
                pastTermsPerUni: config.RESIS_PAST_TERMS_PER_UNI,
                deadline: started + config.RESIS_INGEST_BUDGET_SECONDS * 1000,
              });
              out.resisRequests = client.requests;
              if (catalog instanceof PostgresCatalog) catalog.invalidate();
            } catch (e) {
              out.resis = { error: e instanceof Error ? e.message : 'failed' };
            } finally {
              await ingestDb.close?.();
            }
          } else out.resis = 'disabled';
          if (db) {
            try {
              out.housekeeping = await purgeExpired(db);
            } catch (e) {
              out.housekeeping = { error: e instanceof Error ? e.message : 'failed' };
            }
          }
          return out;
        },
      }
    : undefined;

  const catalogues = Object.fromEntries(Object.entries(BUNDLED_CATALOGUES).map(([inst, data]) => [inst, new CatalogueStore(data!)]));
  const usage = db ? new PostgresUsageCounter(db) : undefined;
  const app = createApp({ config, catalog, rateLimiter, auth, accounts, db, cron, catalogues, usage });
  return { app, config, db };
}
