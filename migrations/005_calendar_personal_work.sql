alter table calendar_events
  add column if not exists start_time text not null default '';
