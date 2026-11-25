-- 마감일은 선택 사항. 017에서 day로 채운 기본값은 비움
update tasks
set due_date = null
where due_date is not null
  and due_date = day;
