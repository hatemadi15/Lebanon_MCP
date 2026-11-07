# Supabase setup

Not done yet: this needs a Supabase project, which is your decision.

1. **Apply the migrations** in `migrations/` in order. Use the Supabase SQL editor or `supabase db push`, as the project owner.
   - They create the private `planner` schema, which the REST API does not expose, and two roles with no login:
     - `planner_app`: runtime; reads the catalog, owns auth state, and accesses user data only through RLS.
     - `planner_ingest`: writes the catalog only.
2. **Give the roles passwords**, generated, never committed:
   ```sql
   alter role planner_app with login password '<generated>';
   ```
   ```sql
   alter role planner_ingest with login password '<generated>';
   ```
3. **Set connection strings.** Use the transaction pooler (port 6543), with user `planner_app.<project-ref>`:
   - `DATABASE_URL` (Vercel) for `planner_app`.
   - `INGEST_DATABASE_URL` (Vercel, used by the daily cron job) for `planner_ingest`.
4. **Housekeeping** (expired sign-in state, old rate-limit rows) runs from the app's scheduled job (`src/data/housekeeping.ts`); nothing to schedule in Supabase.
5. **Load the fixture** to try it before live data exists:
   ```bash
   INGEST_DATABASE_URL=... npm run ingest -- --from-fixture
   ```
   Then set `CATALOG_SOURCE=postgres`.

To delete one user's data manually:

```sql
delete from planner.users where id = '<uuid>';
```

Their data cascades.
