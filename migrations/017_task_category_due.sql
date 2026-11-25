-- Task work desk: category + due date (additive; safe if UI rolls back)
alter table tasks
  add column if not exists category text not null default 'work';

alter table tasks
  add column if not exists due_date date;

update tasks
set due_date = day
where due_date is null;

alter table tasks
  alter column due_date set default null;

create index if not exists tasks_owner_stage_due_date_idx
  on tasks (owner_sub, stage, due_date)
  where due_date is not null;
