alter table exam_programs
  add column if not exists exam_day_checklist jsonb not null default '[]'::jsonb;