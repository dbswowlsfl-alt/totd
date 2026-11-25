import { validateNightOutLeave } from "@/lib/leave-balance";
import {
  SCHEDULE_HOURS,
  eventKindToWorkForm,
  isWeekendKst,
  nextDateKey,
  previousDateKey,
  weekdayKst,
} from "@/lib/schedule";
import {
  EVENT_KIND_LABEL,
  type CalendarEvent,
  type CalendarEventKind,
  type LeaveSlot,
  type WorkForm,
} from "@/lib/types";

function hmToMinutes(hm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  // 25:00 같은 야근 종료 허용
  return h * 60 + min;
}

function rangesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** 근무·휴무 이벤트의 바쁜 시간대 (분). all-day면 null 범위 + allDay */
export function workBusyWindow(
  dateKey: string,
  kind: CalendarEventKind,
  leaveSlot: LeaveSlot | null = null,
): { allDay: boolean; start: number; end: number; label: string } | null {
  const weekend = isWeekendKst(dateKey);
  const form = eventKindToWorkForm(kind, dateKey);

  if (
    kind === "holiday" ||
    kind === "annual_leave" ||
    kind === "substitute_holiday"
  ) {
    return {
      allDay: true,
      start: 0,
      end: 24 * 60,
      label: EVENT_KIND_LABEL[kind],
    };
  }

  if (kind === "half_day" || kind === "substitute_half") {
    const hours = weekend
      ? SCHEDULE_HOURS.weekend.day
      : SCHEDULE_HOURS.weekday.day;
    const dayStart = hmToMinutes(hours.start) ?? 8 * 60 + 30;
    const dayEnd = hmToMinutes(hours.end) ?? 17 * 60 + 30;
    const mid = Math.floor((dayStart + dayEnd) / 2);
    if (leaveSlot === "pm") {
      return {
        allDay: false,
        start: mid,
        end: dayEnd,
        label: `${EVENT_KIND_LABEL[kind]} · 오후`,
      };
    }
    // am 또는 미지정 → 오전 반으로 본다
    return {
      allDay: false,
      start: dayStart,
      end: mid,
      label: `${EVENT_KIND_LABEL[kind]} · 오전`,
    };
  }

  if (kind === "quarter_day" || kind === "substitute_quarter") {
    const hours = weekend
      ? SCHEDULE_HOURS.weekend.day
      : SCHEDULE_HOURS.weekday.day;
    const dayStart = hmToMinutes(hours.start) ?? 8 * 60 + 30;
    const dayEnd = hmToMinutes(hours.end) ?? 17 * 60 + 30;
    const q = Math.floor((dayEnd - dayStart) / 4);
    if (leaveSlot === "pm") {
      return {
        allDay: false,
        start: dayEnd - q,
        end: dayEnd,
        label: `${EVENT_KIND_LABEL[kind]} · 오후`,
      };
    }
    return {
      allDay: false,
      start: dayStart,
      end: dayStart + q,
      label: `${EVENT_KIND_LABEL[kind]} · 오전`,
    };
  }

  if (!form) return null;

  if (form === "other" || kind === "other") {
    return {
      allDay: true,
      start: 0,
      end: 24 * 60,
      label: EVENT_KIND_LABEL.other,
    };
  }

  if (form === "night_out") {
    // 일요일 야근 다음날(월요일) 야출은 12:00–17:30
    const afterSundayNight = weekdayKst(previousDateKey(dateKey)) === 0;
    const hours =
      weekend || afterSundayNight
        ? SCHEDULE_HOURS.weekend.nightOut
        : SCHEDULE_HOURS.weekday.nightOut;
    return {
      allDay: false,
      start: hmToMinutes(hours.start) ?? 13 * 60 + 30,
      end: hmToMinutes(hours.end) ?? 17 * 60 + 30,
      label: EVENT_KIND_LABEL.work_night_out,
    };
  }

  if (form === "night_remote") {
    if (weekend) {
      const hours = SCHEDULE_HOURS.weekend.night;
      return {
        allDay: false,
        start: hmToMinutes(hours.start) ?? 17 * 60,
        end: hmToMinutes(hours.end) ?? 25 * 60,
        label: EVENT_KIND_LABEL.work_night,
      };
    }
    return {
      allDay: false,
      start: hmToMinutes(SCHEDULE_HOURS.weekday.nightOffice.start) ?? 9 * 60,
      end: hmToMinutes(SCHEDULE_HOURS.weekday.nightRemote.end) ?? 25 * 60,
      label: EVENT_KIND_LABEL.work_night,
    };
  }

  // 일근
  const hours = weekend
    ? SCHEDULE_HOURS.weekend.day
    : SCHEDULE_HOURS.weekday.day;
  return {
    allDay: false,
    start: hmToMinutes(hours.start) ?? 8 * 60 + 30,
    end: hmToMinutes(hours.end) ?? 17 * 60 + 30,
    label: EVENT_KIND_LABEL.work_day,
  };
}

