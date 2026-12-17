create table if not exists exam_stage_pools (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  program_id uuid not null references exam_programs(id) on delete cascade,
  pool_code text not null check (pool_code in ('A', 'B')),
  unique (program_id, pool_code)
);

create table if not exists exam_stage_chips (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  pool_id uuid not null references exam_stage_pools(id) on delete cascade,
  name text not null,
  sort_order int not null default 0
);

create index if not exists exam_stage_chips_pool_idx
  on exam_stage_chips (pool_id, sort_order);

create table if not exists exam_template_steps (
  template_id uuid not null references exam_task_templates(id) on delete cascade,
  chip_id uuid not null references exam_stage_chips(id) on delete cascade,
  sort_order int not null,
  primary key (template_id, sort_order)
);

alter table tasks
  add column if not exists exam_step_index int not null default 0;

update exam_task_templates
set days_before_exam = least(13, greatest(0, coalesce(days_before_exam, 0)))
where days_before_exam is not null;

alter table exam_task_templates
  drop column if exists weekday;

alter table exam_task_templates
  drop column if exists workflow_stage_id;