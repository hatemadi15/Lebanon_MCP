import { loadConfig, type Config } from './config.js';
import { createPgDb, type Db } from './data/db.js';
import { MemoryCatalog } from './data/memory.js';
import { BUNDLED_FIXTURES } from './data/fixtures.js';
import { PostgresCatalog } from './data/postgres.js';
import type { CatalogRepository } from './data/repository.js';
import { createApp, type AuthIntegration } from './http/app.js';
import { PostgresAccountStore } from './data/accounts.js';
import { createAuthServer } from './auth/server.js';
import { MagicLinkProvider } from './auth/providers/magic-link.js';
import { ResisAuthProvider } from './auth/providers/resis.js';
import { DevConsoleEmailSender, DisabledEmailSender, ResendEmailSender } from './auth/email.js';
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

  // Sign-in needs a database and a hashing secret; without them only the public catalog tools are served.
  let auth: AuthIntegration | undefined;
  let accounts: PostgresAccountStore | undefined;
  if (db && config.HASH_SECRET) {
    const email: EmailSender =
      config.EMAIL_TRANSPORT === 'resend'
        ? new ResendEmailSender(config.RESEND_API_KEY!, config.EMAIL_FROM!)
        : config.EMAIL_TRANSPORT === 'dev-console'
          ? new DevConsoleEmailSender()
          : new DisabledEmailSender();
    const providers = [
      new MagicLinkProvider({ db, email, rateLimiter, hashSecret: config.HASH_SECRET, baseUrl: config.PUBLIC_BASE_URL, allowedDomains: config.authEmailDomains }),
      new ResisAuthProvider(),
    ];
    auth = createAuthServer({ config, db, rateLimiter, providers, hashSecret: config.HASH_SECRET });
    accounts = new PostgresAccountStore(db);
  }
  const app = createApp({ config, catalog, rateLimiter, auth, accounts, db });
  return { app, config, db };
}
