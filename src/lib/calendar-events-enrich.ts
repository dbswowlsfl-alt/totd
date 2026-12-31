import { isExamDayNightShift } from "@/lib/exam-day-policy";
import { syntheticExamCalendarEvents } from "@/lib/exam-store";
import { listEvents } from "@/lib/event-store";
import { isKoreanHoliday } from "@/lib/korean-holidays";
import { nextDateKey } from "@/lib/schedule";
import type { CalendarEvent, CalendarEventKind } from "@/lib/types";
import { isFullDayLeaveEventKind } from "@/lib/types";

export const CALENDAR_WORK_EVENT_KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
  "other",
];

export function datesWithFullDayLeave(events: CalendarEvent[]): Set<string> {
  const set = new Set<string>();
  for (const e of events) {
    if (isFullDayLeaveEventKind(e.kind)) set.add(e.date);
  }
  return set;
}

function mergeExamProgramEvents(
  stored: CalendarEvent[],
  examProgram: CalendarEvent[],
): CalendarEvent[] {
  const manualExamDates = new Set(
    stored.filter((e) => e.kind === "work_exam").map((e) => e.date),
  );
  return [
    ...stored,
    ...examProgram.filter((e) => !manualExamDates.has(e.date)),
  ];
}

/** 시험일(야근) 다음날 야출 — DB에 없을 때만 가상 이벤트 */
function syntheticExamNightOuts(events: CalendarEvent[]): CalendarEvent[] {
  if (!isExamDayNightShift()) return events;
  const leaveDays = datesWithFullDayLeave(events);
  const hasNightOut = new Set(
    events
      .filter((e) => e.kind === "work_night_out")
      .map((e) => e.date),
  );
  const examDates = [
    ...new Set(
      events.filter((e) => e.kind === "work_exam").map((e) => e.date),
    ),
  ];
  const extra: CalendarEvent[] = [];
  for (const date of examDates) {
    const next = nextDateKey(date);
    if (isKoreanHoliday(next)) continue;
    if (leaveDays.has(next)) continue;
    if (hasNightOut.has(next)) continue;
    extra.push({
      id: `exam-night-out:${next}`,
      date: next,
      kind: "work_night_out",
      title: "야출",
      sourceDay: null,
      startTime: "",
      leaveSlot: null,
    });
    hasNightOut.add(next);
  }
  return extra.length > 0 ? [...events, ...extra] : events;
}

/** 종일 휴무·대휴·연차가 있으면 그날 근무 칩은 숨김 */
export function suppressWorkOnFullLeaveDays(
  events: CalendarEvent[],
): CalendarEvent[] {
  const leaveDays = datesWithFullDayLeave(events);
  if (leaveDays.size === 0) return events;
  return events.filter((e) => {
    if (!CALENDAR_WORK_EVENT_KINDS.includes(e.kind)) return true;
    return !leaveDays.has(e.date);
  });
}

export function enrichCalendarEvents(stored: CalendarEvent[]): CalendarEvent[] {
  let events = stored;
  events = syntheticExamNightOuts(events);
  events = suppressWorkOnFullLeaveDays(events);
  return events;
}

export async function listEnrichedCalendarEvents(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const [stored, examProgram] = await Promise.all([
    listEvents(ownerSub, stage, from, to),
    syntheticExamCalendarEvents(ownerSub, stage, from, to),
  ]);
  const merged = mergeExamProgramEvents(stored, examProgram);
  return enrichCalendarEvents(merged);
}
