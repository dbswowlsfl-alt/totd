create table if not exists auto_task_label_prefs (
  owner_sub text not null,
  stage text not null default 'production',
  optalk_label_id uuid,
  channel_label_id uuid,
  feedback_label_id uuid,
  updated_at timestamptz not null default now(),
  primary key (owner_sub, stage)
);