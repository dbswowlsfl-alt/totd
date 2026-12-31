import type {
  CalendarDay,
  CalendarEvent,
  CalendarEventKind,
  DayClockLog,
  DayLog,
  SalarySettings,
  Task,
  TaskPriority,
  TaskStatus,
  Tip,
} from "@/lib/types";
import type {
  LedgerMonthResponse,
  PhotosResponse,
  PlacesResponse,
} from "@/lib/ledger-types";
import type { ExamRunbookPhase } from "@/lib/exam-runbook";

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error || `요청 실패 (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const REMINDERS_REFRESH_EVENT = "totd-reminders-refresh";

function notifyRemindersRefresh(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(REMINDERS_REFRESH_EVENT));
  }
}

export async function fetchDay(date: string): Promise<DayLog> {
  return parse(await fetch(`/api/day?date=${encodeURIComponent(date)}`));
}

export async function postDay(body: Record<string, unknown>): Promise<DayLog> {
  const data = await parse<DayLog>(
    await fetch("/api/day", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  notifyRemindersRefresh();
  return data;
}

export async function patchTask(
  id: string,
  status: TaskStatus,
  viewDate?: string,
): Promise<DayLog> {
  const data = await parse<DayLog>(
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, status, viewDate }),
    }),
  );
  notifyRemindersRefresh();
  return data;
}

export async function removeTask(
  id: string,
  viewDate?: string,
): Promise<DayLog> {
  const qs = new URLSearchParams({ id });
  if (viewDate) qs.set("viewDate", viewDate);
  const data = await parse<DayLog>(
    await fetch(`/api/tasks?${qs.toString()}`, {
      method: "DELETE",
    }),
  );
  notifyRemindersRefresh();
  return data;
}

export async function fetchUpcomingDueTasks(): Promise<Task[]> {
  const data = await parse<{ tasks: Task[] }>(
    await fetch("/api/tasks?upcoming=1"),
  );
  return data.tasks;
}

export type TaskLabelDto = {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
};

export type TaskLabelColorThemeDto = {
  id: string;
  name: string;
  colors: { name: string; color: string }[];
  createdAt: number;
};

export async function fetchTaskLabelsWithThemes(): Promise<{
  labels: TaskLabelDto[];
  themes: TaskLabelColorThemeDto[];
}> {
  const data = await parse<{
    labels: TaskLabelDto[];
    themes?: TaskLabelColorThemeDto[];
  }>(await fetch("/api/task-labels"));
  return { labels: data.labels, themes: data.themes ?? [] };
}

export async function fetchTaskLabels(): Promise<TaskLabelDto[]> {
  const { labels } = await fetchTaskLabelsWithThemes();
  return labels;
}

export type AutoTaskLabelRuleDto = {
  id: string;
  taskTitle: string;
  labelId: string | null;
  sortOrder: number;
};

export async function fetchAutoTaskLabelRules(): Promise<AutoTaskLabelRuleDto[]> {
  const data = await parse<{ rules: AutoTaskLabelRuleDto[] }>(
    await fetch("/api/auto-task-labels"),
  );
  return data.rules;
}

export async function saveAutoTaskLabelRules(
  rules: { id?: string; taskTitle: string; labelId?: string | null }[],
): Promise<AutoTaskLabelRuleDto[]> {
  const data = await parse<{ rules: AutoTaskLabelRuleDto[] }>(
    await fetch("/api/auto-task-labels", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rules }),
    }),
  );
  return data.rules;
}

export type ExamDayChecklistItemDto = {
  id: string;
  label: string;
};

export type ExamProgramDto = {
  id: string;
  name: string;
  intervalWeeks: number;
  anchorDate: string;
  examDayChecklist: ExamDayChecklistItemDto[];
};

export type ExamStageChipDto = {
  id: string;
  programId: string;
  poolCode: "A" | "B";
  name: string;
  sortOrder: number;
};

export type ExamTaskTemplateDto = {
  id: string;
  programId: string;
  title: string;
  daysBeforeExam: number | null;
  stepChipIds: string[];
  labelId: string | null;
};

export type ExamBundleDto = {
  programs: ExamProgramDto[];
  chips: ExamStageChipDto[];
  templates: ExamTaskTemplateDto[];
};

export async function fetchExamOverview(): Promise<{
  bundle: ExamBundleDto;
  occurrences: { programId: string; dates: string[] }[];
}> {
  return parse(
    await fetch("/api/exam"),
  );
}

export async function fetchExamOccurrenceTasks(
  programId: string,
  occurrence: string,
  options?: { sync?: boolean },
): Promise<{ bundle: ExamBundleDto; tasks: Task[]; occurrence: string }> {
  const sync = options?.sync ? "&sync=1" : "";
  return parse(
    await fetch(
      `/api/exam?programId=${encodeURIComponent(programId)}&occurrence=${encodeURIComponent(occurrence)}&tasks=1${sync}`,
    ),
  );
}

export async function saveExamProgramApi(payload: {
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
}): Promise<ExamBundleDto> {
  const data = await parse<{ bundle: ExamBundleDto }>(
    await fetch("/api/exam", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
  return data.bundle;
}

export async function saveExamDayChecklistApi(
  programId: string,
  items: ExamDayChecklistItemDto[],
): Promise<ExamBundleDto> {
  const data = await parse<{ bundle: ExamBundleDto }>(
    await fetch("/api/exam", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "day_checklist",
        programId,
        examDayChecklist: items,
      }),
    }),
  );
  return data.bundle;
}

export async function deleteExamProgramApi(
  programId: string,
): Promise<ExamBundleDto> {
  const data = await parse<{ bundle: ExamBundleDto }>(
    await fetch(`/api/exam?programId=${encodeURIComponent(programId)}`, {
      method: "DELETE",
    }),
  );
  return data.bundle;
}

export async function syncExamOccurrenceApi(
  programId: string,
  occurrenceDate: string,
): Promise<Task[]> {
  const data = await parse<{ tasks: Task[] }>(
    await fetch("/api/exam", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "sync_occurrence",
        programId,
        occurrenceDate,
      }),
    }),
  );
  return data.tasks;
}

export async function patchExamTaskMemo(
  taskId: string,
  memoBody: string,
): Promise<void> {
  await parse(
    await fetch("/api/exam", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "append_memo",
        taskId,
        memoBody,
      }),
    }),
  );
}

/** 메모패드 자동저장 — 마지막 메모를 덮어쓴다 */
export async function saveExamTaskMemoPad(
  taskId: string,
  memoBody: string,
): Promise<void> {
  await parse(
    await fetch("/api/exam", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "save_memo",
        taskId,
        memoBody,
      }),
    }),
  );
}

export async function patchExamTaskLogStatus(
  taskId: string,
  statusChipId: string,
): Promise<void> {
  await parse(
    await fetch("/api/exam", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "log_status",
        taskId,
        statusChipId,
      }),
    }),
  );
}

export async function patchExamTaskAdvanceStep(taskId: string): Promise<void> {
  await parse(
    await fetch("/api/exam", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "advance_step",
        taskId,
      }),
    }),
  );
}

export async function patchExamTaskStatusApi(
  taskId: string,
  status: Task["status"],
): Promise<void> {
  await parse(
    await fetch("/api/exam", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "status",
        taskId,
        status,
      }),
    }),
  );
}

// ---------------------------------------------------------------------------
// 시험일 5단계 런북
// ---------------------------------------------------------------------------

export type ExamRunbookItemDto = {
  id: string;
  programId: string;
  phase: ExamRunbookPhase;
  area: string;
  timeLabel: string;
  title: string;
  linksText: string;
  templateCopyText: string;
  note: string;
  sortOrder: number;
};

export type ExamRunbookCheckDto = {
  itemId: string;
  occurrenceDate: string;
  checked: boolean;
  memo: string;
  checkedAt: string | null;
};

export type ExamRunbookFieldsDto = {
  phase: ExamRunbookPhase;
  area: string;
  timeLabel: string;
  title: string;
  linksText: string;
  templateCopyText: string;
  note: string;
};

export async function fetchExamRunbook(
  programId: string,
  occurrenceDate: string,
): Promise<{ items: ExamRunbookItemDto[]; checks: ExamRunbookCheckDto[] }> {
  return parse(
    await fetch(
      `/api/exam/runbook?programId=${encodeURIComponent(programId)}&occurrenceDate=${encodeURIComponent(occurrenceDate)}`,
    ),
  );
}

export async function createExamRunbookItemApi(
  payload: ExamRunbookFieldsDto & { programId: string },
): Promise<ExamRunbookItemDto> {
  const data = await parse<{ item: ExamRunbookItemDto }>(
    await fetch("/api/exam/runbook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
  return data.item;
}

export async function updateExamRunbookItemApi(
  payload: ExamRunbookFieldsDto & { id: string },
): Promise<ExamRunbookItemDto> {
  const data = await parse<{ item: ExamRunbookItemDto }>(
    await fetch("/api/exam/runbook", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "update_item", ...payload }),
    }),
  );
  return data.item;
}

export async function deleteExamRunbookItemApi(id: string): Promise<void> {
  await parse(
    await fetch("/api/exam/runbook", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "delete_item", id }),
    }),
  );
}

export async function reorderExamRunbookItemsApi(
  programId: string,
  phase: ExamRunbookPhase,
  ids: string[],
): Promise<void> {
  await parse(
    await fetch("/api/exam/runbook", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "reorder_items", programId, phase, ids }),
    }),
  );
}

export async function importExamRunbookTsvApi(
  programId: string,
  tsv: string,
  defaultPhase?: ExamRunbookPhase,
): Promise<{ imported: number; skipped: number }> {
  return parse(
    await fetch("/api/exam/runbook", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "import_tsv",
        programId,
        tsv,
        defaultPhase,
      }),
    }),
  );
}

export async function setExamRunbookCheckApi(
  itemId: string,
  occurrenceDate: string,
  checked: boolean,
): Promise<ExamRunbookCheckDto> {
  const data = await parse<{ check: ExamRunbookCheckDto }>(
    await fetch("/api/exam/runbook", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "set_check",
        itemId,
        occurrenceDate,
        checked,
      }),
    }),
  );
  return data.check;
}

export async function saveExamRunbookMemoApi(
  itemId: string,
  occurrenceDate: string,
  memo: string,
): Promise<ExamRunbookCheckDto> {
  const data = await parse<{ check: ExamRunbookCheckDto }>(
    await fetch("/api/exam/runbook", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "save_memo",
        itemId,
        occurrenceDate,
        memo,
      }),
    }),
  );
  return data.check;
}

export async function saveTaskLabels(
  labels: { id?: string; name: string; color: string }[],
): Promise<TaskLabelDto[]> {
  const data = await parse<{ labels: TaskLabelDto[] }>(
    await fetch("/api/task-labels", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ labels }),
    }),
  );
  return data.labels;
}

export async function saveTaskLabelColorTheme(
  themeName: string,
  colors?: { name: string; color: string }[],
): Promise<TaskLabelColorThemeDto[]> {
  const data = await parse<{ themes: TaskLabelColorThemeDto[] }>(
    await fetch("/api/task-labels", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "save_theme",
        themeName,
        colors,
      }),
    }),
  );
  return data.themes;
}

export async function applyTaskLabelColorTheme(
  themeId: string,
): Promise<{ labels: TaskLabelDto[]; themes: TaskLabelColorThemeDto[] }> {
  return parse(
    await fetch("/api/task-labels", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "apply_theme", themeId }),
    }),
  );
}

export async function deleteTaskLabelColorTheme(
  themeId: string,
): Promise<TaskLabelColorThemeDto[]> {
  const data = await parse<{ themes: TaskLabelColorThemeDto[] }>(
    await fetch("/api/task-labels", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "delete_theme", themeId }),
    }),
  );
  return data.themes;
}

export async function fetchTasksInRange(
  from: string,
  to: string,
): Promise<Task[]> {
  const data = await parse<{ tasks: Task[] }>(
    await fetch(
      `/api/tasks?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  );
  return data.tasks;
}

