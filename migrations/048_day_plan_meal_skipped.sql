alter table day_logs
  add column if not exists plan_meal_skipped boolean not null default false;