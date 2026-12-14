import { workBusyWindow } from "@/lib/conflicts";
import { nextDateKey } from "@/lib/schedule";
import { todayKeyKst } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  eventCategory,
  type CalendarEvent,
  type Task,
} from "@/lib/types";

/** 캘린더 근무·업무 일정: 시작 N분 전에 알림 */
export const WORK_REMINDER_OFFSETS_MIN = [10, 5] as const;

/** 할 일 진행 일시 / 마감 시각: N분 전에 큰 빨간 알림 */
export const TASK_REMINDER_OFFSETS_MIN = [10, 5, 2] as const;

/** 타이머 지연·백그라운드 탭 슬립 보정 허용치 (55초) */
export const REMINDER_GRACE_MS = 55_000;

const LEAVE_KINDS = new Set([
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "half_day",
  "quarter_day",
  "substitute_half",
  "substitute_quarter",
]);

export type ReminderKind = "work" | "scheduled" | "deadline";

export type WorkReminder = {
  id: string;
  kind: ReminderKind;
  eventId: string;
  taskTitle?: string;
  date: string;
  startHm: string;
  offsetMin: number;
  fireAt: number;
  targetAt: number;
  title: string;
  body: string;
  headline: string;
  isPreview?: boolean;
};

function minutesToHm(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "09:00" → "9시", "14:30" → "14시 30분" */
export function formatKoreanTimeLabel(hm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!match) return hm;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hm;
  return m === 0 ? `${h}시` : `${h}시 ${m}분`;
}

