import {
  clampDaysBeforeExam,
  examPrepDateRange,
  isDateInExamPrepWindow,
} from "@/lib/exam-prep-dates";
import { sql } from "@/lib/db";
import {
  normalizeExamDayChecklist,
  type ExamDayChecklistItem,
} from "@/lib/exam-day-checklist";
import type { CalendarEvent, Task } from "@/lib/types";

export type ExamProgram = {
  id: string;
  name: string;
  intervalWeeks: number;
  anchorDate: string;
  examDayChecklist: ExamDayChecklistItem[];
};

export type ExamPoolCode = "A" | "B";

export type ExamStageChip = {
  id: string;
  programId: string;
  poolCode: ExamPoolCode;
  name: string;
  sortOrder: number;
};

export type ExamTaskTemplate = {
  id: string;
  programId: string;
  title: string;
  /** 양수=시험 전, 0=D-Day, 음수=시험 후. null이면 달력 미배정 */
  daysBeforeExam: number | null;
  stepChipIds: string[];
  labelId: string | null;
};

export type ExamBundle = {
  programs: ExamProgram[];
  chips: ExamStageChip[];
  templates: ExamTaskTemplate[];
};

export type { ExamPrepDay } from "@/lib/exam-prep-dates";
export { listExamPrepDates } from "@/lib/exam-prep-dates";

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

export function collectExamOccurrenceDatesInRange(
  programs: Pick<ExamProgram, "anchorDate" | "intervalWeeks">[],
  from: string,
  to: string,
): string[] {
  const dates = new Set<string>();
  for (const program of programs) {
    for (const date of listExamOccurrences(program, from, to, 120)) {
      dates.add(date);
    }
  }
  return [...dates].sort();
}

/** 시험 탭 프로그램 회차 — 캘린더 탭 근무 칩용 (DB calendar_events 와 별도) */
export async function syntheticExamCalendarEvents(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const bundle = await loadExamBundle(ownerSub, stage);
  if (bundle.programs.length === 0) return [];
  const dates = collectExamOccurrenceDatesInRange(
    bundle.programs.map((p) => ({
      anchorDate: p.anchorDate,
      intervalWeeks: p.intervalWeeks,
    })),
    from,
    to,
  );
  return dates.map((date) => ({
    id: `exam-program:${date}`,
    date,
    kind: "work_exam",
    title: "시험일",
    sourceDay: null,
    startTime: "",
    leaveSlot: null,
  }));
}

async function ensurePools(
  ownerSub: string,
  stage: string,
  programId: string,
): Promise<Record<ExamPoolCode, string>> {
  const existing = await sql<{ id: string; pool_code: string }>(
    `select id::text, pool_code from exam_stage_pools
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid`,
    [ownerSub, stage, programId],
  );
  const map: Partial<Record<ExamPoolCode, string>> = {};
  for (const row of existing) {
    if (row.pool_code === "A" || row.pool_code === "B") {
      map[row.pool_code] = row.id;
    }
  }
  for (const code of ["A", "B"] as const) {
    if (map[code]) continue;
    const id = crypto.randomUUID();
    await sql(
      `insert into exam_stage_pools (id, owner_sub, stage, program_id, pool_code)
       values ($1::uuid, $2, $3, $4::uuid, $5)`,
      [id, ownerSub, stage, programId, code],
    );
    map[code] = id;
  }
  return map as Record<ExamPoolCode, string>;
}

