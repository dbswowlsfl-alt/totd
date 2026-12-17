import { sql } from "@/lib/db";
import type { Task } from "@/lib/types";

export type ExamProgram = {
  id: string;
  name: string;
  intervalWeeks: number;
  anchorDate: string;
};

export type ExamWorkflowStage = {
  id: string;
  programId: string;
  name: string;
  sortOrder: number;
};

export type ExamTaskTemplate = {
  id: string;
  programId: string;
  title: string;
  daysBeforeExam: number;
  weekday: number | null;
  workflowStageId: string | null;
  labelId: string | null;
};

export type ExamBundle = {
  programs: ExamProgram[];
  stages: ExamWorkflowStage[];
  templates: ExamTaskTemplate[];
};

function toDateKey(v: string | Date): string {
  if (v instanceof Date) {
    return v.toISOString().slice(0, 10);
  }
  return String(v).slice(0, 10);
}

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  return dt.toISOString().slice(0, 10);
}

export function listExamOccurrences(
  program: Pick<ExamProgram, "anchorDate" | "intervalWeeks">,
  from: string,
  to: string,
  limit = 24,
): string[] {
  const step = Math.max(1, program.intervalWeeks) * 7;
  let cursor = program.anchorDate;
  const out: string[] = [];
  while (cursor < from && out.length < 200) {
    cursor = addDays(cursor, step);
  }
  while (cursor <= to && out.length < limit) {
  if (cursor >= from) out.push(cursor);
    cursor = addDays(cursor, step);
  }
  return out;
}

export async function loadExamBundle(
  ownerSub: string,
  stage: string,
): Promise<ExamBundle> {
  const programs = await sql<{
    id: string;
    name: string;
    interval_weeks: number;
    anchor_date: string | Date;
  }>(
    `select id::text, name, interval_weeks, anchor_date
     from exam_programs
     where owner_sub = $1 and stage = $2
     order by created_at asc`,
    [ownerSub, stage],
  );

  if (programs.length === 0) {
    return { programs: [], stages: [], templates: [] };
  }

  const ids = programs.map((p) => p.id);
  const stages = await sql<{
    id: string;
    program_id: string;
    name: string;
    sort_order: number;
  }>(
    `select id::text, program_id::text, name, sort_order
     from exam_workflow_stages
     where owner_sub = $1 and stage = $2 and program_id = any($3::uuid[])
     order by sort_order asc, name asc`,
    [ownerSub, stage, ids],
  );

  const templates = await sql<{
    id: string;
    program_id: string;
    title: string;
    days_before_exam: number;
    weekday: number | null;
    workflow_stage_id: string | null;
    label_id: string | null;
  }>(
    `select id::text, program_id::text, title, days_before_exam, weekday,
            workflow_stage_id::text, label_id::text
     from exam_task_templates
     where owner_sub = $1 and stage = $2 and program_id = any($3::uuid[])
     order by coalesce(weekday, 0), days_before_exam desc, title asc`,
    [ownerSub, stage, ids],
  );

  return {
    programs: programs.map((p) => ({
      id: p.id,
      name: p.name,
      intervalWeeks: Number(p.interval_weeks) || 2,
      anchorDate: toDateKey(p.anchor_date),
    })),
    stages: stages.map((s) => ({
      id: s.id,
      programId: s.program_id,
      name: s.name,
      sortOrder: Number(s.sort_order) || 0,
    })),
    templates: templates.map((t) => ({
      id: t.id,
      programId: t.program_id,
      title: t.title,
      daysBeforeExam: Number(t.days_before_exam) || 0,
      weekday:
        t.weekday != null && t.weekday >= 1 && t.weekday <= 7
          ? Number(t.weekday)
          : null,
      workflowStageId: t.workflow_stage_id,
      labelId: t.label_id,
    })),
  };
}

