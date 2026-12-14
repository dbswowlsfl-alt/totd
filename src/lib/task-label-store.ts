import { sql } from "@/lib/db";

export type TaskLabel = {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
};

const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DEFAULT_LABELS: { name: string; color: string }[] = [
  { name: "회의", color: "#3182F6" },
  { name: "콘텐츠", color: "#0B9B6B" },
  { name: "운영", color: "#D97706" },
  { name: "개인", color: "#8B95A1" },
];

function mapRow(row: {
  id: string;
  name: string;
  color: string;
  sort_order: number | string;
}): TaskLabel {
  return {
    id: row.id,
    name: row.name,
    color: COLOR_RE.test(row.color) ? row.color : "#3182F6",
    sortOrder: Number(row.sort_order ?? 0),
  };
}

async function seedDefaults(ownerSub: string, stage: string): Promise<void> {
  for (let i = 0; i < DEFAULT_LABELS.length; i++) {
    const item = DEFAULT_LABELS[i]!;
    await sql(
      `insert into task_labels (id, owner_sub, stage, name, color, sort_order)
       values ($1::uuid, $2, $3, $4, $5, $6)
       on conflict (owner_sub, stage, name) do nothing`,
      [crypto.randomUUID(), ownerSub, stage, item.name, item.color, i],
    );
  }
}

export async function listTaskLabels(
  ownerSub: string,
  stage: string,
): Promise<TaskLabel[]> {
  let rows = await sql<{
    id: string;
    name: string;
    color: string;
    sort_order: number | string;
  }>(
    `select id::text, name, color, sort_order
     from task_labels
     where owner_sub = $1 and stage = $2
     order by sort_order asc, created_at asc`,
    [ownerSub, stage],
  );
  if (rows.length === 0) {
    await seedDefaults(ownerSub, stage);
    rows = await sql(
      `select id::text, name, color, sort_order
       from task_labels
       where owner_sub = $1 and stage = $2
       order by sort_order asc, created_at asc`,
      [ownerSub, stage],
    );
  }
  return rows.map(mapRow);
}

export async function replaceTaskLabels(
  ownerSub: string,
  stage: string,
  labels: { id?: string; name: string; color: string }[],
): Promise<TaskLabel[]> {
  const cleaned = labels
    .map((l, i) => ({
      id: l.id && /^[0-9a-f-]{36}$/i.test(l.id) ? l.id : crypto.randomUUID(),
      name: l.name.trim().slice(0, 24),
      color: COLOR_RE.test(l.color) ? l.color : "#3182F6",
      sortOrder: i,
    }))
    .filter((l) => l.name.length > 0)
    .slice(0, 20);

  const existing = await sql<{ id: string }>(
    `select id::text from task_labels where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  const keep = new Set(cleaned.map((l) => l.id));
  for (const row of existing) {
    if (!keep.has(row.id)) {
      await sql(
        `update tasks set label_id = null
         where owner_sub = $1 and stage = $2 and label_id = $3::uuid`,
        [ownerSub, stage, row.id],
      );
      await sql(
        `delete from task_labels
         where owner_sub = $1 and stage = $2 and id = $3::uuid`,
        [ownerSub, stage, row.id],
      );
    }
  }

  for (const label of cleaned) {
    await sql(
      `insert into task_labels (id, owner_sub, stage, name, color, sort_order)
       values ($1::uuid, $2, $3, $4, $5, $6)
       on conflict (id) do update set
         name = excluded.name,
         color = excluded.color,
         sort_order = excluded.sort_order
       where task_labels.owner_sub = excluded.owner_sub
         and task_labels.stage = excluded.stage`,
      [label.id, ownerSub, stage, label.name, label.color, label.sortOrder],
    );
  }

  return listTaskLabels(ownerSub, stage);
}
