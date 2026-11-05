import { loadConfig, type Config } from './config.js';
import { createPgDb, type Db } from './data/db.js';
import { MemoryCatalog } from './data/memory.js';
import { PostgresCatalog } from './data/postgres.js';
import type { CatalogRepository } from './data/repository.js';
import { createApp } from './http/app.js';
import { MemoryRateLimiter, PostgresRateLimiter, type RateLimiter } from './security/rate-limit.js';

/** Wire the app from environment configuration (shared by the dev server and the Vercel entry). */
export async function buildRuntime(env: NodeJS.ProcessEnv = process.env) {
  const config: Config = loadConfig(env);
  let db: Db | undefined;
  if (config.DATABASE_URL) db = await createPgDb(config.DATABASE_URL);

  let catalog: CatalogRepository;
  if (config.CATALOG_SOURCE === 'postgres') {
    if (!db) throw new Error('CATALOG_SOURCE=postgres requires DATABASE_URL');
    catalog = new PostgresCatalog(db);
  } else {
    catalog = MemoryCatalog.fromFixtureFile();
  }
  const rateLimiter: RateLimiter = db ? new PostgresRateLimiter(db) : new MemoryRateLimiter();
  const app = createApp({ config, catalog, rateLimiter });
  return { app, config, db };
}
