create table if not exists auth_rate_limits (
  key text primary key,
  hits integer not null default 0,
  reset_at timestamptz not null
);
