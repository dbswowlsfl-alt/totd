alter table tasks
  add column if not exists plan_start_time text check (
    plan_start_time is null or plan_start_time ~ '^[0-2][0-9]:[0-5][0-9]$'
  );