export async function saveExamProgram(input: {
  ownerSub: string;
  stage: string;
  programId?: string;
  name: string;
  intervalWeeks: number;
  anchorDate: string;
  stages: { id?: string; name: string }[];
  templates: {
    id?: string;
    title: string;
    daysBeforeExam: number;
    weekday?: number | null;
    workflowStageId?: string | null;
    labelId?: string | null;
  }[];
}): Promise<ExamBundle> {
  const name = input.name.trim().slice(0, 80);
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(input.anchorDate)) {
    throw new Error("invalid_program");
  }
  const intervalWeeks = Math.min(12, Math.max(1, Math.floor(input.intervalWeeks)));

  const programId = input.programId ?? crypto.randomUUID();
  await sql(
    `insert into exam_programs (id, owner_sub, stage, name, interval_weeks, anchor_date)
     values ($1::uuid, $2, $3, $4, $5, $6::date)
     on conflict (id) do update set
       name = excluded.name,
       interval_weeks = excluded.interval_weeks,
       anchor_date = excluded.anchor_date
     where exam_programs.owner_sub = excluded.owner_sub
       and exam_programs.stage = excluded.stage`,
    [programId, input.ownerSub, input.stage, name, intervalWeeks, input.anchorDate],
  );

  const existingStages = await sql<{ id: string }>(
    `select id::text from exam_workflow_stages
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid`,
    [input.ownerSub, input.stage, programId],
  );
  const keepStageIds = new Set<string>();

  const stageRows = input.stages
    .map((s, i) => ({
      id: s.id && /^[0-9a-f-]{36}$/i.test(s.id) ? s.id : crypto.randomUUID(),
      name: s.name.trim().slice(0, 40),
      sortOrder: i,
    }))
    .filter((s) => s.name.length > 0)
    .slice(0, 20);

  for (const row of stageRows) {
    keepStageIds.add(row.id);
    await sql(
      `insert into exam_workflow_stages
         (id, owner_sub, stage, program_id, name, sort_order)
       values ($1::uuid, $2, $3, $4::uuid, $5, $6)
       on conflict (id) do update set
         name = excluded.name,
         sort_order = excluded.sort_order
       where exam_workflow_stages.owner_sub = excluded.owner_sub`,
      [row.id, input.ownerSub, input.stage, programId, row.name, row.sortOrder],
    );
  }
  for (const old of existingStages) {
    if (!keepStageIds.has(old.id)) {
      await sql(
        `delete from exam_workflow_stages
         where owner_sub = $1 and stage = $2 and id = $3::uuid`,
        [input.ownerSub, input.stage, old.id],
      );
    }
  }

  const existingTpl = await sql<{ id: string }>(
    `select id::text from exam_task_templates
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid`,
    [input.ownerSub, input.stage, programId],
  );
  const keepTpl = new Set<string>();
  const stageIdSet = new Set(stageRows.map((s) => s.id));

  const tplRows = input.templates
    .map((t) => ({
      id: t.id && /^[0-9a-f-]{36}$/i.test(t.id) ? t.id : crypto.randomUUID(),
      title: t.title.trim().slice(0, 120),
      daysBeforeExam: Math.min(60, Math.max(0, Math.floor(t.daysBeforeExam))),
      weekday:
        t.weekday != null &&
        Number.isInteger(t.weekday) &&
        t.weekday >= 1 &&
        t.weekday <= 7
          ? t.weekday
          : null,
      workflowStageId:
        t.workflowStageId && stageIdSet.has(t.workflowStageId)
          ? t.workflowStageId
          : null,
      labelId:
        t.labelId && /^[0-9a-f-]{36}$/i.test(t.labelId) ? t.labelId : null,
    }))
    .filter((t) => t.title.length > 0)
    .slice(0, 80);

  for (const row of tplRows) {
    keepTpl.add(row.id);
    await sql(
      `insert into exam_task_templates
         (id, owner_sub, stage, program_id, title, days_before_exam, weekday, workflow_stage_id, label_id)
       values ($1::uuid, $2, $3, $4::uuid, $5, $6, $7, $8::uuid, $9::uuid)
       on conflict (id) do update set
         title = excluded.title,
         days_before_exam = excluded.days_before_exam,
         weekday = excluded.weekday,
         workflow_stage_id = excluded.workflow_stage_id,
         label_id = excluded.label_id
       where exam_task_templates.owner_sub = excluded.owner_sub`,
      [
        row.id,
        input.ownerSub,
        input.stage,
        programId,
        row.title,
        row.daysBeforeExam,
        row.weekday,
        row.workflowStageId,
        row.labelId,
      ],
    );
  }
  for (const old of existingTpl) {
    if (!keepTpl.has(old.id)) {
      await sql(
        `delete from exam_task_templates
         where owner_sub = $1 and stage = $2 and id = $3::uuid`,
        [input.ownerSub, input.stage, old.id],
      );
    }
  }

  return loadExamBundle(input.ownerSub, input.stage);
}

