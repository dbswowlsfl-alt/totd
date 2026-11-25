import type { DayLog, Task } from "@/lib/types";

const STORAGE_KEY = "totd-day-log-v1";

export function todayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createTask(title: string, time = ""): Task {
  return {
    id: crypto.randomUUID(),
    title: title.trim(),
    time,
    status: "todo",
    createdAt: Date.now(),
  };
}

export function loadDayLog(date = todayKey()): DayLog {
  if (typeof window === "undefined") {
    return { date, tasks: [] };
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { date, tasks: [] };
    const parsed = JSON.parse(raw) as DayLog;
    if (parsed.date !== date) {
      return { date, tasks: [] };
    }
    return {
      date: parsed.date,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch {
    return { date, tasks: [] };
  }
}

export function saveDayLog(log: DayLog): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
}

export function formatKoreanDate(date = new Date()): string {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}
