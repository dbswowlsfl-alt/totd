create table if not exists app_pin (
  owner_sub text not null,
  stage text not null default 'production',
  pin_hash text not null,
  salt text not null,
  updated_at timestamptz not null default now(),
  primary key (owner_sub, stage)
);
