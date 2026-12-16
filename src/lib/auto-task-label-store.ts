import {
  AUTO_TASK_CHANNEL_TITLE,
  AUTO_TASK_FEEDBACK_TITLE,
  AUTO_TASK_OPTALK_TITLE,
} from "@/lib/checklist";
import { sql } from "@/lib/db";

export type AutoTaskLabelKey = "optalk" | "channel" | "feedback";

export type AutoTaskLabelPrefs = Record<AutoTaskLabelKey, string | null>;

const EMPTY_PREFS: AutoTaskLabelPrefs = {
  optalk: null,
  channel: null,
  feedback: null,
};

function normalizeLabelId(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  return trimmed && /^[0-9a-f-]{36}$/i.test(trimmed) ? trimmed : null;
}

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

export async function getAutoTaskLabelPrefs(
  ownerSub: string,
  stage: string,
): Promise<AutoTaskLabelPrefs> {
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
  const row = rows[0];
  if (!row) return { ...EMPTY_PREFS };
  return {
    optalk: row.optalk_label_id ? String(row.optalk_label_id) : null,
    channel: row.channel_label_id ? String(row.channel_label_id) : null,
    feedback: row.feedback_label_id ? String(row.feedback_label_id) : null,
  };
}

export async function saveAutoTaskLabelPrefs(
  ownerSub: string,
  stage: string,
  input: Partial<AutoTaskLabelPrefs>,
): Promise<AutoTaskLabelPrefs> {
  const current = await getAutoTaskLabelPrefs(ownerSub, stage);
  const allowed = await validLabelIds(ownerSub, stage);
  const next: AutoTaskLabelPrefs = {
    optalk:
      input.optalk !== undefined
        ? input.optalk && allowed.has(input.optalk)
          ? input.optalk
          : null
        : current.optalk,
    channel:
      input.channel !== undefined
        ? input.channel && allowed.has(input.channel)
          ? input.channel
          : null
        : current.channel,
    feedback:
      input.feedback !== undefined
        ? input.feedback && allowed.has(input.feedback)
          ? input.feedback
          : null
        : current.feedback,
  };

  await sql(
    `insert into auto_task_label_prefs
       (owner_sub, stage, optalk_label_id, channel_label_id, feedback_label_id, updated_at)
     values ($1, $2, $3::uuid, $4::uuid, $5::uuid, now())
     on conflict (owner_sub, stage) do update set
       optalk_label_id = excluded.optalk_label_id,
       channel_label_id = excluded.channel_label_id,
       feedback_label_id = excluded.feedback_label_id,
       updated_at = now()`,
    [
      ownerSub,
      stage,
      next.optalk,
      next.channel,
      next.feedback,
    ],
  );

  await applyAutoLabelsToExistingTasks(ownerSub, stage, next);
  return next;
}

async function applyAutoLabelsToExistingTasks(
  ownerSub: string,
  stage: string,
  prefs: AutoTaskLabelPrefs,
): Promise<void> {
  const pairs: [string, string | null][] = [
    [AUTO_TASK_OPTALK_TITLE, prefs.optalk],
    [AUTO_TASK_CHANNEL_TITLE, prefs.channel],
    [AUTO_TASK_FEEDBACK_TITLE, prefs.feedback],
  ];
  for (const [title, labelId] of pairs) {
    await sql(
      `update tasks
       set label_id = $4::uuid
       where owner_sub = $1 and stage = $2 and title = $3`,
      [ownerSub, stage, title, labelId],
    );
  }
}

export function labelIdForTaskTitle(
  prefs: AutoTaskLabelPrefs,
  title: string,
): string | null {
  if (title === AUTO_TASK_OPTALK_TITLE) return prefs.optalk;
  if (title === AUTO_TASK_CHANNEL_TITLE) return prefs.channel;
  if (title === AUTO_TASK_FEEDBACK_TITLE) return prefs.feedback;
  return null;
}

export function normalizeAutoTaskLabelPrefs(
  raw: unknown,
): Partial<AutoTaskLabelPrefs> {
  if (!raw || typeof raw !== "object") return {};
  const o = raw as Record<string, unknown>;
  return {
    optalk:
      o.optalk === null
        ? null
        : normalizeLabelId(typeof o.optalk === "string" ? o.optalk : undefined),
    channel:
      o.channel === null
        ? null
        : normalizeLabelId(
            typeof o.channel === "string" ? o.channel : undefined,
          ),
    feedback:
      o.feedback === null
        ? null
        : normalizeLabelId(
            typeof o.feedback === "string" ? o.feedback : undefined,
          ),
  };
}