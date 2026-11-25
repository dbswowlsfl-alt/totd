create table if not exists learnings (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  day date not null,
  body text not null,
  tip text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists learnings_owner_stage_day_idx
  on learnings (owner_sub, stage, day);

create index if not exists learnings_owner_stage_created_idx
  on learnings (owner_sub, stage, created_at desc);
