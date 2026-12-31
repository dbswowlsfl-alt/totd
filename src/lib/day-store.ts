import {
  AUTO_TASK_CHANNEL_TITLE,
  AUTO_TASK_FEEDBACK_TITLE,
  AUTO_TASK_OPTALK_TITLE,
  DEFAULT_CHECKLIST_TEMPLATES,
  checklistCheckKey,
} from "@/lib/checklist";
import {
  getAutoTaskLabelMap,
  labelIdForTaskTitle,
} from "@/lib/auto-task-label-store";
import { sql } from "@/lib/db";
import { attachExamStatusLogsToTasks } from "@/lib/exam-store";
import {
  emptyPlanBoard,
  hmToStartSlot,
  parsePlanBoard,
  planBoardFromLegacyTasks,
  removePlanBoardItem,
  upsertPlanBoardItem,
  type PlanBoard,
} from "@/lib/plan-board";
import { PLAN_MEAL_BLOCKS, PLAN_MEAL_TASK_TITLE } from "@/lib/plan-meal";
import {
  isSchedulableWorkForm,
  workPlanLayoutHints,
} from "@/lib/work-schedule";
import { polishTip } from "@/lib/polish-tip";
import { isFullDayLeave } from "@/lib/schedule";
import { findTimeInsertIndex, taskTimeKey } from "@/lib/task-order";
import { buildClockOutSummary, todayKeyKst } from "@/lib/time";
import { pickRandom, CLOCK_IN_MESSAGES, CLOCK_OUT_MESSAGES } from "@/lib/messages";
import type {
  CalendarDay,
  ChecklistItem,
  ChecklistTemplate,
  DayClockLog,
  DayLog,
  Learning,
  LeaveSlot,
  RecurringCadence,
  RecurringTaskRule,
  Task,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  Tip,
  WorkForm,
} from "@/lib/types";

type DayRow = {
  day: string;
  work_form: string | null;
  work_note: string | null;
  plan_meal_skipped: boolean | null;
  plan_board: unknown;
  plan_run_prompted: boolean | null;
  plan_run_declined: boolean | null;
  leave_slot: string | null;
  clock_in_at: string | Date | null;
  clock_in_message: string | null;
  clock_out_at: string | Date | null;
  clock_out_message: string | null;
  clock_out_summary: string | null;
  learned: string;
  routine_checks: Record<string, unknown> | null;
  checklist: unknown;
};

type ChecklistTemplateRow = {
  id: string;
  label: string;
  task_title: string | null;
  ask_time: boolean | null;
  start_time: string;
  end_time: string;
};

type RecurringTaskRow = {
  id: string;
  title: string;
  cadence: string;
  weekdays: unknown;
  month_days: unknown;
  start_time: string;
  end_time: string;
  enabled: boolean;
  created_day: string | Date;
};

type TaskRow = {
  id: string;
  title: string;
  time: string;
  status: string;
  category: string | null;
  due_date: string | Date | null;
  scheduled_date: string | Date | null;
  scheduled_time: string | null;
  scheduled_end_time: string | null;
  pinned: boolean | null;
  priority: string | null;
  day: string | Date;
  link_memo: string | null;
  label_id: string | null;
  sort_order: number | string | null;
  list_rank: number | string | null;
  plan_blocks: number | string | null;
  plan_start_time: string | null;
  plan_lane_index: number | string | null;
  created_at: string | Date;
  exam_program_id?: string | null;
  exam_occurrence_date?: string | Date | null;
  exam_template_id?: string | null;
  workflow_stage_id?: string | null;
  exam_step_index?: number | null;
};

type LearningRow = {
  id: string;
  body: string;
  tip: string;
  created_at: string | Date;
};

function toIso(value: string | Date | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function toDateKey(value: string | Date): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function mapCategory(value: string | null | undefined): TaskCategory {
  return value === "personal" ? "personal" : "work";
}

function normalizeHm(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return "";
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 25 || m < 0 || m > 59) return "";
  return `${String(h).padStart(2, "0")}:${match[2]}`;
}

function mapPriority(value: string | null | undefined): TaskPriority {
  if (value === "urgent" || value === "high") return value;
  return "normal";
}

/** 링크/메모 평문 — 최대 2000자, 자동 링크 변환 없음 */
export function normalizeLinkMemo(raw: string | null | undefined): string {
  return (raw ?? "").trim().slice(0, 2000);
}

function mapTask(row: TaskRow): Task {
  const due =
    row.due_date == null || row.due_date === ""
      ? null
      : toDateKey(row.due_date);
  const scheduled =
    row.scheduled_date == null || row.scheduled_date === ""
      ? null
      : toDateKey(row.scheduled_date);
  return {
    id: row.id,
    title: row.title,
    time: due ? row.time ?? "" : "",
    status: (row.status as TaskStatus) || "todo",
    category: mapCategory(row.category),
    dueDate: due,
    scheduledDate: scheduled,
    scheduledTime: scheduled ? row.scheduled_time ?? "" : "",
    scheduledEndTime:
      scheduled && row.scheduled_time ? row.scheduled_end_time ?? "" : "",
    pinned: Boolean(row.pinned),
    priority: mapPriority(row.priority),
    day: toDateKey(row.day),
    linkMemo: row.link_memo ?? "",
    labelId: row.label_id ? String(row.label_id) : null,
    sortOrder: Number(row.sort_order ?? 0),
    listRank:
      row.list_rank == null || row.list_rank === ""
        ? null
        : Number(row.list_rank),
    planBlocks:
      row.plan_blocks == null || row.plan_blocks === ""
        ? null
        : Number(row.plan_blocks),
    planStartTime: row.plan_start_time
      ? normalizeHm(row.plan_start_time)
      : null,
    planLaneIndex:
      row.plan_lane_index == null || row.plan_lane_index === ""
        ? null
        : Math.min(1, Math.max(0, Number(row.plan_lane_index))),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.getTime()
        : new Date(row.created_at).getTime(),
    examProgramId: row.exam_program_id ? String(row.exam_program_id) : null,
    examOccurrenceDate:
      row.exam_occurrence_date == null || row.exam_occurrence_date === ""
        ? null
        : toDateKey(row.exam_occurrence_date),
    examTemplateId: row.exam_template_id ? String(row.exam_template_id) : null,
    workflowStageId: row.workflow_stage_id
      ? String(row.workflow_stage_id)
      : null,
    examStepIndex:
      row.exam_step_index == null ? 0 : Number(row.exam_step_index),
  };
}

const TASK_SELECT =
  "id::text, title, time, status, category, due_date, scheduled_date, scheduled_time, scheduled_end_time, pinned, priority, day, link_memo, label_id::text, sort_order, list_rank, plan_blocks, plan_start_time, plan_lane_index, created_at, exam_program_id::text, exam_occurrence_date, exam_template_id::text, workflow_stage_id::text, exam_step_index";

/** 마감일 또는 진행 일시가 있는 미완료 업무 — 임박순(날짜 → 시각) */
export async function listOpenDueTasks(
  ownerSub: string,
  stage: string,
  limit = 30,
): Promise<Task[]> {
  const rows = await sql<TaskRow>(
    `select ${TASK_SELECT}
     from tasks
     where owner_sub = $1
       and stage = $2
       and status <> 'done'
       and (due_date is not null or scheduled_date is not null)
       and coalesce(category, 'work') = 'work'
     order by least(
                coalesce(due_date, date '9999-12-31'),
                coalesce(scheduled_date, date '9999-12-31')
              ) asc,
              case
                when scheduled_date is not null
                     and (due_date is null or scheduled_date <= due_date)
                  then case when scheduled_time = '' or scheduled_time is null then '99:99' else scheduled_time end
                else case when time = '' or time is null then '99:99' else time end
              end asc,
              created_at asc
     limit $3`,
    [ownerSub, stage, limit],
  );
  return rows.map(mapTask);
}

/** 기간 내 업무(생성일·마감일·진행일시 + 기간 이전 미완료 마감) */
export async function listTasksInRange(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<Task[]> {
  const rows = await sql<TaskRow>(
    `select ${TASK_SELECT}
     from tasks
     where owner_sub = $1
       and stage = $2
       and coalesce(category, 'work') = 'work'
       and (
         (day >= $3::date and day <= $4::date)
         or (due_date >= $3::date and due_date <= $4::date)
         or (scheduled_date >= $3::date and scheduled_date <= $4::date)
         or (status <> 'done' and due_date is not null and due_date < $3::date)
       )
     order by sort_order asc, created_at asc`,
    [ownerSub, stage, from, to],
  );
  return rows.map(mapTask);
}

function mergeTasksById(primary: Task[], extra: Task[]): Task[] {
  const seen = new Set(primary.map((t) => t.id));
  const merged = [...primary];
  for (const task of extra) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    merged.push(task);
  }
  return merged;
}

function mapLearning(row: LearningRow): Learning {
  return {
    id: row.id,
    body: row.body,
    tip: row.tip || row.body,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.getTime()
        : new Date(row.created_at).getTime(),
  };
}

async function ensureDay(ownerSub: string, stage: string, day: string) {
  await sql(
    `insert into day_logs (owner_sub, stage, day)
     values ($1, $2, $3::date)
     on conflict (owner_sub, stage, day) do nothing`,
    [ownerSub, stage, day],
  );
}

