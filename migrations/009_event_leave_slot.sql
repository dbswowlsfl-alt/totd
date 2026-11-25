alter table calendar_events
  add column if not exists leave_slot text;