export async function deleteExamProgram(
  ownerSub: string,
  stage: string,
  programId: string,
): Promise<void> {
  await sql(
    `update tasks
     set exam_program_id = null,
         exam_occurrence_date = null,
         exam_template_id = null,
         workflow_stage_id = null
     where owner_sub = $1 and stage = $2 and exam_program_id = $3::uuid`,
    [ownerSub, stage, programId],
  );
  await sql(
    `delete from exam_programs
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, programId],
  );
}

export async function syncExamOccurrenceTasks(
  ownerSub: string,
  stage: string,
  programId: string,
  occurrenceDate: string,
): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurrenceDate)) return;

  const templates = await sql<{
    id: string;
    title: string;
    days_before_exam: number;
    workflow_stage_id: string | null;
    label_id: string | null;
  }>(
    `select id::text, title, days_before_exam,
            workflow_stage_id::text, label_id::text
     from exam_task_templates
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid`,
    [ownerSub, stage, programId],
  );

  for (const tpl of templates) {
    const taskDay = addDays(occurrenceDate, -Number(tpl.days_before_exam || 0));
    const exists = await sql<{ n: string }>(
      `select count(*)::text as n from tasks
       where owner_sub = $1 and stage = $2
         and exam_template_id = $3::uuid
         and exam_occurrence_date = $4::date`,
      [ownerSub, stage, tpl.id, occurrenceDate],
    );
    if (Number(exists[0]?.n ?? 0) > 0) continue;

    const maxRows = await sql<{ n: number | string }>(
      `select coalesce(max(sort_order), 0)::int as n from tasks
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, taskDay],
    );
    const nextOrder = Number(maxRows[0]?.n ?? 0) + 1;

    await sql(
      `insert into tasks (
         id, owner_sub, stage, day, title, time, status, category,
         due_date, scheduled_date, scheduled_time, scheduled_end_time,
         label_id, sort_order,
         exam_program_id, exam_occurrence_date, exam_template_id, workflow_stage_id
       )
       values (
         $9::uuid, $1, $2, $3::date, $4, '', 'todo', 'work',
         null, null, '', '', $5::uuid, $6,
         $7::uuid, $8::date, $10::uuid, $11::uuid
       )`,
      [
        ownerSub,
        stage,
        taskDay,
        tpl.title,
        tpl.label_id,
        nextOrder,
        programId,
        occurrenceDate,
        crypto.randomUUID(),
        tpl.id,
        tpl.workflow_stage_id,
      ],
    );
  }
}

export async function listExamTasksForOccurrence(
  ownerSub: string,
  stage: string,
  programId: string,
  occurrenceDate: string,
): Promise<Task[]> {
  const rows = await sql<Record<string, unknown>>(
    `select id::text, title, time, status, category,
            due_date, scheduled_date, scheduled_time, scheduled_end_time,
            pinned, priority, day, link_memo, label_id::text, sort_order, created_at,
            exam_program_id::text, exam_occurrence_date, exam_template_id::text,
            workflow_stage_id::text
     from tasks
     where owner_sub = $1 and stage = $2
       and exam_program_id = $3::uuid
       and exam_occurrence_date = $4::date
     order by day asc, sort_order asc, created_at asc`,
    [ownerSub, stage, programId, occurrenceDate],
  );
  return rows.map((row) => mapExamTaskRow(row));
}

function mapExamTaskRow(row: Record<string, unknown>): Task & {
  examProgramId: string | null;
  examOccurrenceDate: string | null;
  examTemplateId: string | null;
  workflowStageId: string | null;
} {
  const due =
    row.due_date == null || row.due_date === ""
      ? null
      : toDateKey(row.due_date as string | Date);
  const scheduled =
    row.scheduled_date == null || row.scheduled_date === ""
      ? null
      : toDateKey(row.scheduled_date as string | Date);
  return {
    id: String(row.id),
    title: String(row.title),
    time: due ? String(row.time ?? "") : "",
    status: (row.status as Task["status"]) || "todo",
    category: (row.category === "personal" ? "personal" : "work") as Task["category"],
    dueDate: due,
    scheduledDate: scheduled,
    scheduledTime: scheduled ? String(row.scheduled_time ?? "") : "",
    scheduledEndTime:
      scheduled && row.scheduled_time
        ? String(row.scheduled_end_time ?? "")
        : "",
    pinned: Boolean(row.pinned),
    priority:
      row.priority === "urgent" || row.priority === "high"
        ? (row.priority as Task["priority"])
        : "normal",
    day: toDateKey(row.day as string | Date),
    linkMemo: String(row.link_memo ?? ""),
    labelId: row.label_id ? String(row.label_id) : null,
    sortOrder: Number(row.sort_order ?? 0),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.getTime()
        : new Date(String(row.created_at)).getTime(),
    examProgramId: row.exam_program_id ? String(row.exam_program_id) : null,
    examOccurrenceDate: row.exam_occurrence_date
      ? toDateKey(row.exam_occurrence_date as string | Date)
      : null,
    examTemplateId: row.exam_template_id ? String(row.exam_template_id) : null,
    workflowStageId: row.workflow_stage_id
      ? String(row.workflow_stage_id)
      : null,
  };
}

export async function setTaskWorkflowStage(
  ownerSub: string,
  stage: string,
  taskId: string,
  workflowStageId: string | null,
): Promise<void> {
  await sql(
    `update tasks set workflow_stage_id = $4::uuid
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, taskId, workflowStageId],
  );
}

export async function patchExamTaskStatus(
  ownerSub: string,
  stage: string,
  taskId: string,
  status: Task["status"],
): Promise<void> {
  await sql(
    `update tasks set status = $4
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, taskId, status],
  );
}