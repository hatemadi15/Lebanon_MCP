-- Users, OAuth authorization-server state, rate limits and saved schedules.
-- Privacy: no plaintext e-mail addresses, passwords or tokens are stored.
-- E-mails and tokens are stored only as HMAC/SHA-256 hashes.

-- The current user for row-level security, set per transaction by the server:
--   select set_config('planner.user_id', '<uuid>', true)
create or replace function planner.current_user_id() returns uuid
  language sql stable
  set search_path = ''
  as $$ select nullif(pg_catalog.current_setting('planner.user_id', true), '')::uuid $$;

create table planner.users (
  id uuid primary key default gen_random_uuid(),
  email_hash bytea not null unique,       -- HMAC-SHA256(HASH_SECRET, normalized e-mail)
  email_domain text not null,             -- e.g. mail.aub.edu (for display / allowlist audits)
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

-- Registered OAuth clients: Dynamic Client Registration (RFC 7591) and cached
-- Client ID Metadata Documents. Public clients only (no client secrets).
create table planner.oauth_clients (
  client_id text primary key,
  kind text not null check (kind in ('dcr', 'cimd')),
  client_name text,
  redirect_uris text[] not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  fetched_at timestamptz,                 -- CIMD: when the metadata document was last fetched
  last_used_at timestamptz
);

-- An OAuth authorization request that passed validation on /authorize and is
-- waiting for the person to sign in with one of the providers.
create table planner.authorization_requests (
  id uuid primary key default gen_random_uuid(),
  browser_binding_hash bytea not null,    -- hash of a secret cookie set in the browser that started the flow
  client_id text not null references planner.oauth_clients on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null,
  resource text not null,
  state text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index authorization_requests_expires_idx on planner.authorization_requests (expires_at);

-- Magic-link provider: one e-mailed link + one-time code per sign-in attempt.
create table planner.magic_links (
  id uuid primary key default gen_random_uuid(),
  authorization_request_id uuid not null references planner.authorization_requests on delete cascade,
  email_hash bytea not null,
  email_domain text not null,
  link_token_hash bytea not null unique,
  otp_hash bytea not null,
  attempts smallint not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index magic_links_request_idx on planner.magic_links (authorization_request_id);
create index magic_links_email_idx on planner.magic_links (email_hash, created_at);

create table planner.auth_codes (
  code_hash bytea primary key,
  family_id uuid not null default gen_random_uuid(), -- tokens minted from this code; code reuse revokes them
  user_id uuid not null references planner.users on delete cascade,
  client_id text not null references planner.oauth_clients on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null,
  resource text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create table planner.refresh_tokens (
  token_hash bytea primary key,
  family_id uuid not null,                -- all rotations of one grant; reuse revokes the family
  user_id uuid not null references planner.users on delete cascade,
  client_id text not null references planner.oauth_clients on delete cascade,
  scope text not null,
  resource text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz
);
create index refresh_tokens_family_idx on planner.refresh_tokens (family_id);

create table planner.access_tokens (
  token_hash bytea primary key,
  family_id uuid not null,
  user_id uuid not null references planner.users on delete cascade,
  client_id text not null references planner.oauth_clients on delete cascade,
  scope text not null,
  resource text not null,                 -- RFC 8707 audience; must equal this server's MCP URL
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index access_tokens_family_idx on planner.access_tokens (family_id);
create index access_tokens_user_idx on planner.access_tokens (user_id);

-- Fixed-window counters. Buckets are hashed (never raw IPs or e-mails).
create table planner.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (bucket, window_start)
);

create table planner.saved_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default planner.current_user_id() references planner.users on delete cascade,
  institution text not null,
  term_code text not null,
  name text not null check (char_length(name) between 1 and 80),
  crns text[] not null check (cardinality(crns) between 1 and 15),
  created_at timestamptz not null default now()
);
create index saved_schedules_user_idx on planner.saved_schedules (user_id);

-- Row-level security ---------------------------------------------------------

-- User data: each user sees and changes only their own rows, even if a query forgets a WHERE clause.
alter table planner.users enable row level security;
create policy users_self on planner.users for all to planner_app
  using (id = planner.current_user_id()) with check (id = planner.current_user_id());

alter table planner.saved_schedules enable row level security;
create policy saved_schedules_owner on planner.saved_schedules for all to planner_app
  using (user_id = planner.current_user_id()) with check (user_id = planner.current_user_id());

-- Authorization-server state is operated on by the server itself (token lookups
-- happen before a user is known), so the app role has full access; nobody else does.
do $$
declare t text;
begin
  foreach t in array array['oauth_clients', 'authorization_requests', 'magic_links', 'auth_codes', 'refresh_tokens', 'access_tokens', 'rate_limits'] loop
    execute format('alter table planner.%I enable row level security', t);
    execute format('create policy %I on planner.%I for all to planner_app using (true) with check (true)', t || '_server', t);
    execute format('grant select, insert, update, delete on planner.%I to planner_app', t);
  end loop;
end $$;
grant select, insert, update, delete on planner.users, planner.saved_schedules to planner_app;

-- Sign-in needs to find-or-create a user by e-mail hash before the user id is
-- known. This narrow SECURITY DEFINER function is the only path around the
-- users RLS policy.
create or replace function planner.upsert_user_by_email_hash(p_email_hash bytea, p_domain text)
  returns uuid
  language plpgsql
  security definer
  set search_path = planner, pg_temp
as $$
declare uid uuid;
begin
  insert into planner.users (email_hash, email_domain, last_login_at)
    values (p_email_hash, p_domain, now())
    on conflict (email_hash) do update set last_login_at = now()
    returning id into uid;
  return uid;
end $$;
revoke all on function planner.upsert_user_by_email_hash(bytea, text) from public;
grant execute on function planner.upsert_user_by_email_hash(bytea, text) to planner_app;
grant execute on function planner.current_user_id() to planner_app;

-- Housekeeping: remove expired auth state (call from a scheduled job).
create or replace function planner.purge_expired() returns void
  language sql security definer set search_path = planner, pg_temp
as $$
  delete from planner.authorization_requests where expires_at < now() - interval '1 day';
  delete from planner.auth_codes where expires_at < now() - interval '1 day';
  delete from planner.access_tokens where expires_at < now() - interval '1 day';
  delete from planner.refresh_tokens where expires_at < now() - interval '1 day';
  delete from planner.rate_limits where window_start < now() - interval '1 hour';
$$;
revoke all on function planner.purge_expired() from public;
grant execute on function planner.purge_expired() to planner_app;
