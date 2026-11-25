alter table day_logs
  add column if not exists work_form text not null default 'day_office';