async function migrateLegacyStages(
  ownerSub: string,
  stage: string,
  programId: string,
  poolAId: string,
): Promise<void> {
  const chipCount = await sql<{ n: string }>(
    `select count(*)::text as n from exam_stage_chips c
     join exam_stage_pools p on p.id = c.pool_id
     where p.program_id = $1::uuid`,
    [programId],
  );
  if (Number(chipCount[0]?.n ?? 0) > 0) return;

  const legacy = await sql<{ name: string; sort_order: number }>(
    `select name, sort_order from exam_workflow_stages
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid
     order by sort_order asc`,
    [ownerSub, stage, programId],
  ).catch(() => []);

  let order = 0;
  for (const row of legacy) {
    const name = row.name.trim();
    if (!name) continue;
    await sql(
      `insert into exam_stage_chips (id, owner_sub, stage, pool_id, name, sort_order)
       values ($1::uuid, $2, $3, $4::uuid, $5, $6)`,
      [crypto.randomUUID(), ownerSub, stage, poolAId, name, order++],
    );
  }
  if (order > 0) return;

  for (const name of ["기획안", "보고", "컨펌", "제출", "진행"]) {
    await sql(
      `insert into exam_stage_chips (id, owner_sub, stage, pool_id, name, sort_order)
       values ($1::uuid, $2, $3, $4::uuid, $5, $6)`,
      [crypto.randomUUID(), ownerSub, stage, poolAId, name, order++],
    );
  }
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
    exam_day_checklist: unknown;
  }>(
    `select id::text, name, interval_weeks, anchor_date, exam_day_checklist
     from exam_programs
     where owner_sub = $1 and stage = $2
     order by created_at asc`,
    [ownerSub, stage],
  );

  if (programs.length === 0) {
    return { programs: [], chips: [], templates: [] };
  }

  const ids = programs.map((p) => p.id);
  for (const pid of ids) {
    const pools = await ensurePools(ownerSub, stage, pid);
    await migrateLegacyStages(ownerSub, stage, pid, pools.A);
  }

  const chipRows = await sql<{
    id: string;
    program_id: string;
    pool_code: string;
    name: string;
    sort_order: number;
  }>(
    `select c.id::text, p.program_id::text, p.pool_code, c.name, c.sort_order
     from exam_stage_chips c
     join exam_stage_pools p on p.id = c.pool_id
     where c.owner_sub = $1 and c.stage = $2 and p.program_id = any($3::uuid[])
     order by p.pool_code asc, c.sort_order asc, c.name asc`,
    [ownerSub, stage, ids],
  );

  const templates = await sql<{
    id: string;
    program_id: string;
    title: string;
    days_before_exam: number | null;
    label_id: string | null;
  }>(
    `select id::text, program_id::text, title, days_before_exam, label_id::text
     from exam_task_templates
     where owner_sub = $1 and stage = $2 and program_id = any($3::uuid[])
     order by coalesce(days_before_exam, 99) asc, title asc`,
    [ownerSub, stage, ids],
  );

  const templateIds = templates.map((t) => t.id);
  const stepRows =
    templateIds.length === 0
      ? []
      : await sql<{ template_id: string; chip_id: string; sort_order: number }>(
          `select template_id::text, chip_id::text, sort_order
           from exam_template_steps
           where template_id = any($1::uuid[])
           order by sort_order asc`,
          [templateIds],
        );

  const stepsByTpl = new Map<string, string[]>();
  for (const row of stepRows) {
    const list = stepsByTpl.get(row.template_id) ?? [];
    list.push(row.chip_id);
    stepsByTpl.set(row.template_id, list);
  }

  return {
    programs: programs.map((p) => ({
      id: p.id,
      name: p.name,
      intervalWeeks: Number(p.interval_weeks) || 2,
      anchorDate: toDateKey(p.anchor_date),
      examDayChecklist: normalizeExamDayChecklist(p.exam_day_checklist),
    })),
    chips: chipRows.map((c) => ({
      id: c.id,
      programId: c.program_id,
      poolCode: c.pool_code as ExamPoolCode,
      name: c.name,
      sortOrder: Number(c.sort_order) || 0,
    })),
    templates: templates.map((t) => ({
      id: t.id,
      programId: t.program_id,
      title: t.title,
      daysBeforeExam:
        t.days_before_exam == null ? null : Number(t.days_before_exam),
      stepChipIds: stepsByTpl.get(t.id) ?? [],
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
  poolChips: { A: string[]; B: string[] };
  templates: {
    id?: string;
    title: string;
    daysBeforeExam?: number | null;
    stepChipIds?: string[];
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

  const pools = await ensurePools(input.ownerSub, input.stage, programId);
  const allowedChips = new Set<string>();
  const pipelineChipIds = new Set<string>();

  for (const code of ["A", "B"] as const) {
    const poolId = pools[code];
    const names = (input.poolChips[code] ?? [])
      .map((n) => n.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 30);
    const existing = await sql<{ id: string; name: string }>(
      `select id::text, name from exam_stage_chips where pool_id = $1::uuid`,
      [poolId],
    );
    const byName = new Map(existing.map((e) => [e.name, e.id]));
    const keep = new Set<string>();
    let order = 0;
    for (const chipName of names) {
      let id = byName.get(chipName);
      if (id) {
        await sql(
          `update exam_stage_chips set sort_order = $2
           where id = $1::uuid`,
          [id, order++],
        );
      } else {
        id = crypto.randomUUID();
        await sql(
          `insert into exam_stage_chips (id, owner_sub, stage, pool_id, name, sort_order)
           values ($1::uuid, $2, $3, $4::uuid, $5, $6)`,
          [id, input.ownerSub, input.stage, poolId, chipName, order++],
        );
      }
      keep.add(id);
      allowedChips.add(id);
      if (code === "A") pipelineChipIds.add(id);
    }
    for (const old of existing) {
      if (!keep.has(old.id)) {
        await sql(`delete from exam_stage_chips where id = $1::uuid`, [old.id]);
      }
    }
  }

  const existingTpl = await sql<{ id: string }>(
    `select id::text from exam_task_templates
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid`,
    [input.ownerSub, input.stage, programId],
  );
  const keepTpl = new Set<string>();

  const tplRows = input.templates
    .map((t) => {
      const title = t.title.trim().slice(0, 120);
      if (!title) return null;
      let days: number | null =
        t.daysBeforeExam === undefined || t.daysBeforeExam === null
          ? null
          : clampDaysBeforeExam(t.daysBeforeExam);
      const steps = (t.stepChipIds ?? []).filter((id) =>
        pipelineChipIds.has(id),
      );
      return {
        id:
          t.id && /^[0-9a-f-]{36}$/i.test(t.id) ? t.id : crypto.randomUUID(),
        title,
        daysBeforeExam: days,
        stepChipIds: steps,
        labelId:
          t.labelId && /^[0-9a-f-]{36}$/i.test(t.labelId) ? t.labelId : null,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r != null)
    .slice(0, 120);

  for (const row of tplRows) {
    keepTpl.add(row.id);
    await sql(
      `insert into exam_task_templates
         (id, owner_sub, stage, program_id, title, days_before_exam, label_id)
       values ($1::uuid, $2, $3, $4::uuid, $5, $6, $7::uuid)
       on conflict (id) do update set
         title = excluded.title,
         days_before_exam = excluded.days_before_exam,
         label_id = excluded.label_id
       where exam_task_templates.owner_sub = excluded.owner_sub`,
      [
        row.id,
        input.ownerSub,
        input.stage,
        programId,
        row.title,
        row.daysBeforeExam,
        row.labelId,
      ],
    );
    await sql(`delete from exam_template_steps where template_id = $1::uuid`, [
      row.id,
    ]);
    let stepOrder = 0;
    for (const chipId of row.stepChipIds) {
      await sql(
        `insert into exam_template_steps (template_id, chip_id, sort_order)
         values ($1::uuid, $2::uuid, $3)`,
        [row.id, chipId, stepOrder++],
      );
    }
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
         workflow_stage_id = null,
         exam_step_index = 0
     where owner_sub = $1 and stage = $2 and exam_program_id = $3::uuid`,
    [ownerSub, stage, programId],
  );
  await sql(
    `delete from exam_programs
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, programId],
  );
}

async function firstChipForTemplate(templateId: string): Promise<string | null> {
  const rows = await sql<{ chip_id: string }>(
    `select chip_id::text from exam_template_steps
     where template_id = $1::uuid order by sort_order asc limit 1`,
    [templateId],
  );
  return rows[0]?.chip_id ?? null;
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
    days_before_exam: number | null;
    label_id: string | null;
  }>(
    `select id::text, title, days_before_exam, label_id::text
     from exam_task_templates
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid
       and days_before_exam is not null`,
    [ownerSub, stage, programId],
  );

  for (const tpl of templates) {
    const offset = Number(tpl.days_before_exam ?? 0);
    const taskDay = addDays(occurrenceDate, -offset);
    if (!isDateInExamPrepWindow(occurrenceDate, taskDay)) continue;
    const existing = await sql<{ id: string; day: string }>(
      `select id::text, day::text from tasks
       where owner_sub = $1 and stage = $2
         and exam_template_id = $3::uuid
         and exam_occurrence_date = $4::date
       limit 1`,
      [ownerSub, stage, tpl.id, occurrenceDate],
    );
    if (existing[0]) {
      const currentDay = existing[0].day.slice(0, 10);
      if (currentDay !== taskDay) {
        await sql(
          `update tasks set day = $4::date
           where id = $1::uuid and owner_sub = $2 and stage = $3`,
          [existing[0].id, ownerSub, stage, taskDay],
        );
      }
      continue;
    }

    const firstChip = await firstChipForTemplate(tpl.id);
    const maxRows = await sql<{ n: number | string }>(
      `select coalesce(max(sort_order), 0)::int as n from tasks
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, taskDay],
    );
    const nextOrder = Number(maxRows[0]?.n ?? 0) + 1;

    const taskId = crypto.randomUUID();
    await sql(
      `insert into tasks (
         id, owner_sub, stage, day, title, time, status, category,
         due_date, scheduled_date, scheduled_time, scheduled_end_time,
         label_id, sort_order,
         exam_program_id, exam_occurrence_date, exam_template_id,
         workflow_stage_id, exam_step_index
       )
       values (
         $9::uuid, $1, $2, $3::date, $4, '', 'todo', 'work',
         null, null, '', '', $5::uuid, $6,
         $7::uuid, $8::date, $10::uuid, $11::uuid, 0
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
        taskId,
        tpl.id,
        firstChip,
      ],
    );
    if (firstChip) {
      await appendExamTaskStatusEvent(
        ownerSub,
        stage,
        taskId,
        firstChip,
        "pipeline",
      );
    }
  }
}

async function appendExamTaskStatusEvent(
  ownerSub: string,
  stage: string,
  taskId: string,
  chipId: string,
  source: "pipeline" | "status",
): Promise<void> {
  const maxRows = await sql<{ n: string }>(
    `select coalesce(max(sort_order), 0) + 1 as n
     from exam_task_status_events where task_id = $1::uuid`,
    [taskId],
  );
  const sortOrder = Number(maxRows[0]?.n ?? 1);
  await sql(
    `insert into exam_task_status_events
       (id, owner_sub, stage, task_id, chip_id, source, sort_order)
     values ($1::uuid, $2, $3, $4::uuid, $5::uuid, $6, $7)`,
    [crypto.randomUUID(), ownerSub, stage, taskId, chipId, source, sortOrder],
  );
}

export async function attachExamStatusLogsToTasks(tasks: Task[]): Promise<void> {
  const ids = tasks.filter((t) => t.examProgramId).map((t) => t.id);
  const eventsByTask = await loadStatusEventsForTasks(ids);
  for (const task of tasks) {
    if (task.examProgramId) {
      task.examStatusLog = eventsByTask.get(task.id) ?? [];
    }
  }
}

async function loadMemoEventsForTasks(
  taskIds: string[],
): Promise<Map<string, Task["memoLog"]>> {
  const map = new Map<string, Task["memoLog"]>();
  if (taskIds.length === 0) return map;
  const rows = await sql<{
    task_id: string;
    body: string;
    recorded_at: Date | string;
  }>(
    `select task_id::text, body, recorded_at
     from task_memo_events
     where task_id = any($1::uuid[])
     order by sort_order asc, recorded_at asc`,
    [taskIds],
  );
  for (const row of rows) {
    const list = map.get(row.task_id) ?? [];
    list.push({
      body: String(row.body),
      at:
        row.recorded_at instanceof Date
          ? row.recorded_at.getTime()
          : new Date(String(row.recorded_at)).getTime(),
    });
    map.set(row.task_id, list);
  }
  return map;
}

export async function appendTaskMemoEvent(
  ownerSub: string,
  stage: string,
  taskId: string,
  body: string,
): Promise<void> {
  const trimmed = body.trim().slice(0, 2000);
  if (!trimmed) return;
  const owns = await sql<{ n: string }>(
    `select count(*)::text as n from tasks
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, taskId],
  );
  if (Number(owns[0]?.n ?? 0) === 0) return;

  const maxRows = await sql<{ n: string }>(
    `select coalesce(max(sort_order), 0) + 1 as n
     from task_memo_events where task_id = $1::uuid`,
    [taskId],
  );
  const sortOrder = Number(maxRows[0]?.n ?? 1);
  await sql(
    `insert into task_memo_events
       (id, owner_sub, stage, task_id, body, sort_order)
     values ($1::uuid, $2, $3, $4::uuid, $5, $6)`,
    [crypto.randomUUID(), ownerSub, stage, taskId, trimmed, sortOrder],
  );
}

/**
 * 메모패드 자동저장 — 마지막 메모를 덮어쓴다(히스토리 새로 쌓지 않음).
 * 비우면 마지막 메모를 지운다. 기존 task_memo_events 테이블만 사용(스키마 변경 없음).
 */
export async function saveExamTaskMemoLatest(
  ownerSub: string,
  stage: string,
  taskId: string,
  body: string,
): Promise<void> {
  const trimmed = body.trim().slice(0, 2000);
  const owns = await sql<{ n: string }>(
    `select count(*)::text as n from tasks
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, taskId],
  );
  if (Number(owns[0]?.n ?? 0) === 0) return;

  const latest = await sql<{ id: string }>(
    `select id::text from task_memo_events
     where task_id = $3::uuid and owner_sub = $1 and stage = $2
     order by sort_order desc, recorded_at desc
     limit 1`,
    [ownerSub, stage, taskId],
  );

  if (!trimmed) {
    if (latest[0]) {
      await sql(`delete from task_memo_events where id = $1::uuid`, [
        latest[0].id,
      ]);
    }
    return;
  }

  if (latest[0]) {
    await sql(
      `update task_memo_events
       set body = $2, recorded_at = now()
       where id = $1::uuid`,
      [latest[0].id, trimmed],
    );
    return;
  }

  const maxRows = await sql<{ n: string }>(
    `select coalesce(max(sort_order), 0) + 1 as n
     from task_memo_events where task_id = $1::uuid`,
    [taskId],
  );
  const sortOrder = Number(maxRows[0]?.n ?? 1);
  await sql(
    `insert into task_memo_events
       (id, owner_sub, stage, task_id, body, sort_order)
     values ($1::uuid, $2, $3, $4::uuid, $5, $6)`,
    [crypto.randomUUID(), ownerSub, stage, taskId, trimmed, sortOrder],
  );
}

async function loadStatusEventsForTasks(
  taskIds: string[],
): Promise<Map<string, Task["examStatusLog"]>> {
  const map = new Map<string, Task["examStatusLog"]>();
  if (taskIds.length === 0) return map;
  const rows = await sql<{
    task_id: string;
    chip_id: string;
    source: string;
    recorded_at: Date | string;
  }>(
    `select task_id::text, chip_id::text, source, recorded_at
     from exam_task_status_events
     where task_id = any($1::uuid[])
     order by sort_order asc, recorded_at asc`,
    [taskIds],
  );
  for (const row of rows) {
    const list = map.get(row.task_id) ?? [];
    list.push({
      chipId: row.chip_id,
      source: row.source === "status" ? "status" : "pipeline",
      at:
        row.recorded_at instanceof Date
          ? row.recorded_at.getTime()
          : new Date(String(row.recorded_at)).getTime(),
    });
    map.set(row.task_id, list);
  }
  return map;
}

export async function logExamTaskStatusChip(
  ownerSub: string,
  stage: string,
  taskId: string,
  chipId: string,
): Promise<void> {
  const rows = await sql<{ program_id: string }>(
    `select exam_program_id::text as program_id from tasks
     where owner_sub = $1 and stage = $2 and id = $3::uuid
       and exam_program_id is not null`,
    [ownerSub, stage, taskId],
  );
  const programId = rows[0]?.program_id;
  if (!programId || !/^[0-9a-f-]{36}$/i.test(chipId)) return;

  const ok = await sql<{ n: string }>(
    `select count(*)::text as n
     from exam_stage_chips c
     join exam_stage_pools p on p.id = c.pool_id
     where c.id = $1::uuid and p.program_id = $2::uuid and p.pool_code = 'B'
       and c.owner_sub = $3 and c.stage = $4`,
    [chipId, programId, ownerSub, stage],
  );
  if (Number(ok[0]?.n ?? 0) === 0) return;

  await appendExamTaskStatusEvent(ownerSub, stage, taskId, chipId, "status");
}

export async function listExamTasksForOccurrence(
  ownerSub: string,
  stage: string,
  programId: string,
  occurrenceDate: string,
): Promise<Task[]> {
  const programRows = await sql<{
    interval_weeks: number;
    anchor_date: string;
  }>(
    `select interval_weeks, anchor_date::text from exam_programs
     where id = $1::uuid and owner_sub = $2 and stage = $3`,
    [programId, ownerSub, stage],
  );
  const prog = programRows[0];
  const { start: windowStart, end: windowEnd } =
    examPrepDateRange(occurrenceDate);
  let previousOccurrence: string | null = null;
  if (prog) {
    const horizonStart = addDays(windowStart, -365);
    const prior = listExamOccurrences(
      {
        intervalWeeks: Number(prog.interval_weeks ?? 2),
        anchorDate: prog.anchor_date.slice(0, 10),
      },
      horizonStart,
      occurrenceDate,
      64,
    ).filter((d) => d < occurrenceDate);
    previousOccurrence = prior[prior.length - 1] ?? null;
  }

  const rows = await sql<Record<string, unknown>>(
    `select id::text, title, time, status, category,
            due_date, scheduled_date, scheduled_time, scheduled_end_time,
            pinned, priority, day, link_memo, label_id::text, sort_order, list_rank, created_at,
            exam_program_id::text, exam_occurrence_date, exam_template_id::text,
            workflow_stage_id::text, exam_step_index
     from tasks
     where owner_sub = $1 and stage = $2
       and exam_program_id = $3::uuid
       and (
         exam_occurrence_date = $4::date
         or (
           $5::date is not null
           and exam_occurrence_date = $5::date
           and day::date >= $6::date
           and day::date <= $7::date
         )
       )
     order by day asc, sort_order asc, created_at asc`,
    [
      ownerSub,
      stage,
      programId,
      occurrenceDate,
      previousOccurrence,
      windowStart,
      windowEnd,
    ],
  );
  const taskIds = rows.map((r) => String(r.id));
  const [eventsByTask, memosByTask] = await Promise.all([
    loadStatusEventsForTasks(taskIds),
    loadMemoEventsForTasks(taskIds),
  ]);
  return rows.map((row) => {
    const task = mapExamTaskRow(row);
    task.examStatusLog = eventsByTask.get(task.id) ?? [];
    task.memoLog = memosByTask.get(task.id) ?? [];
    return task;
  });
}

function mapExamTaskRow(row: Record<string, unknown>): Task {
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
    listRank:
      row.list_rank == null || row.list_rank === ""
        ? null
        : Number(row.list_rank),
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
    examStepIndex: Number(row.exam_step_index ?? 0),
  };
}

export async function advanceExamTaskStep(
  ownerSub: string,
  stage: string,
  taskId: string,
): Promise<void> {
  const rows = await sql<{
    exam_template_id: string | null;
    exam_step_index: number;
    status: string;
  }>(
    `select exam_template_id::text, exam_step_index, status
     from tasks where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, taskId],
  );
  const row = rows[0];
  if (!row?.exam_template_id) return;

  const steps = await sql<{ chip_id: string }>(
    `select chip_id::text from exam_template_steps
     where template_id = $1::uuid order by sort_order asc`,
    [row.exam_template_id],
  );
  if (steps.length === 0) {
    await sql(
      `update tasks set status = 'done' where owner_sub = $1 and stage = $2 and id = $3::uuid`,
      [ownerSub, stage, taskId],
    );
    return;
  }

  const nextIndex = Number(row.exam_step_index ?? 0) + 1;
  if (nextIndex >= steps.length) {
    await sql(
      `update tasks set status = 'done', exam_step_index = $4
       where owner_sub = $1 and stage = $2 and id = $3::uuid`,
      [ownerSub, stage, taskId, nextIndex],
    );
    return;
  }

  const nextChip = steps[nextIndex]!.chip_id;
  await sql(
    `update tasks set exam_step_index = $4, workflow_stage_id = $5::uuid, status = 'doing'
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, taskId, nextIndex, nextChip],
  );
  await appendExamTaskStatusEvent(
    ownerSub,
    stage,
    taskId,
    nextChip,
    "pipeline",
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

export async function saveExamDayChecklist(
  ownerSub: string,
  stage: string,
  programId: string,
  items: ExamDayChecklistItem[],
): Promise<ExamBundle> {
  if (!/^[0-9a-f-]{36}$/i.test(programId)) {
    throw new Error("invalid_program");
  }
  const normalized = normalizeExamDayChecklist(items);
  await sql(
    `update exam_programs
     set exam_day_checklist = $4::jsonb
     where id = $1::uuid and owner_sub = $2 and stage = $3`,
    [programId, ownerSub, stage, JSON.stringify(normalized)],
  );
  return loadExamBundle(ownerSub, stage);
}