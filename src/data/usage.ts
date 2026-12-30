import type { Db } from './db.js';

export type Edition = 'full' | 'public';

/**
 * Daily counts of tool calls, per edition (/mcp or /public/mcp). Counts only: nothing about who
 * called, from where, or what they asked, so the counts identify no one.
 */
export interface UsageCounter {
  record(edition: Edition, tools: string[]): Promise<void>;
}

const tally = (tools: string[]) => {
  const counts = new Map<string, number>();
  for (const t of tools) counts.set(t, (counts.get(t) ?? 0) + 1);
  return counts;
};

export class PostgresUsageCounter implements UsageCounter {
  constructor(private readonly db: Db) {}

  async record(edition: Edition, tools: string[]): Promise<void> {
    if (!tools.length) return;
    const counts = tally(tools);
    // The day is Beirut's, where the students are.
    await this.db.query(
      `insert into planner.tool_usage (day, edition, tool, calls)
       select (now() at time zone 'Asia/Beirut')::date, $1, x.tool, x.calls
       from unnest($2::text[], $3::int[]) as x(tool, calls)
       on conflict (day, edition, tool) do update set calls = planner.tool_usage.calls + excluded.calls`,
      [edition, [...counts.keys()], [...counts.values()]],
    );
  }
}

/** For tests and local runs without a database. */
export class MemoryUsageCounter implements UsageCounter {
  readonly counts = new Map<string, number>();

  async record(edition: Edition, tools: string[]): Promise<void> {
    for (const [tool, n] of tally(tools)) this.counts.set(`${edition}:${tool}`, (this.counts.get(`${edition}:${tool}`) ?? 0) + n);
  }
}
