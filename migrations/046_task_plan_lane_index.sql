alter table tasks
  add column if not exists plan_lane_index smallint check (
    plan_lane_index is null
    or (plan_lane_index >= 0 and plan_lane_index <= 1)
  );