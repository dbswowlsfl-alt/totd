import type { CalendarDay, DayLog, TaskStatus, Tip } from "@/lib/types";

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error || `요청 실패 (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function fetchDay(date: string): Promise<DayLog> {
  return parse(await fetch(`/api/day?date=${encodeURIComponent(date)}`));
}

export async function postDay(body: Record<string, unknown>): Promise<DayLog> {
  return parse(
    await fetch("/api/day", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function patchTask(
  id: string,
  status: TaskStatus,
): Promise<DayLog> {
  return parse(
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, status }),
    }),
  );
}

export async function removeTask(id: string): Promise<DayLog> {
  return parse(
    await fetch(`/api/tasks?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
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
