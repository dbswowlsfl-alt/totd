alter table checklist_templates
  add column if not exists task_title text not null default '',
  add column if not exists ask_time boolean not null default false;

update checklist_templates
set task_title = '오픈카톡 문안 발송'
where label = '옵카' and task_title = '';

update checklist_templates
set task_title = '채널관리 피드백'
where label = '피드백' and task_title = '';

update checklist_templates
set task_title = '채널관리', ask_time = true
where label = '채널관리' and task_title = '';

create table if not exists recurring_tasks (
  id uuid primary key,
  owner_sub text not null,
  stage text not null,
  title text not null,
  cadence text not null default 'daily',
  weekdays smallint[] not null default '{}',
  start_time text not null default '',
  end_time text not null default '',
  enabled boolean not null default true,
  created_day date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_recurring_tasks_owner
  on recurring_tasks (owner_sub, stage, created_at);

create table if not exists recurring_task_materialized (
  rule_id uuid not null references recurring_tasks(id) on delete cascade,
  owner_sub text not null,
  stage text not null,
  day date not null,
  primary key (rule_id, day)
);