export async function moveTaskDate(
  id: string,
  targetDate: string,
  options?: { fromDate?: string | null; viewDate?: string },
): Promise<DayLog> {
  const data = await parse<DayLog>(
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "move_date",
        id,
        targetDate,
        fromDate: options?.fromDate ?? null,
        viewDate: options?.viewDate,
      }),
    }),
  );
  notifyRemindersRefresh();
  return data;
}

export async function updateTaskDetails(
  id: string,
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
  viewDate?: string,
): Promise<DayLog> {
  const data = await parse<DayLog>(
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "update",
        id,
        ...patch,
        viewDate,
      }),
    }),
  );
  notifyRemindersRefresh();
  return data;
}

export async function searchWorkspaceApi(
  query: string,
): Promise<{ tasks: Task[]; tips: Tip[] }> {
  return parse(
    await fetch(`/api/search?q=${encodeURIComponent(query)}`),
  );
}

export async function fetchWeeklyReport(
  from: string,
  to: string,
): Promise<{
  from: string;
  to: string;
  completedTasks: Task[];
  openTasks: Task[];
  tips: Tip[];
}> {
  return parse(
    await fetch(
      `/api/report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  );
}

export async function reorderDayTasks(
  date: string,
  orderedIds: string[],
): Promise<DayLog> {
  return parse(
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "reorder",
        date,
        orderedIds,
      }),
    }),
  );
}

export async function fetchCalendar(
  from: string,
  to: string,
): Promise<CalendarDay[]> {
  const data = await parse<{ days: CalendarDay[] }>(
    await fetch(
      `/api/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  );
  return data.days;
}

/** 월별 실제 출퇴근 기록 (YYYY-MM) */
export async function fetchDayLogs(month: string): Promise<DayClockLog[]> {
  const data = await parse<{ month: string; logs: DayClockLog[] }>(
    await fetch(`/api/day/logs?month=${encodeURIComponent(month)}`),
  );
  return data.logs;
}

export async function fetchTips(): Promise<Tip[]> {
  const data = await parse<{ tips: Tip[] }>(await fetch("/api/tips"));
  return data.tips;
}

export async function fetchSalary(): Promise<{
  settings: SalarySettings;
  monthEarned: number;
  monthlyNet: number;
  hourlyNet: number;
}> {
  return parse(await fetch("/api/salary"));
}

export async function saveSalary(
  settings: SalarySettings,
): Promise<SalarySettings> {
  const data = await parse<{ settings: SalarySettings }>(
    await fetch("/api/salary", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(settings),
    }),
  );
  return data.settings;
}

