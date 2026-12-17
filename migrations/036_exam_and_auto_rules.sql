-- 자동 할 일 제목 → 카테고리 (사용자 추가 가능)
create table if not exists auto_task_label_rules (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  task_title text not null,
  label_id uuid,
  sort_order int not null default 0,
  unique (owner_sub, stage, task_title)
);

create index if not exists auto_task_label_rules_owner_idx
  on auto_task_label_rules (owner_sub, stage, sort_order);

-- 정기 할 일: 매월 N일
alter table recurring_tasks
  add column if not exists month_days smallint[] not null default '{}';

-- 시험 프로그램 (예: 2주 간격 시험)
create table if not exists exam_programs (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  name text not null,
  interval_weeks int not null default 2,
  anchor_date date not null,
  created_at timestamptz not null default now()
);

create table if not exists exam_workflow_stages (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  program_id uuid not null references exam_programs(id) on delete cascade,
  name text not null,
  sort_order int not null default 0
);

create table if not exists exam_task_templates (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  program_id uuid not null references exam_programs(id) on delete cascade,
  title text not null,
  days_before_exam int not null default 0,
  workflow_stage_id uuid references exam_workflow_stages(id) on delete set null,
  label_id uuid
);

alter table tasks
  add column if not exists exam_program_id uuid,
  add column if not exists exam_occurrence_date date,
  add column if not exists exam_template_id uuid,
  add column if not exists workflow_stage_id uuid;

create index if not exists tasks_exam_occurrence_idx
  on tasks (owner_sub, stage, exam_program_id, exam_occurrence_date)
  where exam_program_id is not null;