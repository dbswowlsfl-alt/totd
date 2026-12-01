create table if not exists checklist_template_meta (
  owner_sub text not null,
  stage text not null,
  seeded boolean not null default true,
  primary key (owner_sub, stage)
);
