import { PGlite } from '@electric-sql/pglite';
import type { Db } from '../src/data/db.js';
import { readMigrations } from '../src/data/db.js';

/**
 * In-process Postgres for tests. `asRole` runs queries as a non-owner role so
 * row-level security is actually enforced.
 */
export async function createTestDb(): Promise<{ pg: PGlite; admin: Db; as: (role: 'planner_app' | 'planner_ingest') => Db }> {
  const pg = new PGlite();
  for (const m of readMigrations()) await pg.exec(m.sql);

  const make = (role: string | null): Db => {
    const run = async <T>(q: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>, text: string, params?: unknown[]) =>
      (await q(text, params)).rows as T[];
    const db: Db = {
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
            transaction: () => Promise.reject(new Error('nested')),
          };
          return fn(inner);
        });
      },
    };
    return db;
  };
  return { pg, admin: make(null), as: (role) => make(role) };
}
