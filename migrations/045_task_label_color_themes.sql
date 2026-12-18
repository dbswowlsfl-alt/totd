create table if not exists task_label_color_themes (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null,
  stage text not null default 'production',
  name text not null,
  colors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint task_label_color_themes_name_len check (char_length(name) between 1 and 40)
);

create unique index if not exists task_label_color_themes_owner_name_idx
  on task_label_color_themes (owner_sub, stage, name);