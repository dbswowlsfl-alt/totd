create table if not exists day_logs (
  owner_sub text not null,
  stage text not null default 'production',
  day date not null,
  clock_in_at timestamptz,
  clock_in_message text,
  clock_out_at timestamptz,
  clock_out_message text,
  clock_out_summary text,
  learned text not null default '',
  primary key (owner_sub, stage, day)
);

create table if not exists tasks (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  day date not null,
  title text not null,
  time text not null default '',
  status text not null default 'todo',
  created_at timestamptz not null default now()
);

create index if not exists tasks_owner_stage_day_idx on tasks (owner_sub, stage, day);
