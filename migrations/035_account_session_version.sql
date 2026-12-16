alter table accounts
  add column if not exists session_version bigint not null default 0;