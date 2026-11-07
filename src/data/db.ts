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

export interface PgDbOptions {
  /**
   * Fail a query that gets no answer within this many ms (default 15 s). Without it, a query sent on
   * a connection that died unnoticed waits until the platform kills the request (300 s on Vercel).
   * Bulk ingestion passes a longer limit.
   */
  queryTimeoutMs?: number;
  /**
   * After this long without database use (default 30 s), start a fresh pool instead of reusing the
   * idle connections: Vercel can pause an instance between requests, and connections can die
   * while it is paused without the pool noticing.
   */
  freshAfterIdleMs?: number;
}

export async function createPgDb(connectionString: string, sslMode: DbSslMode = 'verify-full', opts: PgDbOptions = {}): Promise<Db> {
  const { default: pg } = await import('pg');
  const freshAfterIdleMs = opts.freshAfterIdleMs ?? 30_000;
  const options = {
    ...pgConnectionOptions(connectionString, sslMode),
    // Supabase transaction pooler: keep the pool small per serverless instance.
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    query_timeout: opts.queryTimeoutMs ?? 15_000,
    // Let the operating system notice a dead connection too.
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  };
  const newPool = () => {
    const p = new pg.Pool(options);
    // An idle connection the server drops is reported here; unhandled, it would crash the instance.
    p.on('error', (e) => console.error(JSON.stringify({ t: new Date().toISOString(), db: 'idle connection error', error: e.message })));
    return p;
  };
  let pool = newPool();
  let lastUsed = Date.now();
  /** The pool to use now: a fresh one after an idle spell, once nothing is using the old one. */
  const current = () => {
    const now = Date.now();
    if (now - lastUsed > freshAfterIdleMs && pool.totalCount === pool.idleCount && pool.waitingCount === 0) {
      const old = pool;
      pool = newPool();
      old.end().catch(() => undefined);
    }
    lastUsed = now;
    return pool;
  };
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
      return (await current().query(text, params)).rows as T[];
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>) {
      const client = await current().connect();
      // A connection problem (a timeout, a dropped socket) leaves the connection unusable: it is
      // discarded rather than rolled back and reused. Postgres errors (with a severity) are normal.
      let broken: Error | undefined;
      try {
        await client.query('begin');
        const out = await fn(wrap(client));
        await client.query('commit');
        return out;
      } catch (e) {
        if (e && typeof e === 'object' && 'severity' in e) await client.query('rollback').catch(() => undefined);
        else broken = e instanceof Error ? e : new Error(String(e));
        throw e;
      } finally {
        client.release(broken);
        lastUsed = Date.now();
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
