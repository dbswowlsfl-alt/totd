-- 복수 계정 허용 + 관리자 승인제
drop index if exists accounts_singleton_idx;

alter table accounts
  add column if not exists approved boolean not null default false;

-- 이미 있던 계정은 바로 사용 가능
update accounts set approved = true;

-- yondew를 관리자로 (있으면 시)
update accounts
set is_admin = true, approved = true
where lower(username) = 'yondew';

-- 관리자가 아직 없으면 가장 계정을 관리자로
update accounts
set is_admin = true, approved = true
where not exists (select 1 from accounts where is_admin = true)
  and id = (
    select id from accounts order by created_at asc nulls last, username asc limit 1
  );
