create table if not exists exam_task_status_events (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  task_id uuid not null references tasks(id) on delete cascade,
  chip_id uuid not null references exam_stage_chips(id) on delete cascade,
  source text not null check (source in ('pipeline', 'status')),
  sort_order bigint not null default 0,
  recorded_at timestamptz not null default now()
);

create index if not exists exam_task_status_events_task_idx
  on exam_task_status_events (task_id, sort_order, recorded_at);