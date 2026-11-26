alter table day_logs
  add column if not exists work_note text not null default '';
