create table if not exists task_memo_events (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  task_id uuid not null references tasks(id) on delete cascade,
  body text not null,
  sort_order bigint not null default 0,
  recorded_at timestamptz not null default now()
);

create index if not exists task_memo_events_task_idx
  on task_memo_events (task_id, sort_order, recorded_at);