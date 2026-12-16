import type {
  CalendarDay,
  CalendarEvent,
  CalendarEventKind,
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

export async function fetchTaskLabels(): Promise<TaskLabelDto[]> {
  const data = await parse<{ labels: TaskLabelDto[] }>(
    await fetch("/api/task-labels"),
  );
  return data.labels;
}

export type AutoTaskLabelPrefsDto = {
  optalk: string | null;
  channel: string | null;
  feedback: string | null;
};

export async function fetchAutoTaskLabelPrefs(): Promise<AutoTaskLabelPrefsDto> {
  const data = await parse<{ prefs: AutoTaskLabelPrefsDto }>(
    await fetch("/api/auto-task-labels"),
  );
  return data.prefs;
}

export async function saveAutoTaskLabelPrefs(
  prefs: AutoTaskLabelPrefsDto,
): Promise<AutoTaskLabelPrefsDto> {
  const data = await parse<{ prefs: AutoTaskLabelPrefsDto }>(
    await fetch("/api/auto-task-labels", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefs }),
    }),
  );
  return data.prefs;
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
