-- Custom task labels (categories) with colors, optional on tasks
create table if not exists task_labels (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  name text not null,
  color text not null default '#3182F6',
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (owner_sub, stage, name)
);

create index if not exists task_labels_owner_stage_idx
  on task_labels (owner_sub, stage, sort_order);

alter table tasks
  add column if not exists label_id uuid;

create index if not exists tasks_owner_stage_label_id_idx
  on tasks (owner_sub, stage, label_id)
  where label_id is not null;
