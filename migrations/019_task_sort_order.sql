-- 할 일 드래그 정렬용
alter table tasks
  add column if not exists sort_order integer not null default 0;

update tasks t
set sort_order = sub.rn
from (
  select id,
         row_number() over (
           partition by owner_sub, stage, day
           order by created_at asc
         )::int as rn
  from tasks
) sub
where t.id = sub.id
  and t.sort_order = 0;
