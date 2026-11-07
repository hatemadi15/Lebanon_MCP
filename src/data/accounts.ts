import type { AccountStore, SavedSchedule } from '../mcp/server.js';
import { withUser, type Db } from './db.js';

/** User data access. Every query runs with the user's row-level-security context. */
export class PostgresAccountStore implements AccountStore {
  constructor(private readonly db: Db) {}

  async saveSchedule(userId: string, s: { institution: string; termCode: string; name: string; crns: string[] }): Promise<SavedSchedule> {
    const [row] = await withUser(this.db, userId, (tx) =>
      tx.query<{ id: string; created_at: Date }>(
        `insert into planner.saved_schedules (institution, term_code, name, crns) values ($1, $2, $3, $4) returning id, created_at`,
        [s.institution, s.termCode, s.name, s.crns],
      ),
    );
    return { id: row!.id, institution: s.institution, termCode: s.termCode, name: s.name, crns: s.crns, createdAt: new Date(row!.created_at).toISOString() };
  }

  async listSchedules(userId: string, termCode?: string): Promise<SavedSchedule[]> {
    const rows = await withUser(this.db, userId, (tx) =>
      tx.query<{ id: string; institution: string; term_code: string; name: string; crns: string[]; created_at: Date }>(
        `select id, institution, term_code, name, crns, created_at from planner.saved_schedules
         where ($1::text is null or term_code = $1) order by created_at desc limit 100`,
        [termCode ?? null],
      ),
    );
    return rows.map((r) => ({ id: r.id, institution: r.institution, termCode: r.term_code, name: r.name, crns: r.crns, createdAt: new Date(r.created_at).toISOString() }));
  }

  /** Deletes the user row; saved schedules, auth codes and tokens cascade. Pending magic links for the e-mail hash are removed too. */
  async deleteAllData(userId: string): Promise<{ savedSchedulesDeleted: number }> {
    return withUser(this.db, userId, async (tx) => {
      const [{ n } = { n: 0 }] = await tx.query<{ n: number }>(`select count(*)::int as n from planner.saved_schedules`);
      await tx.query(`delete from planner.magic_links where email_hash = (select email_hash from planner.users where id = planner.current_user_id())`);
      await tx.query(`delete from planner.users where id = planner.current_user_id()`);
      return { savedSchedulesDeleted: n };
    });
  }
}
