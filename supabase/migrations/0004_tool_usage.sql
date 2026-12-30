-- How often each tool is used: one row per day (Beirut time), edition and tool, holding a count.
-- Nothing else is kept: no user, IP address, token, or what was asked. Written by the MCP endpoints
-- (src/data/usage.ts) as planner_app. Read it with, for example:
--   select tool, sum(calls) from planner.tool_usage group by tool order by 2 desc;
create table planner.tool_usage (
  day date not null,
  edition text not null check (edition in ('full', 'public')),
  tool text not null check (tool ~ '^[a-z_]{1,64}$'),
  calls integer not null default 0 check (calls >= 0),
  primary key (day, edition, tool)
);

alter table planner.tool_usage enable row level security;
create policy tool_usage_server on planner.tool_usage for all to planner_app using (true) with check (true);
grant select, insert, update on planner.tool_usage to planner_app;
