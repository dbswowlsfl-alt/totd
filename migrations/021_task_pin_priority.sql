alter table tasks
  add column if not exists pinned boolean not null default false;

alter table tasks
  add column if not exists priority text not null default 'normal';
