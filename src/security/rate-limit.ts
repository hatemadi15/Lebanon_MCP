import type { Db } from '../data/db.js';

export interface RateLimiter {
  /** Count one hit for `bucket`; returns whether it is within `limit` per `windowSec`. */
  hit(bucket: string, limit: number, windowSec?: number): Promise<{ allowed: boolean; retryAfterSec: number }>;
}

const windowStart = (now: number, windowSec: number) => Math.floor(now / 1000 / windowSec) * windowSec;

/** Per-process limiter for local development and tests. */
export class MemoryRateLimiter implements RateLimiter {
  private counts = new Map<string, number>();
  constructor(private readonly now: () => number = Date.now) {}
  async hit(bucket: string, limit: number, windowSec = 60) {
    const w = windowStart(this.now(), windowSec);
    const key = `${bucket}@${w}`;
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    if (this.counts.size > 10_000) for (const k of this.counts.keys()) if (!k.endsWith(`@${w}`)) this.counts.delete(k);
    return { allowed: n <= limit, retryAfterSec: w + windowSec - Math.floor(this.now() / 1000) };
  }
}

/**
 * Shared limiter across serverless instances, backed by planner.rate_limits. Bucket names must already be hashed.
 * Fails open: if the database is unavailable, requests are allowed rather than taking the public tools down.
 */
export class PostgresRateLimiter implements RateLimiter {
  constructor(
    private readonly db: Db,
    private readonly onError: (e: unknown) => void = () => console.error(JSON.stringify({ t: new Date().toISOString(), event: 'rate_limit_db_error' })),
  ) {}
  async hit(bucket: string, limit: number, windowSec = 60) {
    const w = windowStart(Date.now(), windowSec);
    const retryAfterSec = w + windowSec - Math.floor(Date.now() / 1000);
    try {
      const [row] = await this.db.query<{ count: number }>(
        `insert into planner.rate_limits (bucket, window_start, count) values ($1, to_timestamp($2), 1)
         on conflict (bucket, window_start) do update set count = planner.rate_limits.count + 1
         returning count`,
        [bucket, w],
      );
      return { allowed: (row?.count ?? 0) <= limit, retryAfterSec };
    } catch (e) {
      this.onError(e);
      return { allowed: true, retryAfterSec };
    }
  }
}