/**
 * 개인 일정 vs 미리 넣은 근무·휴무 충돌
 * 스케줄은 전월에 먼저 들어가므로, 개인 입력을 막을 때 쓴다.
 */
export function personalConflictsWithWork(
  dateKey: string,
  startTime: string,
  dayEvents: CalendarEvent[],
): string | null {
  const workish = dayEvents.filter((e) => eventCategoryWorkish(e.kind));
  if (workish.length === 0) return null;

  const personalMins = startTime.trim()
    ? hmToMinutes(startTime)
    : null;

  for (const event of workish) {
    const busy = workBusyWindow(dateKey, event.kind, event.leaveSlot);
    if (!busy) continue;

    // 시간 없는 개인 일정 = 그날 종일 → 근무 있으면 충돌
    if (personalMins == null) {
      return `이 날은 이미 ${busy.label}이(가) 있어요. 근무·휴무와 겹치지 않게 시간을 정해 주세요.`;
    }

    if (busy.allDay) {
      return `이 날은 ${busy.label}이라 개인 약속을 넣을 수 없어요.`;
    }

    // 개인 시작 시각이 근무 구간에 들어가면 충돌 (1시간 블록으로 간주)
    const personalEnd = personalMins + 60;
    if (rangesOverlap(personalMins, personalEnd, busy.start, busy.end)) {
      return `${busy.label}(${formatRange(busy.start, busy.end)})과 겹쳐요. 다른 시간으로 잡아 주세요.`;
    }
  }
  return null;
}

function eventCategoryWorkish(kind: CalendarEventKind): boolean {
  return kind !== "personal";
}

function formatRange(start: number, end: number): string {
  const fmt = (m: number) => {
    const h = Math.floor(m / 60);
    const min = m % 60;
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  };
  return `${fmt(start)}–${fmt(end)}`;
}

function workMapFromEvents(events: CalendarEvent[]): Map<string, WorkForm> {
  const map = new Map<string, WorkForm>();
  for (const e of events) {
    const form = eventKindToWorkForm(e.kind, e.date);
    if (form) map.set(e.date, form);
  }
  return map;
}

/** 휴무·반차 입력 시 규정 가드 (하드 블록) */
export function guardLeaveRules(
  dateKey: string,
  kind: CalendarEventKind,
  allEvents: CalendarEvent[],
): string | null {
  const workByDate = workMapFromEvents(allEvents);
  const nightOut = validateNightOutLeave(dateKey, kind, workByDate);
  if (nightOut) return nightOut;

  // 대체휴무 연속 3일 이상 막기 (이미 있는 대체 + 이번 건)
  if (kind === "substitute_holiday") {
    const dates = new Set(
      allEvents
        .filter((e) => e.kind === "substitute_holiday")
        .map((e) => e.date),
    );
    dates.add(dateKey);
    const sorted = [...dates].sort();
    let streak = 1;
    for (let i = 1; i < sorted.length; i++) {
      if (nextDateKey(sorted[i - 1]!) === sorted[i]) {
        streak += 1;
        if (streak >= 3) {
          return "대체휴무는 연속 최대 2일까지예요.";
        }
      } else {
        streak = 1;
      }
    }
  }

  // 야근 다음 날 대체휴무 뒤에 일반 연차 붙이기 금지 — 간단 체크
  if (kind === "annual_leave") {
    const prev = previousDateKey(dateKey);
    const prevIsSub = allEvents.some(
      (e) => e.date === prev && e.kind === "substitute_holiday",
    );
    const prevPrev = previousDateKey(prev);
    const prevPrevNight = workByDate.get(prevPrev) === "night_remote";
    if (prevIsSub && prevPrevNight) {
      return "야근 다음 대체휴무 뒤에는 일반 연차를 붙일 수 없어요.";
    }
  }

  return null;
}
