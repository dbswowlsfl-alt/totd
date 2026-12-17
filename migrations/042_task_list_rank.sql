alter table tasks
  add column if not exists list_rank int check (list_rank is null or (list_rank >= 1 and list_rank <= 99));