alter table day_logs
  add column if not exists plan_board jsonb,
  add column if not exists plan_run_prompted boolean not null default false,
  add column if not exists plan_run_declined boolean not null default false;