/** day_logs.learned 한 덩어리를 learnings로 한 번만 이전 */
async function migrateLegacyLearned(
  ownerSub: string,
  stage: string,
  day: string,
  legacy: string,
) {
  const trimmed = legacy.trim();
  if (!trimmed) return;

  const existing = await sql<{ n: number | string }>(
    `select count(*)::int as n from learnings
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  if (Number(existing[0]?.n ?? 0) > 0) return;

  const parts = trimmed
    .split(/\r?\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const tip = await polishTip(part);
    await sql(
      `insert into learnings (id, owner_sub, stage, day, body, tip)
       values ($6::uuid, $1, $2, $3::date, $4, $5)`,
      [ownerSub, stage, day, part, tip, crypto.randomUUID()],
    );
  }
}

async function listLearnings(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<Learning[]> {
  const rows = await sql<LearningRow>(
    `select id::text, body, tip, created_at
     from learnings
     where owner_sub = $1 and stage = $2 and day = $3::date
     order by created_at asc`,
    [ownerSub, stage, day],
  );
  return rows.map(mapLearning);
}

/** 출근일 🍙 타임블록(자동 시각은 syncWorkPlanLayout) */
async function ensurePlanMealBlockTask(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<void> {
  const existing = await sql<{ id: string; plan_blocks: number | string | null }>(
    `select id::text, plan_blocks from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date and title = $4
     limit 1`,
    [ownerSub, stage, day, PLAN_MEAL_TASK_TITLE],
  );
  if (existing[0]) {
    const blocks = existing[0].plan_blocks;
    const n = blocks == null || blocks === "" ? 0 : Number(blocks);
    const keepId = existing[0].id;
    await sql(
      `update tasks
       set plan_blocks = case when $4::numeric <= 0 then $5 else plan_blocks end
       where id = $1::uuid and owner_sub = $2 and stage = $3`,
      [keepId, ownerSub, stage, n, PLAN_MEAL_BLOCKS],
    );
    await sql(
      `delete from tasks
       where owner_sub = $1 and stage = $2 and day = $3::date and title = $4
         and id <> $5::uuid`,
      [ownerSub, stage, day, PLAN_MEAL_TASK_TITLE, keepId],
    );
    return;
  }

  const maxRows = await sql<{ n: number | string }>(
    `select coalesce(max(sort_order), 0)::int as n
     from tasks where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const nextOrder = Number(maxRows[0]?.n ?? 0) + 1;

  await sql(
    `insert into tasks (
       id, owner_sub, stage, day, title, time, status, category,
       due_date, scheduled_date, scheduled_time, scheduled_end_time,
       link_memo, label_id, sort_order, plan_blocks
     )
     values ($6::uuid, $1, $2, $3::date, $4, '', 'todo', 'work',
       null, null, '', '', '', null, $5, $7)`,
    [
      ownerSub,
      stage,
      day,
      PLAN_MEAL_TASK_TITLE,
      nextOrder,
      crypto.randomUUID(),
      PLAN_MEAL_BLOCKS,
    ],
  );
}

async function planMealSkippedForDay(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<boolean> {
  const rows = await sql<{ plan_meal_skipped: boolean | null }>(
    `select plan_meal_skipped
     from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  return Boolean(rows[0]?.plan_meal_skipped);
}

async function planRunDeclinedForDay(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<boolean> {
  const rows = await sql<{ plan_run_declined: boolean | null }>(
    `select plan_run_declined
     from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  return Boolean(rows[0]?.plan_run_declined);
}

async function loadPlanBoardRow(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<PlanBoard | null> {
  const rows = await sql<{ plan_board: unknown }>(
    `select plan_board from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  return parsePlanBoard(rows[0]?.plan_board);
}

async function savePlanBoardRow(
  ownerSub: string,
  stage: string,
  day: string,
  board: PlanBoard,
): Promise<void> {
  await sql(
    `update day_logs
     set plan_board = $4::jsonb
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day, JSON.stringify(board)],
  );
}

function dayTimelineStartHm(workForm: WorkForm | null, day: string): string {
  if (!workForm || !isSchedulableWorkForm(workForm)) {
    return workPlanLayoutHints("day_office", day).dayTimelineStartHm;
  }
  return workPlanLayoutHints(workForm, day).dayTimelineStartHm;
}

/** 출근일 🍙 칩만 풀에 준비 (타임라인 자동 올리기 없음) */
async function ensurePlanMealInPoolIfNeeded(
  ownerSub: string,
  stage: string,
  day: string,
  workForm: WorkForm | null,
): Promise<void> {
  if (!isSchedulableWorkForm(workForm)) return;
  if (await planMealSkippedForDay(ownerSub, stage, day)) return;
  if (await planRunDeclinedForDay(ownerSub, stage, day)) return;
  await ensurePlanMealBlockTask(ownerSub, stage, day);
}

/** 하위 호환: 명시적 sync 요청 시 풀에 🍙만 보장 */
export async function syncWorkPlanLayout(
  ownerSub: string,
  stage: string,
  day: string,
  workForm: WorkForm,
): Promise<void> {
  if (!isSchedulableWorkForm(workForm)) return;
  if (await planMealSkippedForDay(ownerSub, stage, day)) return;
  await ensurePlanMealBlockTask(ownerSub, stage, day);
}

/** 출근 후 「오늘 런스루」 선택 */
export async function setPlanRunChoice(
  ownerSub: string,
  stage: string,
  day: string,
  choice: "begin" | "decline",
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  if (choice === "begin") {
    await sql(
      `update day_logs
       set plan_run_prompted = true,
           plan_run_declined = false
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, day],
    );
    const rows = await sql<{ work_form: string | null }>(
      `select work_form from day_logs
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, day],
    );
    const workForm = (rows[0]?.work_form as WorkForm | null) ?? null;
    await ensurePlanMealInPoolIfNeeded(ownerSub, stage, day, workForm);
  } else {
    await sql(
      `update day_logs
       set plan_run_prompted = true,
           plan_run_declined = true
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, day],
    );
  }
  return getDayLog(ownerSub, stage, day);
}

/**
 * 오늘 식사 블록 제거(X) — 자동 생성된 🍙 할 일과 타임라인(plan_board) 배치를
 * 함께 지워 풀·타임라인 어디에도 다시 보이지 않게 한다.
 * 다시 보이려면 restorePlanMealForDay(명시적 복원)를 호출해야 한다.
 */
export async function skipPlanMealForDay(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  await sql(
    `update day_logs
     set plan_meal_skipped = true
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const mealRows = await sql<{ id: string }>(
    `select id::text from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date and title = $4`,
    [ownerSub, stage, day, PLAN_MEAL_TASK_TITLE],
  );
  const mealIds = new Set(mealRows.map((r) => r.id));
  if (mealIds.size > 0) {
    await sql(
      `delete from tasks
       where owner_sub = $1 and stage = $2 and day = $3::date and title = $4`,
      [ownerSub, stage, day, PLAN_MEAL_TASK_TITLE],
    );
    const board = await loadPlanBoardRow(ownerSub, stage, day);
    if (board && board.items.some((i) => mealIds.has(i.taskId))) {
      await savePlanBoardRow(ownerSub, stage, day, {
        v: 1,
        items: board.items.filter((i) => !mealIds.has(i.taskId)),
      });
    }
  }
  return getDayLog(ownerSub, stage, day);
}

/** 식사 블록 복원 — 🍙를 다시 풀에 준비(타임라인 자동 배치 없음) */
export async function restorePlanMealForDay(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  await sql(
    `update day_logs
     set plan_meal_skipped = false
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const rows = await sql<{ work_form: string | null }>(
    `select work_form from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const workForm = (rows[0]?.work_form as WorkForm | null) ?? null;
  if (isSchedulableWorkForm(workForm)) {
    await ensurePlanMealBlockTask(ownerSub, stage, day);
  }
  return getDayLog(ownerSub, stage, day);
}

export async function getDayLog(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  const days = await sql<DayRow>(
    `select day::text, work_form, work_note, plan_meal_skipped, plan_board, plan_run_prompted,
            plan_run_declined, leave_slot, clock_in_at, clock_in_message,
            clock_out_at, clock_out_message, clock_out_summary, learned, routine_checks, checklist
     from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const row = days[0];
  await migrateLegacyLearned(ownerSub, stage, day, row?.learned ?? "");
  await materializeRecurringTasksForDay(ownerSub, stage, day);
  const workForm = (row?.work_form as WorkForm | null) ?? null;
  await ensureAutoDeskTasks(ownerSub, stage, day, {
    workForm,
    clockedIn: Boolean(row?.clock_in_at),
  });
  await ensurePlanMealInPoolIfNeeded(ownerSub, stage, day, workForm);

  const dayTasks = await sql<TaskRow>(
    `select ${TASK_SELECT}
     from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date
       and not (
         due_date is null
         and scheduled_date is not null
         and scheduled_date <> $3::date
       )
     order by sort_order asc, created_at asc`,
    [ownerSub, stage, day],
  );

  // 다른 날에 만들었지만 오늘이 마감 또는 진행 일시인 업무
  const dueOrScheduledToday = await sql<TaskRow>(
    `select ${TASK_SELECT}
     from tasks
     where owner_sub = $1 and stage = $2
       and (due_date = $3::date or scheduled_date = $3::date)
       and day <> $3::date
     order by sort_order asc, created_at asc`,
    [ownerSub, stage, day],
  );

  let overdue: TaskRow[] = [];
  // 실제 오늘 화면에서만 지난 미완료를 끌어옴 (과거/미래 날짜 열람 시 노이즈 방지)
  if (day === todayKeyKst()) {
    overdue = await sql<TaskRow>(
      `select ${TASK_SELECT}
       from tasks
       where owner_sub = $1 and stage = $2
         and due_date is not null
         and due_date < $3::date
         and status <> 'done'
       order by due_date asc,
                case when time = '' or time is null then '99:99' else time end asc,
                created_at asc`,
      [ownerSub, stage, day],
    );
  }

  const tasks = mergeTasksById(
    dayTasks.map(mapTask),
    mergeTasksById(dueOrScheduledToday.map(mapTask), overdue.map(mapTask)),
  );
  await attachExamStatusLogsToTasks(tasks);

  let planBoard = parsePlanBoard(row?.plan_board);
  if (!planBoard || planBoard.items.length === 0) {
    const legacy = planBoardFromLegacyTasks(
      tasks,
      day,
      dayTimelineStartHm(workForm, day),
    );
    if (legacy.items.length > 0) {
      planBoard = legacy;
      await savePlanBoardRow(ownerSub, stage, day, planBoard);
    }
  }

  const learnings = await listLearnings(ownerSub, stage, day);
  const slot = row?.leave_slot;
  return {
    date: day,
    workForm: (row?.work_form as WorkForm) || "day_office",
    workNote: row?.work_note?.trim() || "",
    leaveSlot: slot === "am" || slot === "pm" ? slot : null,
    clockInAt: toIso(row?.clock_in_at ?? null),
    clockInMessage: row?.clock_in_message ?? null,
    clockOutAt: toIso(row?.clock_out_at ?? null),
    clockOutMessage: row?.clock_out_message ?? null,
    clockOutSummary: row?.clock_out_summary ?? null,
    learned: learnings.map((l) => l.body).join("\n"),
    learnings,
    tasks,
    routineChecks: normalizeRoutineChecks(row?.routine_checks),
    checklist: normalizeChecklistItems(row?.checklist),
    planMealSkipped: Boolean(row?.plan_meal_skipped),
    planBoard: planBoard ?? emptyPlanBoard(),
    planRunPrompted: Boolean(row?.plan_run_prompted),
    planRunDeclined: Boolean(row?.plan_run_declined),
    checklistTemplates: await listChecklistTemplates(ownerSub, stage),
    recurringTasks: await listRecurringTasks(ownerSub, stage),
    stickyNote: await getStickyNote(ownerSub, stage),
  };
}

export async function getStickyNote(
  ownerSub: string,
  stage: string,
): Promise<string> {
  const rows = await sql<{ content: string }>(
    `select content from sticky_notes where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  return rows[0]?.content ?? "";
}

export async function saveStickyNote(
  ownerSub: string,
  stage: string,
  content: string,
): Promise<string> {
  const clean = content.slice(0, 5000);
  await sql(
    `insert into sticky_notes (owner_sub, stage, content, updated_at)
     values ($1, $2, $3, now())
     on conflict (owner_sub, stage) do update
       set content = excluded.content,
           updated_at = now()`,
    [ownerSub, stage, clean],
  );
  return clean;
}

function normalizeChecklistItems(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ChecklistItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    if (typeof item.id !== "string" || typeof item.label !== "string") continue;
    out.push({
      id: item.id,
      templateId: typeof item.templateId === "string" ? item.templateId : "",
      label: item.label.slice(0, 40),
      startTime: normalizeHm(
        typeof item.startTime === "string" ? item.startTime : "",
      ),
      endTime: normalizeHm(
        typeof item.endTime === "string" ? item.endTime : "",
      ),
    });
  }
  return out;
}

function mapChecklistTemplate(row: ChecklistTemplateRow): ChecklistTemplate {
  return {
    id: row.id,
    label: row.label,
    taskTitle: row.task_title?.trim() || row.label,
    askTime: Boolean(row.ask_time),
    startTime: row.start_time ?? "",
    endTime: row.end_time ?? "",
  };
}

async function ensureChecklistSeeded(
  ownerSub: string,
  stage: string,
): Promise<void> {
  const meta = await sql<{ seeded: boolean }>(
    `select seeded from checklist_template_meta
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  if (meta.length > 0) return;

  const existingRows = await sql<{ label: string }>(
    `select label from checklist_templates
     where owner_sub = $1 and stage = $2
     order by created_at asc`,
    [ownerSub, stage],
  );
  const LEGACY_STARTERS = [
    "출근 업무보고",
    "퇴근 업무보고",
    "피드백 진행",
    "채널 관리",
    "오픈카톡 발송",
  ];
  const isLegacyStarterSet =
    existingRows.length === LEGACY_STARTERS.length &&
    existingRows.every((r, i) => r.label === LEGACY_STARTERS[i]);
  if (isLegacyStarterSet) {
    await sql(
      `delete from checklist_templates
       where owner_sub = $1 and stage = $2`,
      [ownerSub, stage],
    );
  }
  if (existingRows.length === 0 || isLegacyStarterSet) {
    for (const template of DEFAULT_CHECKLIST_TEMPLATES) {
      await sql(
        `insert into checklist_templates (id, owner_sub, stage, label, task_title, ask_time, start_time, end_time)
         values ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`,
        [
          crypto.randomUUID(),
          ownerSub,
          stage,
          template.label,
          template.taskTitle,
          template.askTime,
          template.startTime,
          template.endTime,
        ],
      );
    }
  }
  await sql(
    `insert into checklist_template_meta (owner_sub, stage, seeded)
     values ($1, $2, true)
     on conflict (owner_sub, stage) do nothing`,
    [ownerSub, stage],
  );
}

async function listChecklistTemplates(
  ownerSub: string,
  stage: string,
): Promise<ChecklistTemplate[]> {
  await ensureChecklistSeeded(ownerSub, stage);
  const rows = await sql<ChecklistTemplateRow>(
    `select id::text, label, task_title, ask_time, start_time, end_time
     from checklist_templates
     where owner_sub = $1 and stage = $2
     order by created_at asc`,
    [ownerSub, stage],
  );
  return rows.map(mapChecklistTemplate);
}

function normalizeChecklistRange(
  startRaw: string | undefined,
  endRaw: string | undefined,
): { startTime: string; endTime: string } {
  const startTime = normalizeHm(startRaw);
  const endCandidate = normalizeHm(endRaw);
  const endTime =
    startTime && endCandidate && endCandidate > startTime ? endCandidate : "";
  return { startTime, endTime };
}

export async function addChecklistTemplate(
  ownerSub: string,
  stage: string,
  day: string,
  input: {
    label: string;
    taskTitle?: string;
    askTime?: boolean;
    startTime?: string;
    endTime?: string;
  },
): Promise<DayLog> {
  const label = input.label.trim().slice(0, 40);
  if (!label) throw new Error("label_required");
  const taskTitle = (input.taskTitle ?? "").trim().slice(0, 120) || label;
  const askTime = Boolean(input.askTime);
  await ensureChecklistSeeded(ownerSub, stage);
  const { startTime, endTime } = normalizeChecklistRange(
    input.startTime,
    input.endTime,
  );
  await sql(
    `insert into checklist_templates (id, owner_sub, stage, label, task_title, ask_time, start_time, end_time)
     values ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`,
    [
      crypto.randomUUID(),
      ownerSub,
      stage,
      label,
      taskTitle,
      askTime,
      startTime,
      endTime,
    ],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function deleteChecklistTemplate(
  ownerSub: string,
  stage: string,
  day: string,
  templateId: string,
): Promise<DayLog> {
  await ensureChecklistSeeded(ownerSub, stage);
  await sql(
    `delete from checklist_templates
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, templateId],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function resetChecklistTemplates(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  await sql(
    `delete from checklist_templates
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  for (const template of DEFAULT_CHECKLIST_TEMPLATES) {
    await sql(
      `insert into checklist_templates (id, owner_sub, stage, label, task_title, ask_time, start_time, end_time)
       values ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`,
      [
        crypto.randomUUID(),
        ownerSub,
        stage,
        template.label,
        template.taskTitle,
        template.askTime,
        template.startTime,
        template.endTime,
      ],
    );
  }
  await sql(
    `insert into checklist_template_meta (owner_sub, stage, seeded)
     values ($1, $2, true)
     on conflict (owner_sub, stage) do update set seeded = true`,
    [ownerSub, stage],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function seedChecklistTemplates(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  const existing = await sql<{ n: number | string }>(
    `select count(*)::int as n from checklist_templates
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  if (Number(existing[0]?.n ?? 0) === 0) {
    for (const template of DEFAULT_CHECKLIST_TEMPLATES) {
      await sql(
        `insert into checklist_templates (id, owner_sub, stage, label, task_title, ask_time, start_time, end_time)
         values ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`,
        [
          crypto.randomUUID(),
          ownerSub,
          stage,
          template.label,
          template.taskTitle,
          template.askTime,
          template.startTime,
          template.endTime,
        ],
      );
    }
  }
  await sql(
    `insert into checklist_template_meta (owner_sub, stage, seeded)
     values ($1, $2, true)
     on conflict (owner_sub, stage) do update set seeded = true`,
    [ownerSub, stage],
  );
  return getDayLog(ownerSub, stage, day);
}

function parseWeekdayArray(raw: unknown): number[] {
  let nums: number[] = [];
  if (Array.isArray(raw)) {
    nums = raw.map((n) => Number(n));
  } else if (typeof raw === "string") {
    const inner = raw.replace(/^\{|\}$/g, "").trim();
    if (inner) {
      nums = inner.split(",").map((s) => Number(s.trim()));
    }
  }
  return Array.from(
    new Set(nums.filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)),
  ).sort((a, b) => a - b);
}

function parseMonthDayArray(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31),
      ),
    ).sort((a, b) => a - b);
  }
  if (typeof raw !== "string") return [];
  const s = raw.trim();
  let nums: number[] = [];
  if (s.startsWith("{") && s.endsWith("}")) {
    const inner = s.replace(/^\{|\}$/g, "").trim();
    if (inner) nums = inner.split(",").map((v) => Number(v.trim()));
  }
  return Array.from(
    new Set(nums.filter((n) => Number.isInteger(n) && n >= 1 && n <= 31)),
  ).sort((a, b) => a - b);
}

function mapCadence(raw: string | undefined | null): RecurringCadence {
  if (raw === "weekdays" || raw === "weekly" || raw === "monthly") return raw;
  return "daily";
}

function mapRecurringTask(row: RecurringTaskRow): RecurringTaskRule {
  return {
    id: row.id,
    title: row.title,
    cadence: mapCadence(row.cadence),
    weekdays: parseWeekdayArray(row.weekdays),
    monthDays: parseMonthDayArray(row.month_days),
    startTime: row.start_time ?? "",
    endTime: row.end_time ?? "",
    enabled: Boolean(row.enabled),
  };
}

function isoWeekdayOfDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const sun0 = dt.getUTCDay();
  return sun0 === 0 ? 7 : sun0;
}

function ruleMatchesDay(row: RecurringTaskRow, day: string): boolean {
  if (!row.enabled) return false;
  const createdDay = toDateKey(row.created_day);
  if (day < createdDay) return false;
  const iso = isoWeekdayOfDateKey(day);
  const cadence = mapCadence(row.cadence);
  if (cadence === "daily") return true;
  if (cadence === "weekdays") return iso >= 1 && iso <= 5;
  if (cadence === "monthly") {
    const dom = Number(day.slice(8, 10));
    return parseMonthDayArray(row.month_days).includes(dom);
  }
  return parseWeekdayArray(row.weekdays).includes(iso);
}

async function listRecurringTasks(
  ownerSub: string,
  stage: string,
): Promise<RecurringTaskRule[]> {
  const rows = await sql<RecurringTaskRow>(
    `select id::text, title, cadence, weekdays, month_days, start_time, end_time, enabled, created_day
     from recurring_tasks
     where owner_sub = $1 and stage = $2
     order by created_at asc`,
    [ownerSub, stage],
  );
  return rows.map(mapRecurringTask);
}

async function dayHasTaskTitle(
  ownerSub: string,
  stage: string,
  day: string,
  title: string,
): Promise<boolean> {
  const rows = await sql<{ n: number | string }>(
    `select count(*)::int as n
     from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date and title = $4`,
    [ownerSub, stage, day, title],
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

async function insertSimpleDayTask(
  ownerSub: string,
  stage: string,
  day: string,
  title: string,
  options?: {
    scheduledTime?: string;
    scheduledEndTime?: string;
    labelId?: string | null;
    autoLabelMap?: Map<string, string | null>;
  },
): Promise<void> {
  if (await dayHasTaskTitle(ownerSub, stage, day, title)) return;

  const maxRows = await sql<{ n: number | string }>(
    `select coalesce(max(sort_order), 0)::int as n
     from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const nextOrder = Number(maxRows[0]?.n ?? 0) + 1;
  const scheduledTime = normalizeHm(options?.scheduledTime);
  const rawEnd = scheduledTime ? normalizeHm(options?.scheduledEndTime) : "";
  const scheduledEndTime =
    rawEnd && rawEnd > scheduledTime ? rawEnd : "";
  const scheduledDate = scheduledTime ? day : null;
  const labelId =
    options?.labelId !== undefined
      ? options.labelId
      : options?.autoLabelMap
        ? labelIdForTaskTitle(options.autoLabelMap, title)
        : null;

  await sql(
    `insert into tasks (
       id, owner_sub, stage, day, title, time, status, category,
       due_date, scheduled_date, scheduled_time, scheduled_end_time, label_id, sort_order
     )
     values ($10::uuid, $1, $2, $3::date, $4, '', 'todo', 'work', null, $5::date, $6, $7, $8::uuid, $9)`,
    [
      ownerSub,
      stage,
      day,
      title,
      scheduledDate,
      scheduledTime,
      scheduledEndTime,
      labelId,
      nextOrder,
      crypto.randomUUID(),
    ],
  );
}

/**
 * - 출근한 근무일 → 옵카 자동
 * - 채널관리 있는 날 → 피드백 자동
 */
async function ensureAutoDeskTasks(
  ownerSub: string,
  stage: string,
  day: string,
  opts?: { workForm?: WorkForm | null; clockedIn?: boolean },
): Promise<void> {
  const workForm = opts?.workForm;
  const clockedIn = opts?.clockedIn ?? false;
  const autoLabelMap = await getAutoTaskLabelMap(ownerSub, stage);
  if (
    clockedIn &&
    workForm &&
    !isFullDayLeave(workForm)
  ) {
    await insertSimpleDayTask(ownerSub, stage, day, AUTO_TASK_OPTALK_TITLE, {
      autoLabelMap,
    });
  }

  if (await dayHasTaskTitle(ownerSub, stage, day, AUTO_TASK_CHANNEL_TITLE)) {
    await insertSimpleDayTask(ownerSub, stage, day, AUTO_TASK_FEEDBACK_TITLE, {
      autoLabelMap,
    });
  }
}

async function materializeRecurringTasksForDay(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<void> {
  const rows = await sql<RecurringTaskRow>(
    `select id::text, title, cadence, weekdays, month_days, start_time, end_time, enabled, created_day
     from recurring_tasks
     where owner_sub = $1 and stage = $2 and enabled = true
     order by created_at asc`,
    [ownerSub, stage],
  );
  const matching = rows.filter((r) => ruleMatchesDay(r, day));
  if (matching.length === 0) return;

  let nextOrder: number | null = null;
  for (const rule of matching) {
    const claimed = await sql<{ rule_id: string }>(
      `insert into recurring_task_materialized (rule_id, owner_sub, stage, day)
       values ($1::uuid, $2, $3, $4::date)
       on conflict (rule_id, day) do nothing
       returning rule_id::text`,
      [rule.id, ownerSub, stage, day],
    );
    if (claimed.length === 0) continue;

    if (nextOrder === null) {
      const maxRows = await sql<{ n: number | string }>(
        `select coalesce(max(sort_order), 0)::int as n
         from tasks
         where owner_sub = $1 and stage = $2 and day = $3::date`,
        [ownerSub, stage, day],
      );
      nextOrder = Number(maxRows[0]?.n ?? 0) + 1;
    } else {
      nextOrder += 1;
    }

    const startTime = normalizeHm(rule.start_time);
    const rawEnd = startTime ? normalizeHm(rule.end_time) : "";
    const endTime = rawEnd && rawEnd > startTime ? rawEnd : "";
    const scheduledDate = startTime ? day : null;

    await sql(
      `insert into tasks (
         id, owner_sub, stage, day, title, time, status, category,
         due_date, scheduled_date, scheduled_time, scheduled_end_time, sort_order
       )
       values ($9::uuid, $1, $2, $3::date, $4, '', 'todo', 'work', null, $5::date, $6, $7, $8)`,
      [
        ownerSub,
        stage,
        day,
        rule.title,
        scheduledDate,
        startTime,
        endTime,
        nextOrder,
        crypto.randomUUID(),
      ],
    );
  }
}

export async function addRecurringTask(
  ownerSub: string,
  stage: string,
  day: string,
  input: {
    title: string;
    cadence?: RecurringCadence;
    weekdays?: number[];
    monthDays?: number[];
    startTime?: string;
    endTime?: string;
  },
): Promise<DayLog> {
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new Error("title_required");
  const cadence = mapCadence(input.cadence);
  const weekdays =
    cadence === "weekly" ? parseWeekdayArray(input.weekdays ?? []) : [];
  const monthDays =
    cadence === "monthly" ? parseMonthDayArray(input.monthDays ?? []) : [];
  if (cadence === "weekly" && weekdays.length === 0) {
    throw new Error("weekdays_required");
  }
  if (cadence === "monthly" && monthDays.length === 0) {
    throw new Error("month_days_required");
  }
  const { startTime, endTime } = normalizeChecklistRange(
    input.startTime,
    input.endTime,
  );
  const createdDay = todayKeyKst();
  const pgWeekdays = `{${weekdays.join(",")}}`;
  const pgMonthDays = `{${monthDays.join(",")}}`;
  await sql(
    `insert into recurring_tasks (
       id, owner_sub, stage, title, cadence, weekdays, month_days, start_time, end_time, enabled, created_day
     )
     values ($1::uuid, $2, $3, $4, $5, $6::smallint[], $7::smallint[], $8, $9, true, $10::date)`,
    [
      crypto.randomUUID(),
      ownerSub,
      stage,
      title,
      cadence,
      pgWeekdays,
      pgMonthDays,
      startTime,
      endTime,
      createdDay,
    ],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function toggleRecurringTask(
  ownerSub: string,
  stage: string,
  day: string,
  ruleId: string,
  enabled: boolean,
): Promise<DayLog> {
  await sql(
    `update recurring_tasks
     set enabled = $4
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, ruleId, enabled],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function deleteRecurringTask(
  ownerSub: string,
  stage: string,
  day: string,
  ruleId: string,
): Promise<DayLog> {
  await sql(
    `delete from recurring_tasks
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, ruleId],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function activateChecklistItem(
  ownerSub: string,
  stage: string,
  day: string,
  templateId: string,
): Promise<DayLog | null> {
  const rows = await sql<ChecklistTemplateRow>(
    `select id::text, label, start_time, end_time
     from checklist_templates
     where owner_sub = $1 and stage = $2 and id = $3::uuid`,
    [ownerSub, stage, templateId],
  );
  const template = rows[0];
  if (!template) return null;
  await ensureDay(ownerSub, stage, day);
  const current = await sql<{ checklist: unknown }>(
    `select checklist from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const items = normalizeChecklistItems(current[0]?.checklist);
  if (!items.some((item) => item.templateId === templateId)) {
    items.push({
      id: crypto.randomUUID(),
      templateId,
      label: template.label,
      startTime: template.start_time ?? "",
      endTime: template.end_time ?? "",
    });
    await sql(
      `update day_logs set checklist = $4::jsonb
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, day, JSON.stringify(items)],
    );
  }
  return getDayLog(ownerSub, stage, day);
}

export async function deactivateChecklistItem(
  ownerSub: string,
  stage: string,
  day: string,
  itemId: string,
): Promise<DayLog | null> {
  await ensureDay(ownerSub, stage, day);
  const current = await sql<{ checklist: unknown }>(
    `select checklist from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const items = normalizeChecklistItems(current[0]?.checklist);
  const next = items.filter((item) => item.id !== itemId);
  if (next.length === items.length) return null;
  await sql(
    `update day_logs
     set checklist = $4::jsonb,
         routine_checks = coalesce(routine_checks, '{}'::jsonb) - $5::text
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day, JSON.stringify(next), checklistCheckKey(itemId)],
  );
  return getDayLog(ownerSub, stage, day);
}

function normalizeRoutineChecks(
  raw: Record<string, unknown> | null | undefined,
): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

/** 일정(캘린더 고정)·식사 블록 제외 — 수동 실행 블록만 풀(할일)로 되돌림 */
export async function resetManualPlanBlocks(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  await sql(
    `update tasks
     set plan_start_time = null,
         plan_lane_index = null,
         plan_blocks = null
     where owner_sub = $1
       and stage = $2
       and day = $3::date
       and status <> 'done'
       and title <> $4
       and not (
         scheduled_date = $3::date
         and scheduled_time is not null
         and btrim(scheduled_time) <> ''
       )
       and (
         plan_start_time is not null
         or plan_lane_index is not null
         or plan_blocks is not null
       )`,
    [ownerSub, stage, day, PLAN_MEAL_TASK_TITLE],
  );
  const mealRows = await sql<{ id: string }>(
    `select id::text from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date and title = $4`,
    [ownerSub, stage, day, PLAN_MEAL_TASK_TITLE],
  );
  const mealIds = new Set(mealRows.map((r) => r.id));
  const board = await loadPlanBoardRow(ownerSub, stage, day);
  if (board) {
    await savePlanBoardRow(ownerSub, stage, day, {
      v: 1,
      items: board.items.filter((i) => mealIds.has(i.taskId)),
    });
  }

  if (
    !(await planMealSkippedForDay(ownerSub, stage, day)) &&
    !(await planRunDeclinedForDay(ownerSub, stage, day)) &&
    isSchedulableWorkForm(
      (
        await sql<{ work_form: string | null }>(
          `select work_form from day_logs
           where owner_sub = $1 and stage = $2 and day = $3::date`,
          [ownerSub, stage, day],
        )
      )[0]?.work_form as WorkForm | null,
    )
  ) {
    await ensurePlanMealBlockTask(ownerSub, stage, day);
  }
  return getDayLog(ownerSub, stage, day);
}

export async function setRoutineChecks(
  ownerSub: string,
  stage: string,
  day: string,
  updates: Record<string, boolean>,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  await sql(
    `update day_logs
     set routine_checks = coalesce(routine_checks, '{}'::jsonb) || $4::jsonb
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day, JSON.stringify(updates)],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function setWorkForm(
  ownerSub: string,
  stage: string,
  day: string,
  workForm: WorkForm,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  await sql(
    `update day_logs
     set work_form = $4
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day, workForm],
  );
  await ensurePlanMealInPoolIfNeeded(ownerSub, stage, day, workForm);
  return getDayLog(ownerSub, stage, day);
}

function parseKstClockInIso(day: string, clockInTime?: string | null): string | null {
  if (!clockInTime) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(clockInTime.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${day}T${m[1]}:${m[2]}:00+09:00`;
}

export async function clockIn(
  ownerSub: string,
  stage: string,
  day: string,
  workForm?: WorkForm,
  leaveSlot?: LeaveSlot | null,
  opts?: { workNote?: string; clockInTime?: string },
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  if (workForm) {
    await setWorkForm(ownerSub, stage, day, workForm);
  }
  const existing = await getDayLog(ownerSub, stage, day);
  if (existing.clockInAt) return existing;

  const message = pickRandom(CLOCK_IN_MESSAGES);
  const workNote = (opts?.workNote ?? "").trim().slice(0, 80);
  const customIso = parseKstClockInIso(day, opts?.clockInTime);
  if (customIso) {
    await sql(
      `update day_logs
       set clock_in_at = $6::timestamptz,
           clock_in_message = $4,
           leave_slot = $5,
           work_note = $7
       where owner_sub = $1 and stage = $2 and day = $3::date
         and clock_in_at is null`,
      [ownerSub, stage, day, message, leaveSlot ?? null, customIso, workNote],
    );
  } else {
    await sql(
      `update day_logs
       set clock_in_at = now(),
           clock_in_message = $4,
           leave_slot = $5,
           work_note = $6
       where owner_sub = $1 and stage = $2 and day = $3::date
         and clock_in_at is null`,
      [ownerSub, stage, day, message, leaveSlot ?? null, workNote],
    );
  }

  const after = await getDayLog(ownerSub, stage, day);
  // getDayLog already ensures 옵카/피드백; keep explicit for clock-in path clarity
  return after;
}

export async function clockOut(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  const current = await getDayLog(ownerSub, stage, day);
  if (!current.clockInAt) {
    throw new Error("먼저 출근해주세요.");
  }
  if (current.clockOutAt) return current;

  const summary = buildClockOutSummary(current.tasks);
  const message = pickRandom(CLOCK_OUT_MESSAGES);
  await sql(
    `update day_logs
     set clock_out_at = now(),
         clock_out_message = $4,
         clock_out_summary = $5
     where owner_sub = $1 and stage = $2 and day = $3::date
       and clock_out_at is null`,
    [ownerSub, stage, day, message, summary],
  );
  return getDayLog(ownerSub, stage, day);
}

/** Clear clock-in/out so user can pick work form again. Keeps tasks & learnings. */
export async function resetClock(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  await sql(
    `update day_logs
     set clock_in_at = null,
         clock_in_message = null,
         clock_out_at = null,
         clock_out_message = null,
         clock_out_summary = null,
         leave_slot = null,
         work_note = ''
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function addLearned(
  ownerSub: string,
  stage: string,
  day: string,
  body: string,
): Promise<DayLog> {
  const trimmed = body.trim();
  if (!trimmed) throw new Error("배운 내용을 적어 주세요.");
  await ensureDay(ownerSub, stage, day);
  const tip = await polishTip(trimmed);
  await sql(
    `insert into learnings (id, owner_sub, stage, day, body, tip)
     values ($6::uuid, $1, $2, $3::date, $4, $5)`,
    [ownerSub, stage, day, trimmed, tip, crypto.randomUUID()],
  );
  // 하위 호환: day_logs.learned에도 이어 붙임
  await sql(
    `update day_logs
     set learned = case
       when trim(learned) = '' then $4
       else learned || E'\\n' || $4
     end
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day, trimmed],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function deleteLearned(
  ownerSub: string,
  stage: string,
  learningId: string,
): Promise<DayLog | null> {
  const rows = await sql<{ day: string }>(
    `delete from learnings
     where id = $3::uuid and owner_sub = $1 and stage = $2
     returning day::text`,
    [ownerSub, stage, learningId],
  );
  const day = rows[0]?.day;
  if (!day) return null;

  const remaining = await listLearnings(ownerSub, stage, day);
  await sql(
    `update day_logs
     set learned = $4
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day, remaining.map((l) => l.body).join("\n")],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function addTask(
  ownerSub: string,
  stage: string,
  day: string,
  title: string,
  time: string,
  options?: {
    category?: TaskCategory;
    dueDate?: string | null;
    scheduledDate?: string | null;
    scheduledTime?: string | null;
    scheduledEndTime?: string | null;
    linkMemo?: string | null;
    labelId?: string | null;
  },
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  // 오늘 할 일은 업무만 사용
  const category: TaskCategory = "work";
  const dueRaw = options?.dueDate?.trim() ?? "";
  const dueDate =
    dueRaw && /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? dueRaw : null;
  // 마감 시각은 마감일이 있을 때만 저장
  const dueTime = dueDate ? normalizeHm(time) : "";

  const schedRaw = options?.scheduledDate?.trim() ?? "";
  const scheduledDate =
    schedRaw && /^\d{4}-\d{2}-\d{2}$/.test(schedRaw) ? schedRaw : null;
  const scheduledTime = scheduledDate ? normalizeHm(options?.scheduledTime) : "";
  const rawSchedEnd =
    scheduledDate && scheduledTime ? normalizeHm(options?.scheduledEndTime) : "";
  const scheduledEndTime =
    rawSchedEnd && rawSchedEnd !== scheduledTime ? rawSchedEnd : "";
  const linkMemo = normalizeLinkMemo(options?.linkMemo);
  const labelRaw = options?.labelId?.trim() ?? "";
  const labelId =
    labelRaw && /^[0-9a-f-]{36}$/i.test(labelRaw) ? labelRaw : null;

  // 마감일 없이 다른 날 일시(회의·미팅 등)만 잡으면 해당 날짜 소속으로 저장
  const taskDay = !dueDate && scheduledDate ? scheduledDate : day;
  if (taskDay !== day) {
    await ensureDay(ownerSub, stage, taskDay);
  }

  const newTimeKey = taskTimeKey(
    {
      scheduledDate,
      scheduledTime,
      dueDate,
      time: dueTime,
    },
    taskDay,
  );
  const openPeers = await sql<{
    sort_order: number | string;
    scheduled_date: string | Date | null;
    scheduled_time: string | null;
    due_date: string | Date | null;
    time: string | null;
  }>(
    `select sort_order, scheduled_date, scheduled_time, due_date, time
     from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date and status <> 'done'
     order by sort_order asc, created_at asc`,
    [ownerSub, stage, taskDay],
  );
  const peerKeys = openPeers.map((row) => ({
    sortOrder: Number(row.sort_order ?? 0),
    timeKey: taskTimeKey(
      {
        scheduledDate: row.scheduled_date
          ? String(row.scheduled_date).slice(0, 10)
          : null,
        scheduledTime: row.scheduled_time,
        dueDate: row.due_date ? String(row.due_date).slice(0, 10) : null,
        time: row.time,
      },
      taskDay,
    ),
  }));
  const insertAt = findTimeInsertIndex(peerKeys, newTimeKey);
  let nextOrder: number;
  if (insertAt >= peerKeys.length) {
    const maxRows = await sql<{ n: number | string }>(
      `select coalesce(max(sort_order), 0)::int as n
       from tasks
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, taskDay],
    );
    nextOrder = Number(maxRows[0]?.n ?? 0) + 1;
  } else {
    nextOrder = peerKeys[insertAt]!.sortOrder;
    await sql(
      `update tasks
       set sort_order = sort_order + 1
       where owner_sub = $1 and stage = $2 and day = $3::date
         and sort_order >= $4`,
      [ownerSub, stage, taskDay, nextOrder],
    );
  }
  await sql(
    `insert into tasks (
       id, owner_sub, stage, day, title, time, status, category,
       due_date, scheduled_date, scheduled_time, scheduled_end_time, link_memo, label_id, sort_order
     )
     values ($14::uuid, $1, $2, $3::date, $4, $5, 'todo', $6, $7::date, $8::date, $9, $10, $11, $12::uuid, $13)`,
    [
      ownerSub,
      stage,
      taskDay,
      title.trim(),
      dueTime,
      category,
      dueDate,
      scheduledDate,
      scheduledTime,
      scheduledEndTime,
      linkMemo,
      labelId,
      nextOrder,
      crypto.randomUUID(),
    ],
  );
  return getDayLog(ownerSub, stage, day);
}

export type BatchTaskInput = {
  targetDay?: string;
  title: string;
  scheduledTime?: string | null;
  scheduledEndTime?: string | null;
};

/** 자주 하는 일 묶음 / 주간 일괄 등록 — 여러 날짜·항목을 한 번에 tasks로 생성 */
export async function addTasksBatch(
  ownerSub: string,
  stage: string,
  viewDay: string,
  items: BatchTaskInput[],
): Promise<DayLog> {
  if (items.length === 0 || items.length > 31) {
    throw new Error("invalid_batch_items");
  }
  await ensureDay(ownerSub, stage, viewDay);

  const autoLabelMap = await getAutoTaskLabelMap(ownerSub, stage);
  const ensuredDays = new Set<string>([viewDay]);
  const nextOrderByDay = new Map<string, number>();

  for (const raw of items) {
    const title = raw.title.trim().slice(0, 120);
    if (!title) continue;
    const targetRaw = raw.targetDay?.trim() ?? "";
    const targetDay =
      targetRaw && /^\d{4}-\d{2}-\d{2}$/.test(targetRaw) ? targetRaw : viewDay;

    if (!ensuredDays.has(targetDay)) {
      await ensureDay(ownerSub, stage, targetDay);
      ensuredDays.add(targetDay);
    }

    let nextOrder = nextOrderByDay.get(targetDay);
    if (nextOrder === undefined) {
      const maxRows = await sql<{ n: number | string }>(
        `select coalesce(max(sort_order), 0)::int as n
         from tasks
         where owner_sub = $1 and stage = $2 and day = $3::date`,
        [ownerSub, stage, targetDay],
      );
      nextOrder = Number(maxRows[0]?.n ?? 0) + 1;
    }
    nextOrderByDay.set(targetDay, nextOrder + 1);

    const scheduledTime = normalizeHm(raw.scheduledTime);
    const rawEnd = scheduledTime ? normalizeHm(raw.scheduledEndTime) : "";
    const scheduledEndTime =
      rawEnd && rawEnd > scheduledTime ? rawEnd : "";
    const scheduledDate = scheduledTime ? targetDay : null;

    const batchLabelId = labelIdForTaskTitle(autoLabelMap, title);

    await sql(
      `insert into tasks (
         id, owner_sub, stage, day, title, time, status, category,
         due_date, scheduled_date, scheduled_time, scheduled_end_time, label_id, sort_order
       )
       values ($10::uuid, $1, $2, $3::date, $4, '', 'todo', 'work', null, $5::date, $6, $7, $8::uuid, $9)`,
      [
        ownerSub,
        stage,
        targetDay,
        title,
        scheduledDate,
        scheduledTime,
        scheduledEndTime,
        batchLabelId,
        nextOrder,
        crypto.randomUUID(),
      ],
    );

    if (title === AUTO_TASK_CHANNEL_TITLE) {
      await insertSimpleDayTask(
        ownerSub,
        stage,
        targetDay,
        AUTO_TASK_FEEDBACK_TITLE,
        { autoLabelMap },
      );
      const afterFeedback = nextOrderByDay.get(targetDay) ?? nextOrder + 1;
      nextOrderByDay.set(targetDay, afterFeedback + 1);
    }
  }

  return getDayLog(ownerSub, stage, viewDay);
}

/** 같은 날짜 할 일 순서를 ids 배열 순으로 저장 */
export async function reorderTasks(
  ownerSub: string,
  stage: string,
  day: string,
  orderedIds: string[],
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  let order = 1;
  for (const id of orderedIds) {
    if (!id) continue;
    await sql(
      `update tasks
       set sort_order = $4
       where id = $3::uuid
         and owner_sub = $1
         and stage = $2`,
      [ownerSub, stage, id, order],
    );
    order += 1;
  }
  return getDayLog(ownerSub, stage, day);
}

/** 미니캘린더 드래그로 할 일 날짜 이동 (마감/일시/소속일 자연스럽게 갱신) */
export async function moveTaskDate(
  ownerSub: string,
  stage: string,
  taskId: string,
  targetDate: string,
  options?: { fromDate?: string | null; viewDate?: string | null },
): Promise<DayLog | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    throw new Error("invalid_target_date");
  }
  const rows = await sql<{
    day: string | Date;
    due_date: string | Date | null;
    scheduled_date: string | Date | null;
  }>(
    `select day, due_date, scheduled_date
     from tasks
     where id = $3::uuid and owner_sub = $1 and stage = $2`,
    [ownerSub, stage, taskId],
  );
  const current = rows[0];
  if (!current) return null;

  const oldDay = toDateKey(current.day);
  const oldDue = current.due_date ? toDateKey(current.due_date) : null;
  const oldSched = current.scheduled_date
    ? toDateKey(current.scheduled_date)
    : null;
  const fromDate = options?.fromDate ?? null;

  let nextDay = oldDay;
  let nextDue = oldDue;
  let nextSched = oldSched;

  if (oldSched && oldDue) {
    if (fromDate && fromDate === oldDue && fromDate !== oldSched) {
      nextDue = targetDate;
    } else {
      nextSched = targetDate;
      if (oldDue === oldSched || (nextDue && nextDue < targetDate)) {
        nextDue = targetDate;
      }
    }
    if (oldDay === oldSched || oldDay === oldDue || (fromDate && oldDay === fromDate)) {
      nextDay = targetDate;
    }
  } else if (oldSched) {
    nextSched = targetDate;
    if (oldDay === oldSched || (fromDate && oldDay === fromDate)) {
      nextDay = targetDate;
    }
  } else if (oldDue) {
    nextDue = targetDate;
    if (oldDay === oldDue || (fromDate && oldDay === fromDate)) {
      nextDay = targetDate;
    }
  } else {
    nextDay = targetDate;
  }

  await ensureDay(ownerSub, stage, nextDay);
  await sql(
    `update tasks
     set day = $4::date,
         due_date = $5::date,
         scheduled_date = $6::date
     where id = $3::uuid and owner_sub = $1 and stage = $2`,
    [ownerSub, stage, taskId, nextDay, nextDue, nextSched],
  );

  const viewDate =
    options?.viewDate && /^\d{4}-\d{2}-\d{2}$/.test(options.viewDate)
      ? options.viewDate
      : targetDate;
  return getDayLog(ownerSub, stage, viewDate);
}

/** 할 일 인라인 수정 (제목·일시·마감·고정·중요도) */
export async function updateTask(
  ownerSub: string,
  stage: string,
  taskId: string,
  patch: {
    title?: string;
    dueDate?: string | null;
    time?: string;
    scheduledDate?: string | null;
    scheduledTime?: string;
    scheduledEndTime?: string;
    pinned?: boolean;
    priority?: TaskPriority;
    linkMemo?: string;
    labelId?: string | null;
    listRank?: number | null;
    planBlocks?: number | null;
    planStartTime?: string | null;
    planLaneIndex?: number | null;
  },
  viewDate?: string | null,
): Promise<DayLog | null> {
  const existingRows = await sql<TaskRow>(
    `select ${TASK_SELECT}
     from tasks
     where id = $3::uuid and owner_sub = $1 and stage = $2`,
    [ownerSub, stage, taskId],
  );
  const current = existingRows[0];
  if (!current) return null;

  const nextTitle =
    patch.title !== undefined ? patch.title.trim() : current.title;
  if (!nextTitle) throw new Error("title_required");

  const nextDue =
    patch.dueDate !== undefined
      ? patch.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.dueDate.trim())
        ? patch.dueDate.trim()
        : null
      : current.due_date
        ? toDateKey(current.due_date)
        : null;
  const nextDueTime = nextDue
    ? patch.time !== undefined
      ? normalizeHm(patch.time)
      : normalizeHm(current.time)
    : "";

  const nextSched =
    patch.scheduledDate !== undefined
      ? patch.scheduledDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(patch.scheduledDate.trim())
        ? patch.scheduledDate.trim()
        : null
      : current.scheduled_date
        ? toDateKey(current.scheduled_date)
        : null;
  const nextSchedTime = nextSched
    ? patch.scheduledTime !== undefined
      ? normalizeHm(patch.scheduledTime)
      : normalizeHm(current.scheduled_time)
    : "";
  const rawNextSchedEnd =
    nextSched && nextSchedTime
      ? patch.scheduledEndTime !== undefined
        ? normalizeHm(patch.scheduledEndTime)
        : normalizeHm(current.scheduled_end_time)
      : "";
  const nextSchedEndTime =
    rawNextSchedEnd && rawNextSchedEnd !== nextSchedTime ? rawNextSchedEnd : "";

  const nextPinned =
    patch.pinned !== undefined ? Boolean(patch.pinned) : Boolean(current.pinned);
  const nextPriority =
    patch.priority !== undefined
      ? mapPriority(patch.priority)
      : mapPriority(current.priority);
  const nextLinkMemo =
    patch.linkMemo !== undefined
      ? normalizeLinkMemo(patch.linkMemo)
      : current.link_memo ?? "";
  const nextLabelId =
    patch.labelId !== undefined
      ? patch.labelId && /^[0-9a-f-]{36}$/i.test(patch.labelId.trim())
        ? patch.labelId.trim()
        : null
      : current.label_id
        ? String(current.label_id)
        : null;
  const nextListRank =
    patch.listRank !== undefined
      ? patch.listRank == null || patch.listRank < 1
        ? null
        : Math.min(99, Math.floor(patch.listRank))
      : current.list_rank == null || current.list_rank === ""
        ? null
        : Number(current.list_rank);
  const nextPlanBlocks =
    patch.planBlocks !== undefined
      ? patch.planBlocks == null || patch.planBlocks < 0.5
        ? null
        : Math.min(24, Math.round(patch.planBlocks * 2) / 2)
      : current.plan_blocks == null || current.plan_blocks === ""
        ? null
        : Number(current.plan_blocks);
  const nextPlanStart =
    patch.planStartTime !== undefined
      ? patch.planStartTime
        ? normalizeHm(patch.planStartTime)
        : null
      : current.plan_start_time
        ? normalizeHm(current.plan_start_time)
        : null;
  const nextPlanLane =
    patch.planLaneIndex !== undefined
      ? patch.planLaneIndex == null
        ? null
        : Math.min(1, Math.max(0, Math.floor(patch.planLaneIndex)))
      : current.plan_lane_index == null || current.plan_lane_index === ""
        ? null
        : Math.min(1, Math.max(0, Number(current.plan_lane_index)));

  const currentDay = toDateKey(current.day);
  const nextDay = !nextDue && nextSched ? nextSched : currentDay;
  if (nextDay !== currentDay) {
    await ensureDay(ownerSub, stage, nextDay);
  }

  await sql(
    `update tasks
     set title = $4,
         due_date = $5::date,
         time = $6,
         scheduled_date = $7::date,
         scheduled_time = $8,
         scheduled_end_time = $9,
         pinned = $10,
         priority = $11,
         day = $12::date,
         link_memo = $13,
         label_id = $14::uuid,
         list_rank = $15,
         plan_blocks = $16,
         plan_start_time = $17,
         plan_lane_index = $18
     where id = $3::uuid and owner_sub = $1 and stage = $2`,
    [
      ownerSub,
      stage,
      taskId,
      nextTitle,
      nextDue,
      nextDueTime,
      nextSched,
      nextSchedTime,
      nextSchedEndTime,
      nextPinned,
      nextPriority,
      nextDay,
      nextLinkMemo,
      nextLabelId,
      nextListRank,
      nextPlanBlocks,
      nextPlanStart,
      nextPlanLane,
    ],
  );

  if (
    current.title === PLAN_MEAL_TASK_TITLE &&
    nextPlanStart &&
    patch.planStartTime
  ) {
    await sql(
      `update day_logs
       set plan_meal_skipped = false
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, currentDay],
    );
  }

  if (
    patch.planStartTime !== undefined ||
    patch.planBlocks !== undefined ||
    patch.planLaneIndex !== undefined
  ) {
    const wfRows = await sql<{ work_form: string | null }>(
      `select work_form from day_logs
       where owner_sub = $1 and stage = $2 and day = $3::date`,
      [ownerSub, stage, currentDay],
    );
    const wf = (wfRows[0]?.work_form as WorkForm | null) ?? null;
    const dayStart = dayTimelineStartHm(wf, currentDay);
    let board =
      (await loadPlanBoardRow(ownerSub, stage, currentDay)) ?? emptyPlanBoard();
    if (!nextPlanStart || !nextPlanBlocks) {
      board = removePlanBoardItem(board, taskId);
    } else {
      board = upsertPlanBoardItem(board, {
        taskId,
        startSlot: hmToStartSlot(nextPlanStart, dayStart),
        blocks: nextPlanBlocks,
        lane:
          nextPlanLane === 0 || nextPlanLane === 1 ? nextPlanLane : undefined,
      });
    }
    await savePlanBoardRow(ownerSub, stage, currentDay, board);
  }

  const target =
    viewDate && /^\d{4}-\d{2}-\d{2}$/.test(viewDate) ? viewDate : nextDay;
  return getDayLog(ownerSub, stage, target);
}

/** 퇴근 시 미완료 업무를 다음 날로 이월 */
export async function rolloverOpenTasks(
  ownerSub: string,
  stage: string,
  fromDay: string,
  toDay: string,
): Promise<number> {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(fromDay) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(toDay)
  ) {
    return 0;
  }
  await ensureDay(ownerSub, stage, toDay);
  const rows = await sql<{ id: string }>(
    `update tasks
     set day = case
                 when day = $3::date
                      and not (due_date is null and scheduled_date is not null and scheduled_date <> $3::date)
                   then $4::date
                 else day
               end,
         due_date = case when due_date = $3::date then $4::date else due_date end,
         scheduled_date = case when scheduled_date = $3::date then $4::date else scheduled_date end
     where owner_sub = $1
       and stage = $2
       and status <> 'done'
       and (
         (day = $3::date and not (due_date is null and scheduled_date is not null and scheduled_date <> $3::date))
         or due_date = $3::date
         or scheduled_date = $3::date
       )
     returning id::text`,
    [ownerSub, stage, fromDay, toDay],
  );
  return rows.length;
}

/** 퇴근 시 오늘 남은 미완료 업무 일괄 완료 처리 */
export async function completeOpenTasks(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<number> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 0;
  const rows = await sql<{ id: string }>(
    `update tasks
     set status = 'done'
     where owner_sub = $1
       and stage = $2
       and status <> 'done'
       and (
         (day = $3::date and not (due_date is null and scheduled_date is not null and scheduled_date <> $3::date))
         or due_date = $3::date
         or scheduled_date = $3::date
       )
     returning id::text`,
    [ownerSub, stage, day],
  );
  return rows.length;
}

/** 할 일 + Tips 통합 검색 */
export async function searchWorkspace(
  ownerSub: string,
  stage: string,
  query: string,
): Promise<{ tasks: Task[]; tips: Tip[] }> {
  const q = query.trim().slice(0, 80);
  if (!q) return { tasks: [], tips: [] };
  const pattern = `%${q}%`;

  const [taskRows, tipRows] = await Promise.all([
    sql<TaskRow>(
      `select ${TASK_SELECT}
       from tasks
       where owner_sub = $1
         and stage = $2
         and title ilike $3
       order by day desc, sort_order asc, created_at desc
       limit 40`,
      [ownerSub, stage, pattern],
    ),
    sql<{
      id: string;
      day: string;
      tip: string;
      body: string;
    }>(
      `select id::text, day::text as day, tip, body
       from learnings
       where owner_sub = $1
         and stage = $2
         and (body ilike $3 or tip ilike $3)
       order by day desc, created_at desc
       limit 40`,
      [ownerSub, stage, pattern],
    ),
  ]);

  return {
    tasks: taskRows.map(mapTask),
    tips: tipRows.map((row) => ({
      id: row.id,
      date: toDateKey(row.day),
      tip: row.tip,
      body: row.body,
    })),
  };
}

/** 주간(기간) 완료·진행 업무 및 Tips 리포트 */
export async function getWeeklyReport(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<{
  from: string;
  to: string;
  completedTasks: Task[];
  openTasks: Task[];
  tips: Tip[];
}> {
  const [taskRows, tipRows] = await Promise.all([
    sql<TaskRow>(
      `select ${TASK_SELECT}
       from tasks
       where owner_sub = $1
         and stage = $2
         and (
           (day >= $3::date and day <= $4::date)
           or (due_date >= $3::date and due_date <= $4::date)
           or (scheduled_date >= $3::date and scheduled_date <= $4::date)
         )
       order by day asc, sort_order asc, created_at asc`,
      [ownerSub, stage, from, to],
    ),
    sql<{
      id: string;
      day: string;
      tip: string;
      body: string;
    }>(
      `select id::text, day::text as day, tip, body
       from learnings
       where owner_sub = $1
         and stage = $2
         and day >= $3::date
         and day <= $4::date
       order by day asc, created_at asc`,
      [ownerSub, stage, from, to],
    ),
  ]);

  const tasks = taskRows.map(mapTask);
  return {
    from,
    to,
    completedTasks: tasks.filter((t) => t.status === "done"),
    openTasks: tasks.filter((t) => t.status !== "done"),
    tips: tipRows.map((row) => ({
      id: row.id,
      date: toDateKey(row.day),
      tip: row.tip,
      body: row.body,
    })),
  };
}

export async function updateTaskStatus(
  ownerSub: string,
  stage: string,
  taskId: string,
  status: TaskStatus,
  viewDate?: string | null,
): Promise<DayLog | null> {
  const rows = await sql<{ day: string }>(
    `update tasks
     set status = $4
     where id = $3::uuid and owner_sub = $1 and stage = $2
     returning day::text`,
    [ownerSub, stage, taskId, status],
  );
  const day = rows[0]?.day;
  if (!day) return null;
  const target =
    viewDate && /^\d{4}-\d{2}-\d{2}$/.test(viewDate) ? viewDate : day;
  return getDayLog(ownerSub, stage, target);
}

export async function deleteTask(
  ownerSub: string,
  stage: string,
  taskId: string,
  viewDate?: string | null,
): Promise<DayLog | null> {
  const rows = await sql<{ day: string }>(
    `delete from tasks
     where id = $3::uuid and owner_sub = $1 and stage = $2
     returning day::text`,
    [ownerSub, stage, taskId],
  );
  const day = rows[0]?.day;
  if (!day) return null;
  const target =
    viewDate && /^\d{4}-\d{2}-\d{2}$/.test(viewDate) ? viewDate : day;
  return getDayLog(ownerSub, stage, target);
}

export async function listCalendar(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<CalendarDay[]> {
  const rows = await sql<{
    day: string;
    task_count: number | string;
    done_count: number | string;
    due_open_count: number | string;
    learning_count: number | string;
    clock_in_at: string | Date | null;
    clock_out_at: string | Date | null;
  }>(
    `select d.day::text as day,
            (
              select count(*)::int from tasks t
              where t.owner_sub = d.owner_sub
                and t.stage = d.stage
                and t.day = d.day
                and not (
                  t.due_date is null
                  and t.scheduled_date is not null
                  and t.scheduled_date <> d.day
                )
            ) as task_count,
            (
              select count(*)::int from tasks t
              where t.owner_sub = d.owner_sub
                and t.stage = d.stage
                and t.day = d.day
                and t.status = 'done'
                and not (
                  t.due_date is null
                  and t.scheduled_date is not null
                  and t.scheduled_date <> d.day
                )
            ) as done_count,
            (
              select count(*)::int from tasks t
              where t.owner_sub = d.owner_sub
                and t.stage = d.stage
                and t.due_date = d.day
                and t.status <> 'done'
            ) as due_open_count,
            (
              select count(*)::int from learnings l
              where l.owner_sub = d.owner_sub
                and l.stage = d.stage
                and l.day = d.day
            ) as learning_count,
            d.clock_in_at,
            d.clock_out_at
     from day_logs d
     where d.owner_sub = $1
       and d.stage = $2
       and d.day >= $3::date
       and d.day <= $4::date
     order by d.day asc`,
    [ownerSub, stage, from, to],
  );

  // due_date만 있고 day_logs가 없는 날짜도 마감 점으로 보이게 보강
  const dueOnly = await sql<{
    due_date: string;
    due_open_count: number | string;
  }>(
    `select due_date::text as due_date,
            count(*)::int as due_open_count
     from tasks
     where owner_sub = $1
       and stage = $2
       and status <> 'done'
       and due_date is not null
       and due_date >= $3::date
       and due_date <= $4::date
     group by due_date`,
    [ownerSub, stage, from, to],
  );
  const dueMap = new Map(
    dueOnly.map((r) => [toDateKey(r.due_date), Number(r.due_open_count)]),
  );

  const schedOnly = await sql<{
    scheduled_date: string;
    scheduled_open_count: number | string;
  }>(
    `select scheduled_date::text as scheduled_date,
            count(*)::int as scheduled_open_count
     from tasks
     where owner_sub = $1
       and stage = $2
       and status <> 'done'
       and scheduled_date is not null
       and scheduled_date >= $3::date
       and scheduled_date <= $4::date
     group by scheduled_date`,
    [ownerSub, stage, from, to],
  );
  const schedMap = new Map(
    schedOnly.map((r) => [
      toDateKey(r.scheduled_date),
      Number(r.scheduled_open_count),
    ]),
  );

  const byDay = new Map(
    rows.map((row) => {
      const date = toDateKey(row.day);
      return [
        date,
        {
          date,
          taskCount: Number(row.task_count),
          doneCount: Number(row.done_count),
          dueOpenCount: Math.max(
            Number(row.due_open_count),
            dueMap.get(date) ?? 0,
          ),
          scheduledOpenCount: schedMap.get(date) ?? 0,
          hasLearned: Number(row.learning_count) > 0,
          clockedIn: Boolean(row.clock_in_at),
          clockedOut: Boolean(row.clock_out_at),
        } satisfies CalendarDay,
      ];
    }),
  );

  for (const [date, count] of dueMap) {
    if (byDay.has(date)) continue;
    byDay.set(date, {
      date,
      taskCount: 0,
      doneCount: 0,
      dueOpenCount: count,
      scheduledOpenCount: schedMap.get(date) ?? 0,
      hasLearned: false,
      clockedIn: false,
      clockedOut: false,
    });
  }

  for (const [date, count] of schedMap) {
    const existing = byDay.get(date);
    if (existing) {
      existing.scheduledOpenCount = Math.max(
        existing.scheduledOpenCount ?? 0,
        count,
      );
      continue;
    }
    byDay.set(date, {
      date,
      taskCount: 0,
      doneCount: 0,
      dueOpenCount: 0,
      scheduledOpenCount: count,
      hasLearned: false,
      clockedIn: false,
      clockedOut: false,
    });
  }

  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** 월별 실제 출퇴근 기록 (clock_in_at / clock_out_at 이 있는 날만) */
export async function listDayClockLogs(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<DayClockLog[]> {
  const rows = await sql<{
    day: string | Date;
    work_form: string | null;
    clock_in_at: string | Date | null;
    clock_out_at: string | Date | null;
  }>(
    `select day::text as day, work_form, clock_in_at, clock_out_at
     from day_logs
     where owner_sub = $1
       and stage = $2
       and day >= $3::date
       and day <= $4::date
       and (clock_in_at is not null or clock_out_at is not null)
     order by day asc`,
    [ownerSub, stage, from, to],
  );
  return rows.map((row) => ({
    date: toDateKey(row.day),
    workForm: (row.work_form as WorkForm | null) ?? "day_office",
    clockInAt: toIso(row.clock_in_at),
    clockOutAt: toIso(row.clock_out_at),
  }));
}

export async function listTips(
  ownerSub: string,
  stage: string,
): Promise<Tip[]> {
  const rows = await sql<{
    id: string;
    day: string;
    tip: string;
    body: string;
  }>(
    `select id::text, day::text as day, tip, body
     from learnings
     where owner_sub = $1 and stage = $2
     order by day desc, created_at desc`,
    [ownerSub, stage],
  );
  return rows.map((row) => ({
    id: row.id,
    date: toDateKey(row.day),
    tip: row.tip || row.body,
    body: row.body,
  }));
}
