-- 사용자별 자유 메모패드 (스티키 노트)
create table if not exists sticky_notes (
  owner_sub text not null,
  stage text not null,
  content text not null default '',
  updated_at timestamptz not null default now(),
  primary key (owner_sub, stage)
);
