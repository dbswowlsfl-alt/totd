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

export type TaskLabelColorTheme = {
  id: string;
  name: string;
  colors: { name: string; color: string }[];
  createdAt: number;
};

type ThemeColorRow = { name: string; color: string };

function normalizeThemeColors(raw: unknown): ThemeColorRow[] {
  if (!Array.isArray(raw)) return [];
  const out: ThemeColorRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const name = String((item as { name?: string }).name ?? "").trim();
    const color = String((item as { color?: string }).color ?? "");
    if (!name || !COLOR_RE.test(color)) continue;
    out.push({ name, color });
  }
  return out.slice(0, 24);
}

export async function listTaskLabelColorThemes(
  ownerSub: string,
  stage: string,
): Promise<TaskLabelColorTheme[]> {
  const rows = await sql<{
    id: string;
    name: string;
    colors: unknown;
    created_at: Date | string;
  }>(
    `select id::text, name, colors, created_at
     from task_label_color_themes
     where owner_sub = $1 and stage = $2
     order by created_at desc`,
    [ownerSub, stage],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    colors: normalizeThemeColors(row.colors),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.getTime()
        : new Date(row.created_at).getTime(),
  }));
}

export async function saveTaskLabelColorTheme(
  ownerSub: string,
  stage: string,
  themeName: string,
  colors: ThemeColorRow[],
): Promise<TaskLabelColorTheme[]> {
  const name = themeName.trim().slice(0, 40);
  if (!name) throw new Error("theme_name_required");
  const cleaned = colors
    .filter((c) => c.name.trim() && COLOR_RE.test(c.color))
    .map((c) => ({ name: c.name.trim().slice(0, 24), color: c.color }))
    .slice(0, 24);
  if (cleaned.length === 0) throw new Error("theme_colors_required");

  await sql(
    `insert into task_label_color_themes (owner_sub, stage, name, colors)
     values ($1, $2, $3, $4::jsonb)
     on conflict (owner_sub, stage, name)
     do update set colors = excluded.colors, created_at = now()`,
    [ownerSub, stage, name, JSON.stringify(cleaned)],
  );
  return listTaskLabelColorThemes(ownerSub, stage);
}

export async function deleteTaskLabelColorTheme(
  ownerSub: string,
  stage: string,
  themeId: string,
): Promise<TaskLabelColorTheme[]> {
  if (!/^[0-9a-f-]{36}$/i.test(themeId)) return listTaskLabelColorThemes(ownerSub, stage);
  await sql(
    `delete from task_label_color_themes
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, themeId],
  );
  return listTaskLabelColorThemes(ownerSub, stage);
}

/** 테마 색을 이름으로 맞춰 현재 카테고리에 적용 */
export async function applyTaskLabelColorTheme(
  ownerSub: string,
  stage: string,
  themeId: string,
): Promise<TaskLabel[]> {
  const rows = await sql<{ colors: unknown }>(
    `select colors from task_label_color_themes
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, themeId],
  );
  const themeColors = normalizeThemeColors(rows[0]?.colors);
  if (themeColors.length === 0) return listTaskLabels(ownerSub, stage);

  const byName = new Map(
    themeColors.map((c) => [c.name.toLowerCase(), c.color]),
  );
  const current = await listTaskLabels(ownerSub, stage);
  const next = current.map((label) => {
    const hit = byName.get(label.name.toLowerCase());
    return hit ? { ...label, color: hit } : label;
  });
  return replaceTaskLabels(
    ownerSub,
    stage,
    next.map((l) => ({ id: l.id, name: l.name, color: l.color })),
  );
}
