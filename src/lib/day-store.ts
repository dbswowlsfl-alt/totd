import { sql } from "@/lib/db";
import { polishTip } from "@/lib/polish-tip";
import { buildClockOutSummary } from "@/lib/time";
import { pickRandom, CLOCK_IN_MESSAGES, CLOCK_OUT_MESSAGES } from "@/lib/messages";
import type {
  CalendarDay,
  DayLog,
  Learning,
  LeaveSlot,
  Task,
  TaskStatus,
  Tip,
  WorkForm,
} from "@/lib/types";

type DayRow = {
  day: string;
  work_form: string | null;
  leave_slot: string | null;
  clock_in_at: string | Date | null;
  clock_in_message: string | null;
  clock_out_at: string | Date | null;
  clock_out_message: string | null;
  clock_out_summary: string | null;
  learned: string;
};

type TaskRow = {
  id: string;
  title: string;
  time: string;
  status: string;
  created_at: string | Date;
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

function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    time: row.time ?? "",
    status: (row.status as TaskStatus) || "todo",
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.getTime()
        : new Date(row.created_at).getTime(),
  };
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

export async function getDayLog(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  const days = await sql<DayRow>(
    `select day::text, work_form, leave_slot, clock_in_at, clock_in_message,
            clock_out_at, clock_out_message, clock_out_summary, learned
     from day_logs
     where owner_sub = $1 and stage = $2 and day = $3::date`,
    [ownerSub, stage, day],
  );
  const row = days[0];
  await migrateLegacyLearned(ownerSub, stage, day, row?.learned ?? "");

  const tasks = await sql<TaskRow>(
    `select id::text, title, time, status, created_at
     from tasks
     where owner_sub = $1 and stage = $2 and day = $3::date
     order by created_at asc`,
    [ownerSub, stage, day],
  );
  const learnings = await listLearnings(ownerSub, stage, day);
  const slot = row?.leave_slot;
  return {
    date: day,
    workForm: (row?.work_form as WorkForm) || "day_office",
    leaveSlot: slot === "am" || slot === "pm" ? slot : null,
    clockInAt: toIso(row?.clock_in_at ?? null),
    clockInMessage: row?.clock_in_message ?? null,
    clockOutAt: toIso(row?.clock_out_at ?? null),
    clockOutMessage: row?.clock_out_message ?? null,
    clockOutSummary: row?.clock_out_summary ?? null,
    learned: learnings.map((l) => l.body).join("\n"),
    learnings,
    tasks: tasks.map(mapTask),
  };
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
  return getDayLog(ownerSub, stage, day);
}

export async function clockIn(
  ownerSub: string,
  stage: string,
  day: string,
  workForm?: WorkForm,
  leaveSlot?: LeaveSlot | null,
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  if (workForm) {
    await setWorkForm(ownerSub, stage, day, workForm);
  }
  const existing = await getDayLog(ownerSub, stage, day);
  if (existing.clockInAt) return existing;

  const message = pickRandom(CLOCK_IN_MESSAGES);
  await sql(
    `update day_logs
     set clock_in_at = now(),
         clock_in_message = $4,
         leave_slot = $5
     where owner_sub = $1 and stage = $2 and day = $3::date
       and clock_in_at is null`,
    [ownerSub, stage, day, message, leaveSlot ?? null],
  );
  return getDayLog(ownerSub, stage, day);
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
         leave_slot = null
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
): Promise<DayLog> {
  await ensureDay(ownerSub, stage, day);
  await sql(
    `insert into tasks (id, owner_sub, stage, day, title, time, status)
     values ($6::uuid, $1, $2, $3::date, $4, $5, 'todo')`,
    [ownerSub, stage, day, title.trim(), time, crypto.randomUUID()],
  );
  return getDayLog(ownerSub, stage, day);
}

export async function updateTaskStatus(
  ownerSub: string,
  stage: string,
  taskId: string,
  status: TaskStatus,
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
  return getDayLog(ownerSub, stage, day);
}

export async function deleteTask(
  ownerSub: string,
  stage: string,
  taskId: string,
): Promise<DayLog | null> {
  const rows = await sql<{ day: string }>(
    `delete from tasks
     where id = $3::uuid and owner_sub = $1 and stage = $2
     returning day::text`,
    [ownerSub, stage, taskId],
  );
  const day = rows[0]?.day;
  if (!day) return null;
  return getDayLog(ownerSub, stage, day);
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
            ) as task_count,
            (
              select count(*)::int from tasks t
              where t.owner_sub = d.owner_sub
                and t.stage = d.stage
                and t.day = d.day
                and t.status = 'done'
            ) as done_count,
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

  return rows.map((row) => ({
    date: toDateKey(row.day),
    taskCount: Number(row.task_count),
    doneCount: Number(row.done_count),
    hasLearned: Number(row.learning_count) > 0,
    clockedIn: Boolean(row.clock_in_at),
    clockedOut: Boolean(row.clock_out_at),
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
