alter table tasks
  add column if not exists scheduled_date date;

alter table tasks
  add column if not exists scheduled_time text not null default '';

create index if not exists tasks_owner_stage_scheduled_date_idx
  on tasks (owner_sub, stage, scheduled_date)
  where scheduled_date is not null;
