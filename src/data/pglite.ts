import type { PGlite } from '@electric-sql/pglite';
import type { Db } from './db.js';
import { readMigrations } from './db.js';

/**
 * In-process Postgres (PGlite) for tests and local development without
 * Supabase. Not for production. `as(role)` runs queries as a non-owner role
 * so row-level security is enforced exactly as on Supabase.
 */
export async function createTestDb(dataDir?: string): Promise<{ pg: PGlite; admin: Db; as: (role: 'planner_app' | 'planner_ingest') => Db }> {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite(dataDir);
  const [{ exists } = { exists: false }] = (await pg.query<{ exists: boolean }>(`select exists (select 1 from pg_namespace where nspname = 'planner') as exists`)).rows;
  if (!exists) for (const m of readMigrations()) await pg.exec(m.sql);

  const make = (role: string | null): Db => {
    const run = async <T>(q: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>, text: string, params?: unknown[]) =>
      (await q(text, params)).rows as T[];
    return {
      async query<T>(text: string, params?: unknown[]) {
        if (!role) return run<T>((t, p) => pg.query(t, p), text, params);
        return pg.transaction(async (tx) => {
          await tx.query(`set local role ${role}`);
          return run<T>((t, p) => tx.query(t, p), text, params);
        });
      },
      async transaction<T>(fn: (tx: Db) => Promise<T>) {
        return pg.transaction(async (tx) => {
          if (role) await tx.query(`set local role ${role}`);
          const inner: Db = {
            query: async <U>(t: string, p?: unknown[]) => (await tx.query(t, p)).rows as U[],
            transaction: () => Promise.reject(new Error('nested transactions are not supported')),
          };
          return fn(inner);
        });
      },
      close: () => pg.close(),
    };
  };
  return { pg, admin: make(null), as: (role) => make(role) };
}
