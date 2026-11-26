alter table day_logs
  add column if not exists routine_checks jsonb not null default '{}'::jsonb;
