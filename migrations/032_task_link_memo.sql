-- 할 일별 링크/메모 (평문만 저장 — 자동 링크·크롤링 없음)
alter table tasks
  add column if not exists link_memo text not null default '';