/** dateKey + HH:mm(KST, 25:00 허용) → UTC epoch ms */
export function kstWallToMs(dateKey: string, hm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (minutes < 0 || minutes > 59 || hours < 0) return null;

  const [y0, m0, d0] = dateKey.split("-").map(Number);
  const day = new Date(Date.UTC(y0!, m0! - 1, d0!));
  if (hours >= 24) {
    day.setUTCDate(day.getUTCDate() + Math.floor(hours / 24));
    hours = hours % 24;
  }
  const y = day.getUTCFullYear();
  const mo = day.getUTCMonth() + 1;
  const d = day.getUTCDate();
  const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00+09:00`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** 업무 일정의 시작 시각(HH:mm). 휴무·연차 등은 null */
export function workEventStartHm(event: CalendarEvent): string | null {
  if (eventCategory(event.kind) !== "work") return null;
  if (LEAVE_KINDS.has(event.kind)) return null;

  const explicit = event.startTime.trim();
  if (explicit) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(explicit);
    if (!match) return null;
    return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
  }

  if (
    event.kind === "work_day" ||
    event.kind === "work_night" ||
    event.kind === "work_night_out" ||
    event.kind === "work_exam"
  ) {
    const busy = workBusyWindow(event.date, event.kind, event.leaveSlot);
    if (!busy || busy.allDay) return null;
    return minutesToHm(busy.start);
  }

  return null;
}

function eventLabel(event: CalendarEvent): string {
  if (event.title && event.title !== EVENT_KIND_LABEL[event.kind]) {
    return event.title;
  }
  return EVENT_KIND_LABEL[event.kind];
}

export function buildWorkReminders(
  events: CalendarEvent[],
  nowMs = Date.now(),
): WorkReminder[] {
  const out: WorkReminder[] = [];
  for (const event of events) {
    const startHm = workEventStartHm(event);
    if (!startHm) continue;
    const startMs = kstWallToMs(event.date, startHm);
    if (startMs == null || startMs <= nowMs) continue;
    const label = eventLabel(event);
    const timeText = formatKoreanTimeLabel(startHm);

    for (const offsetMin of WORK_REMINDER_OFFSETS_MIN) {
      const fireAt = startMs - offsetMin * 60_000;
      if (fireAt <= nowMs - REMINDER_GRACE_MS) continue;
      out.push({
        id: `${event.id}:${offsetMin}`,
        kind: "work",
        eventId: event.id,
        date: event.date,
        startHm,
        offsetMin,
        fireAt,
        targetAt: startMs,
        title: `업무 ${offsetMin}분 전`,
        body: `${startHm} · ${label}`,
        headline: `${timeText}에 ${label} 시작 예정입니다!`,
      });
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}

export function buildTaskReminders(
  tasks: Task[],
  nowMs = Date.now(),
): WorkReminder[] {
  const out: WorkReminder[] = [];
  for (const task of tasks) {
    if (task.status === "done") continue;

    const hasSched = Boolean(task.scheduledDate && task.scheduledTime);
    const hasDue = Boolean(task.dueDate && task.time);
    const sameMoment =
      hasSched &&
      hasDue &&
      task.scheduledDate === task.dueDate &&
      task.scheduledTime === task.time;

    if (hasSched && task.scheduledDate && task.scheduledTime) {
      const startMs = kstWallToMs(task.scheduledDate, task.scheduledTime);
      if (startMs != null && startMs > nowMs) {
        const timeText = task.scheduledEndTime
          ? `${formatKoreanTimeLabel(task.scheduledTime)}~${formatKoreanTimeLabel(task.scheduledEndTime)}`
          : formatKoreanTimeLabel(task.scheduledTime);
        const hmDisplay = task.scheduledEndTime
          ? `${task.scheduledTime}~${task.scheduledEndTime}`
          : task.scheduledTime;
        const headline = `${timeText}에 ${task.title} 예정입니다!`;
        for (const offsetMin of TASK_REMINDER_OFFSETS_MIN) {
          const fireAt = startMs - offsetMin * 60_000;
          if (fireAt <= nowMs - REMINDER_GRACE_MS) continue;
          out.push({
            id: `task-sched:${task.id}:${task.scheduledDate}:${task.scheduledTime}:${offsetMin}`,
            kind: "scheduled",
            eventId: task.id,
            taskTitle: task.title,
            date: task.scheduledDate,
            startHm: hmDisplay,
            offsetMin,
            fireAt,
            targetAt: startMs,
            title: `일정 ${offsetMin}분 전!`,
            body: headline,
            headline,
          });
        }
      }
    }

    if (hasDue && !sameMoment && task.dueDate && task.time) {
      const dueMs = kstWallToMs(task.dueDate, task.time);
      if (dueMs != null && dueMs > nowMs) {
        const timeText = formatKoreanTimeLabel(task.time);
        const headline = `${timeText}까지 ${task.title} 마감입니다!`;
        for (const offsetMin of TASK_REMINDER_OFFSETS_MIN) {
          const fireAt = dueMs - offsetMin * 60_000;
          if (fireAt <= nowMs - REMINDER_GRACE_MS) continue;
          out.push({
            id: `task-due:${task.id}:${task.dueDate}:${task.time}:${offsetMin}`,
            kind: "deadline",
            eventId: task.id,
            taskTitle: task.title,
            date: task.dueDate,
            startHm: task.time,
            offsetMin,
            fireAt,
            targetAt: dueMs,
            title: `마감 ${offsetMin}분 전!`,
            body: headline,
            headline,
          });
        }
      }
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}

export function reminderRangeKeys(now = new Date()): {
  from: string;
  to: string;
} {
  const today = todayKeyKst(now);
  return { from: today, to: nextDateKey(today) };
}

const FIRED_KEY = "totd-work-reminders-fired";

export function loadFiredReminderIds(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { ids?: string[]; day?: string };
    if (parsed.day !== todayKeyKst()) return new Set();
    return new Set(parsed.ids ?? []);
  } catch {
    return new Set();
  }
}

export function markReminderFired(id: string): void {
  const ids = loadFiredReminderIds();
  ids.add(id);
  localStorage.setItem(
    FIRED_KEY,
    JSON.stringify({ day: todayKeyKst(), ids: [...ids] }),
  );
}
