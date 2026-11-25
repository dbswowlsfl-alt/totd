-- 로그인 잠금 · 관리자 · 알림 · 계정 1개만 허용
alter table accounts
  add column if not exists failed_attempts integer not null default 0;

alter table accounts
  add column if not exists locked_until timestamptz;

alter table accounts
  add column if not exists is_admin boolean not null default false;

-- 앱 계정은 최대 1개 (동시 가입 TOCTOU 방지)
create unique index if not exists accounts_singleton_idx on accounts ((true));

-- 기존 첫 계정을 관리자로
update accounts
set is_admin = true
where id = (
  select id from accounts order by created_at asc nulls last, username asc limit 1
);

create table if not exists admin_alerts (
  id uuid primary key,
  kind text not null,
  message text not null,
  meta jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists admin_alerts_created_idx
  on admin_alerts (created_at desc);
