import { describe, expect, it } from 'vitest';
import { withUser } from '../src/data/db.js';
import { createTestDb } from '../src/data/pglite.js';

describe('migrations and row-level security', () => {
  it('applies cleanly and isolates saved schedules per user', async () => {
    const { as } = await createTestDb();
    const app = as('planner_app');
    const [a] = await app.query<{ id: string }>(`select planner.upsert_user_by_email_hash($1, 'mail.aub.edu') as id`, [Buffer.from('a')]);
    const [b] = await app.query<{ id: string }>(`select planner.upsert_user_by_email_hash($1, 'mail.aub.edu') as id`, [Buffer.from('b')]);
    // Same e-mail hash -> same user.
    const [a2] = await app.query<{ id: string }>(`select planner.upsert_user_by_email_hash($1, 'mail.aub.edu') as id`, [Buffer.from('a')]);
    expect(a2!.id).toBe(a!.id);

    await withUser(app, a!.id, (tx) =>
      tx.query(`insert into planner.saved_schedules (institution, term_code, name, crns) values ('AUB','202710','mine',array['11341'])`),
    );
    await withUser(app, b!.id, (tx) =>
      tx.query(`insert into planner.saved_schedules (institution, term_code, name, crns) values ('AUB','202710','theirs',array['11342'])`),
    );

    // A query with no WHERE clause still only sees the caller's rows.
    const seenByA = await withUser(app, a!.id, (tx) => tx.query<{ name: string }>(`select name from planner.saved_schedules`));
    expect(seenByA.map((r) => r.name)).toEqual(['mine']);

    // No user context -> nothing visible.
    expect(await app.query(`select * from planner.saved_schedules`)).toEqual([]);
    expect(await app.query(`select * from planner.users`)).toEqual([]);

    // A user cannot write rows for someone else.
    await expect(
      withUser(app, a!.id, (tx) =>
        tx.query(`insert into planner.saved_schedules (user_id, institution, term_code, name, crns) values ($1,'AUB','202710','x',array['1'])`, [b!.id]),
      ),
    ).rejects.toThrow(/row-level security/);

    // Deleting your own user removes your data and nobody else's.
    await withUser(app, a!.id, (tx) => tx.query(`delete from planner.users where id = planner.current_user_id()`));
    const left = await withUser(app, b!.id, (tx) => tx.query<{ name: string }>(`select name from planner.saved_schedules`));
    expect(left.map((r) => r.name)).toEqual(['theirs']);
  });

  it('lets the app read the catalog but not write it', async () => {
    const { as } = await createTestDb();
    await as('planner_ingest').query(`insert into planner.terms (institution, code, name) values ('AUB','202710','Fall 2026-2027')`);
    expect(await as('planner_app').query(`select code from planner.terms`)).toEqual([{ code: '202710' }]);
    await expect(as('planner_app').query(`insert into planner.terms (institution, code, name) values ('AUB','202720','x')`)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('Postgres rate limiter', () => {
  it('counts per bucket and window, and fails open when the database errors', async () => {
    const { PostgresRateLimiter } = await import('../src/security/rate-limit.js');
    const { as } = await createTestDb();
    const rl = new PostgresRateLimiter(as('planner_app'));
    expect((await rl.hit('ip:a', 2)).allowed).toBe(true);
    expect((await rl.hit('ip:a', 2)).allowed).toBe(true);
    expect((await rl.hit('ip:a', 2)).allowed).toBe(false);
    expect((await rl.hit('ip:b', 2)).allowed).toBe(true);
    let errors = 0;
    const broken = new PostgresRateLimiter({ query: async () => { throw new Error('down'); }, transaction: async () => { throw new Error('down'); } }, () => errors++);
    expect((await broken.hit('ip:a', 1)).allowed).toBe(true);
    expect(errors).toBe(1);
  });
});

describe('housekeeping', () => {
  it('removes expired auth state and old rate-limit windows as the app role', async () => {
    const { purgeExpired } = await import('../src/data/housekeeping.js');
    const { as, admin } = await createTestDb();
    await admin.query(`insert into planner.rate_limits (bucket, window_start, count) values ('old', now() - interval '2 hours', 1), ('new', now(), 1)`);
    await admin.query(`insert into planner.oauth_clients (client_id, kind, redirect_uris) values ('c', 'dcr', array['https://x.example/cb'])`);
    await admin.query(
      `insert into planner.authorization_requests (browser_binding_hash, client_id, redirect_uri, code_challenge, scope, resource, expires_at)
       values ('\\x00', 'c', 'https://x.example/cb', 'x', 'schedules', 'r', now() - interval '2 days'),
              ('\\x01', 'c', 'https://x.example/cb', 'x', 'schedules', 'r', now() + interval '10 minutes')`,
    );
    const counts = await purgeExpired(as('planner_app'));
    expect(counts).toMatchObject({ rate_limits: 1, authorization_requests: 1 });
    expect(await admin.query(`select bucket from planner.rate_limits`)).toEqual([{ bucket: 'new' }]);
    expect(await admin.query(`select count(*)::int as n from planner.authorization_requests`)).toEqual([{ n: 1 }]);
  });
});
