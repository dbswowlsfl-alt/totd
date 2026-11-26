create table if not exists ledger_entries (
  id text primary key,
  owner_sub text not null,
  stage text not null,
  entry_date date not null,
  kind text not null default 'expense',
  category text not null default 'lunch',
  payment text not null default 'card',
  amount integer not null,
  title text not null,
  place text not null default '',
  rating smallint,
  review text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_ledger_entries_owner_date
  on ledger_entries (owner_sub, stage, entry_date desc, created_at desc);

create table if not exists ledger_budgets (
  owner_sub text not null,
  stage text not null,
  month_key text not null,
  monthly_limit integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (owner_sub, stage, month_key)
);
