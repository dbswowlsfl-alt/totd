alter table day_logs
  add column if not exists checklist jsonb not null default '[]'::jsonb;

create table if not exists checklist_templates (
  id uuid primary key,
  owner_sub text not null,
  stage text not null,
  label text not null,
  start_time text not null default '',
  end_time text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_checklist_templates_owner
  on checklist_templates (owner_sub, stage, created_at);
