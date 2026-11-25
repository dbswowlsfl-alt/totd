create table if not exists accounts (
  id uuid primary key,
  username text not null,
  password_hash text not null,
  salt text not null,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  unique (username)
);

create index if not exists accounts_username_lower_idx
  on accounts (lower(username));