export async function fetchEvents(
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const data = await parse<{ events: CalendarEvent[] }>(
    await fetch(
      `/api/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  );
  return data.events;
}

export async function createEvent(body: {
  date: string;
  kind: CalendarEventKind;
  title?: string;
  sourceDay?: string | null;
  startTime?: string;
  leaveSlot?: "am" | "pm" | null;
}): Promise<{ event: CalendarEvent; followUps: CalendarEvent[] }> {
  const data = await parse<{
    event: CalendarEvent;
    followUps?: CalendarEvent[];
  }>(
    await fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { event: data.event, followUps: data.followUps ?? [] };
}

export async function removeEvent(id: string): Promise<void> {
  await parse(await fetch(`/api/events?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  }));
}

export async function fetchLeaveBalance(
  from: string,
  to: string,
): Promise<{
  settings: {
    annualBalance: number;
    sub: { full: number; half: number; quarter: number };
  };
  report: {
    earned: { full: number; half: number; quarter: number };
    usedSub: { full: number; half: number; quarter: number };
    usedAnnual: number;
    remaining: {
      annual: number;
      sub: { full: number; half: number; quarter: number };
    };
    warnings: string[];
  };
}> {
  return parse(
    await fetch(
      `/api/leave?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  );
}

export async function saveLeaveBalance(body: {
  annualBalance: number;
  sub: { full: number; half: number; quarter: number };
}): Promise<{
  settings: {
    annualBalance: number;
    sub: { full: number; half: number; quarter: number };
  };
}> {
  return parse(
    await fetch("/api/leave", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function fetchLedgerMonth(
  month: string,
): Promise<LedgerMonthResponse> {
  return parse(
    await fetch(`/api/ledger?month=${encodeURIComponent(month)}`),
  );
}

export async function fetchLedgerPlaces(): Promise<PlacesResponse> {
  return parse(await fetch("/api/ledger?view=places"));
}

export async function fetchLedgerPhotos(): Promise<PhotosResponse> {
  return parse(await fetch("/api/ledger?view=photos"));
}

export async function postLedger(
  body: Record<string, unknown>,
): Promise<LedgerMonthResponse> {
  return parse(
    await fetch("/api/ledger", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
