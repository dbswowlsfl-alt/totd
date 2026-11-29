alter table tasks
  add column if not exists scheduled_end_time text not null default '';
