-- Per-section refresh time from the data source (Resis sends one per section).
alter table planner.sections add column updated_at timestamptz;
