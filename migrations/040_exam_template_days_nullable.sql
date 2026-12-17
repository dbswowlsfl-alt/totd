-- 달력 미배정 업무는 days_before_exam 이 null
alter table exam_task_templates
  alter column days_before_exam drop not null;