import type { Db } from './db.js';

/**
 * Remove expired sign-in state and old rate-limit counters. Runs as the app
 * role from the scheduled job; none of these tables hold user data that is
 * still valid, and saved schedules are never touched.
 */
export async function purgeExpired(db: Db): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const steps: [string, string][] = [
    ['authorization_requests', `delete from planner.authorization_requests where expires_at < now() - interval '1 day' returning 1`],
    ['auth_codes', `delete from planner.auth_codes where expires_at < now() - interval '1 day' returning 1`],
    ['access_tokens', `delete from planner.access_tokens where expires_at < now() - interval '1 day' returning 1`],
    ['refresh_tokens', `delete from planner.refresh_tokens where expires_at < now() - interval '1 day' returning 1`],
    ['rate_limits', `delete from planner.rate_limits where window_start < now() - interval '1 hour' returning 1`],
  ];
  for (const [name, sql] of steps) counts[name] = (await db.query(sql)).length;
  return counts;
}
