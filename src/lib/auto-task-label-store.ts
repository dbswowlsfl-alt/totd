import {
  AUTO_TASK_CHANNEL_TITLE,
  AUTO_TASK_FEEDBACK_TITLE,
  AUTO_TASK_OPTALK_TITLE,
} from "@/lib/checklist";
import { sql } from "@/lib/db";

export type AutoTaskLabelRule = {
  id: string;
  taskTitle: string;
  labelId: string | null;
  sortOrder: number;
};

function normalizeLabelId(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  return trimmed && /^[0-9a-f-]{36}$/i.test(trimmed) ? trimmed : null;
}

const DEFAULT_TITLES = [
  AUTO_TASK_OPTALK_TITLE,
  AUTO_TASK_CHANNEL_TITLE,
  AUTO_TASK_FEEDBACK_TITLE,
];

async function validLabelIds(
  ownerSub: string,
  stage: string,
): Promise<Set<string>> {
  const rows = await sql<{ id: string }>(
    `select id::text from task_labels where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  return new Set(rows.map((r) => r.id));
}

async function migrateFromLegacyPrefs(
  ownerSub: string,
  stage: string,
): Promise<void> {
  const rows = await sql<{
    optalk_label_id: string | null;
    channel_label_id: string | null;
    feedback_label_id: string | null;
  }>(
    `select optalk_label_id::text, channel_label_id::text, feedback_label_id::text
     from auto_task_label_prefs
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  const legacy = rows[0];
  const pairs: [string, string | null][] = [
    [AUTO_TASK_OPTALK_TITLE, legacy?.optalk_label_id ?? null],
    [AUTO_TASK_CHANNEL_TITLE, legacy?.channel_label_id ?? null],
    [AUTO_TASK_FEEDBACK_TITLE, legacy?.feedback_label_id ?? null],
  ];
  let order = 0;
  for (const [title, labelId] of pairs) {
    await sql(
      `insert into auto_task_label_rules
         (id, owner_sub, stage, task_title, label_id, sort_order)
       values ($1::uuid, $2, $3, $4, $5::uuid, $6)
       on conflict (owner_sub, stage, task_title) do nothing`,
      [crypto.randomUUID(), ownerSub, stage, title, labelId, order++],
    );
  }
}

async function ensureDefaultRules(ownerSub: string, stage: string): Promise<void> {
  const count = await sql<{ n: string }>(
    `select count(*)::text as n from auto_task_label_rules
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  if (Number(count[0]?.n ?? 0) > 0) return;
  await migrateFromLegacyPrefs(ownerSub, stage).catch(() => undefined);
  const after = await sql<{ n: string }>(
    `select count(*)::text as n from auto_task_label_rules
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  if (Number(after[0]?.n ?? 0) > 0) return;
  let order = 0;
  for (const title of DEFAULT_TITLES) {
    await sql(
      `insert into auto_task_label_rules
         (id, owner_sub, stage, task_title, label_id, sort_order)
       values ($1::uuid, $2, $3, $4, null, $5)
       on conflict do nothing`,
      [crypto.randomUUID(), ownerSub, stage, title, order++],
    );
  }
}

export async function listAutoTaskLabelRules(
  ownerSub: string,
  stage: string,
): Promise<AutoTaskLabelRule[]> {
  await ensureDefaultRules(ownerSub, stage);
  const rows = await sql<{
    id: string;
    task_title: string;
    label_id: string | null;
    sort_order: number;
  }>(
    `select id::text, task_title, label_id::text, sort_order
     from auto_task_label_rules
     where owner_sub = $1 and stage = $2
     order by sort_order asc, task_title asc`,
    [ownerSub, stage],
  );
  return rows.map((r) => ({
    id: r.id,
    taskTitle: r.task_title,
    labelId: r.label_id,
    sortOrder: Number(r.sort_order) || 0,
  }));
}

export async function replaceAutoTaskLabelRules(
  ownerSub: string,
  stage: string,
  rules: { id?: string; taskTitle: string; labelId?: string | null }[],
): Promise<AutoTaskLabelRule[]> {
  const allowed = await validLabelIds(ownerSub, stage);
  const cleaned = rules
    .map((r, i) => {
      const title = r.taskTitle.trim().slice(0, 120);
      if (!title) return null;
      const labelId = normalizeLabelId(r.labelId);
      return {
        id:
          r.id && /^[0-9a-f-]{36}$/i.test(r.id) ? r.id : crypto.randomUUID(),
        taskTitle: title,
        labelId: labelId && allowed.has(labelId) ? labelId : null,
        sortOrder: i,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r != null)
    .slice(0, 40);

  const existing = await sql<{ id: string }>(
    `select id::text from auto_task_label_rules
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  const keep = new Set(cleaned.map((r) => r.id));
  for (const row of existing) {
    if (!keep.has(row.id)) {
      await sql(
        `delete from auto_task_label_rules
         where owner_sub = $1 and stage = $2 and id = $3::uuid`,
        [ownerSub, stage, row.id],
      );
    }
  }
  for (const row of cleaned) {
    await sql(
      `insert into auto_task_label_rules
         (id, owner_sub, stage, task_title, label_id, sort_order)
       values ($1::uuid, $2, $3, $4, $5::uuid, $6)
       on conflict (owner_sub, stage, task_title) do update set
         label_id = excluded.label_id,
         sort_order = excluded.sort_order`,
      [row.id, ownerSub, stage, row.taskTitle, row.labelId, row.sortOrder],
    );
  }

  await applyRulesToExistingTasks(ownerSub, stage, cleaned);
  return listAutoTaskLabelRules(ownerSub, stage);
}

async function applyRulesToExistingTasks(
  ownerSub: string,
  stage: string,
  rules: { taskTitle: string; labelId: string | null }[],
): Promise<void> {
  for (const rule of rules) {
    await sql(
      `update tasks set label_id = $4::uuid
       where owner_sub = $1 and stage = $2 and title = $3`,
      [ownerSub, stage, rule.taskTitle, rule.labelId],
    );
  }
}

export async function getAutoTaskLabelMap(
  ownerSub: string,
  stage: string,
): Promise<Map<string, string | null>> {
  const rules = await listAutoTaskLabelRules(ownerSub, stage);
  return new Map(rules.map((r) => [r.taskTitle, r.labelId]));
}

export function labelIdForTaskTitle(
  map: Map<string, string | null>,
  title: string,
): string | null {
  return map.get(title) ?? null;
}

/** @deprecated — API 호환 */
export type AutoTaskLabelPrefs = Record<string, string | null>;

export async function getAutoTaskLabelPrefs(
  ownerSub: string,
  stage: string,
): Promise<AutoTaskLabelPrefs> {
  const rules = await listAutoTaskLabelRules(ownerSub, stage);
  const out: AutoTaskLabelPrefs = {};
  for (const r of rules) out[r.taskTitle] = r.labelId;
  return out;
}