alter table tasks
  add column if not exists plan_blocks numeric(4,1) check (
    plan_blocks is null or (plan_blocks >= 0.5 and plan_blocks <= 24)
  );