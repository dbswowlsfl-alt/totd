alter table day_logs
  add column if not exists leave_slot text;

alter table calendar_events
  add column if not exists source_day date;
