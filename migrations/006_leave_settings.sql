create table if not exists leave_settings (
  owner_sub text not null,
  stage text not null default 'production',
  annual_balance numeric not null default 0,
  sub_full numeric not null default 0,
  sub_half numeric not null default 0,
  sub_quarter numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (owner_sub, stage)
);
