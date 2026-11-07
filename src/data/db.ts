import { readdirSync, readFileSync } from 'node:fs';
import { rootCertificates } from 'node:tls';
import { SUPABASE_ROOT_CA_2021 } from './supabase-ca.js';
import { join } from 'node:path';

/** Minimal database interface so the same code runs on node-postgres (Supabase) and PGlite (tests). */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

/** Run `fn` in a transaction with row-level-security context set to `userId`. */
export async function withUser<T>(db: Db, userId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('planner.user_id', $1, true)`, [userId]);
    return fn(tx);
  });
}

export type DbSslMode = 'verify-full' | 'require' | 'disable';

/**
 * TLS options for node-postgres. Default is verify-full against the system CAs plus Supabase's
 * public root CA. Any sslmode in the URL is ignored so this setting is the single source of truth.
 */
export function pgConnectionOptions(connectionString: string, mode: DbSslMode = 'verify-full') {
  const url = new URL(connectionString);
  for (const p of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) url.searchParams.delete(p);
  const ssl =
    mode === 'disable'
      ? false
      : mode === 'require'
        ? { rejectUnauthorized: false }
        : { rejectUnauthorized: true, ca: [...rootCertificates, SUPABASE_ROOT_CA_2021] };
  return { connectionString: url.toString(), ssl };
}

export async function createPgDb(connectionString: string, sslMode: DbSslMode = 'verify-full'): Promise<Db> {
  const { default: pg } = await import('pg');
  // Supabase transaction pooler: keep the pool small per serverless instance.
  const pool = new pg.Pool({ ...pgConnectionOptions(connectionString, sslMode), max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000 });
  const wrap = (runner: { query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Db => ({
    async query<T>(text: string, params?: unknown[]) {
      return (await runner.query(text, params)).rows as T[];
    },
    async transaction() {
      throw new Error('nested transactions are not supported');
    },
  });
  return {
    async query<T>(text: string, params?: unknown[]) {
      return (await pool.query(text, params)).rows as T[];
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const out = await fn(wrap(client));
        await client.query('commit');
        return out;
      } catch (e) {
        await client.query('rollback').catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

export const MIGRATIONS_DIR = join(import.meta.dirname, '..', '..', 'supabase', 'migrations');

export function readMigrations(): { name: string; sql: string }[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS_DIR, name), 'utf8') }));
}
