-- 시험일 5단계 런북(체크리스트) 마스터 항목
create table if not exists exam_runbook_items (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  program_id uuid not null references exam_programs(id) on delete cascade,
  phase text not null check (phase in ('pre', 'day', 'd1', 'd2', 'result')),
  area text not null default '',
  time_label text not null default '',
  title text not null,
  links_text text not null default '',
  template_copy_text text not null default '',
  note text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists exam_runbook_items_program_idx
  on exam_runbook_items (owner_sub, stage, program_id, phase, sort_order);

-- 회차(occurrence_date)별 완료 체크·메모
create table if not exists exam_runbook_checks (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  program_id uuid not null references exam_programs(id) on delete cascade,
  occurrence_date date not null,
  item_id uuid not null references exam_runbook_items(id) on delete cascade,
  checked boolean not null default false,
  memo text not null default '',
  checked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (owner_sub, stage, item_id, occurrence_date)
);

create index if not exists exam_runbook_checks_lookup_idx
  on exam_runbook_checks (owner_sub, stage, program_id, occurrence_date);
