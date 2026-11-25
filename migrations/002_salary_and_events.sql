create table if not exists salary_settings (
  owner_sub text not null,
  stage text not null default 'production',
  annual_salary numeric not null default 0,
  work_hours_per_day numeric not null default 8,
  work_days_per_month numeric not null default 20,
  tax_rate numeric not null default 10,
  payday integer not null default 25,
  updated_at timestamptz not null default now(),
  primary key (owner_sub, stage)
);

create table if not exists calendar_events (
  id uuid primary key,
  owner_sub text not null,
  stage text not null default 'production',
  day date not null,
  kind text not null,
  title text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists calendar_events_owner_stage_day_idx
  on calendar_events (owner_sub, stage, day);
