-- Course catalog (public data) in a private schema that Supabase's REST API does not expose.
-- All times are local wall-clock times in Asia/Beirut (Banner publishes local times without a zone).

create schema if not exists planner;
revoke all on schema planner from public;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'planner_app') then
    -- Runtime role for the MCP server. LOGIN and password are set by the operator (see supabase/README.md).
    create role planner_app nologin nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'planner_ingest') then
    -- Role for the ingestion job: writes catalog tables only.
    create role planner_ingest nologin nobypassrls;
  end if;
end $$;

grant usage on schema planner to planner_app, planner_ingest;

create table planner.terms (
  institution text not null check (institution in ('AUB', 'LAU')),
  code text not null check (code ~ '^\d{6}$'),
  name text not null,
  view_only boolean,                      -- null when the source does not say
  -- Provenance of the catalog data for this term; null until ingested.
  source text,
  source_url text,
  fetched_at timestamptz,
  primary key (institution, code)
);

create table planner.courses (
  institution text not null,
  term_code text not null,
  course_key text not null,               -- "EECE 230"
  subject text not null,
  number text not null,
  title text not null,
  credits numeric(5, 2),
  attributes text[] not null default '{}',
  primary key (institution, term_code, course_key),
  foreign key (institution, term_code) references planner.terms on delete cascade
);
create index courses_title_idx on planner.courses using gin (to_tsvector('simple', title));

create table planner.instructors (
  id bigint generated always as identity primary key,
  name text not null unique
);

create table planner.sections (
  institution text not null,
  term_code text not null,
  crn text not null check (crn ~ '^\d{4,6}$'),
  course_key text not null,
  section text not null,
  title text not null,
  schedule_type text not null,
  credits numeric(5, 2),
  attributes text[] not null default '{}',
  levels text[] not null default '{}',
  campus text,
  instructional_method text,
  restrictions text[] not null default '{}',
  seats_capacity integer,
  seats_enrolled integer,
  seats_remaining integer,
  waitlist_capacity integer,
  waitlist_enrolled integer,
  primary key (institution, term_code, crn),
  foreign key (institution, term_code, course_key) references planner.courses on delete cascade
);
create index sections_course_idx on planner.sections (institution, term_code, course_key);

create table planner.section_instructors (
  institution text not null,
  term_code text not null,
  crn text not null,
  instructor_id bigint not null references planner.instructors,
  position smallint not null,             -- 0 = primary
  primary key (institution, term_code, crn, instructor_id),
  foreign key (institution, term_code, crn) references planner.sections on delete cascade
);
create index section_instructors_instructor_idx on planner.section_instructors (instructor_id);

-- One row per meeting per day. Rows with null day/time are TBA meetings.
create table planner.section_meetings (
  institution text not null,
  term_code text not null,
  crn text not null,
  meeting_idx smallint not null,          -- position of the meeting within the section
  day char(1) check (day in ('M', 'T', 'W', 'R', 'F', 'S', 'U')),
  start_time time,                        -- Asia/Beirut local
  end_time time,                          -- Asia/Beirut local
  location text,
  schedule_type text not null,
  start_date date,
  end_date date,
  instructor_ids bigint[] not null default '{}',
  check ((start_time is null) = (end_time is null)),
  check (start_time is null or end_time > start_time),
  foreign key (institution, term_code, crn) references planner.sections on delete cascade
);
create unique index section_meetings_uniq on planner.section_meetings (institution, term_code, crn, meeting_idx, coalesce(day, '-'));

-- Which components of a course must be taken together (lecture + recitation, ...).
create table planner.link_rules (
  institution text not null,
  term_code text not null,
  course_key text not null,
  components text[] not null,
  pairs jsonb,                            -- primary section id -> allowed companion ids, when known
  basis text not null check (basis in ('inferred', 'banner-link-id', 'resis')),
  primary key (institution, term_code, course_key),
  foreign key (institution, term_code, course_key) references planner.courses on delete cascade
);

-- Catalog data is public: the app can read it, only the ingestion role can write it.
do $$
declare t text;
begin
  foreach t in array array['terms', 'courses', 'instructors', 'sections', 'section_instructors', 'section_meetings', 'link_rules'] loop
    execute format('alter table planner.%I enable row level security', t);
    execute format('create policy %I on planner.%I for select to planner_app, planner_ingest using (true)', t || '_read', t);
    execute format('create policy %I on planner.%I for all to planner_ingest using (true) with check (true)', t || '_ingest_write', t);
    execute format('grant select on planner.%I to planner_app', t);
    execute format('grant select, insert, update, delete on planner.%I to planner_ingest', t);
  end loop;
end $$;
grant usage on all sequences in schema planner to planner_ingest;
