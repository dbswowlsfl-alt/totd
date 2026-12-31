import { guardLeaveRules } from "@/lib/conflicts";
import { isKoreanHoliday } from "@/lib/korean-holidays";
import { substituteEarnedForWork } from "@/lib/leave-balance";
import {
  eventKindToWorkForm,
  isWeekendKst,
  nextDateKey,
  previousDateKey,
  shortWeekdayLabel,
  weekdayKeysInSameMonth,
  weekdayKst,
} from "@/lib/schedule";
import {
  EVENT_KIND_LABEL,
  type CalendarEvent,
  type CalendarEventKind,
  isSubstituteEventKind,
} from "@/lib/types";

const EARNING_WORK_KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_exam",
];

function workKindShortLabel(kind: CalendarEventKind): string {
  return EVENT_KIND_LABEL[kind] ?? "근무";
}

function hasLeaveOn(events: CalendarEvent[], date: string): boolean {
  return events.some(
    (e) =>
      e.date === date &&
      (e.kind === "substitute_holiday" ||
        e.kind === "substitute_half" ||
        e.kind === "substitute_quarter" ||
        e.kind === "annual_leave" ||
        e.kind === "half_day" ||
        e.kind === "quarter_day" ||
        e.kind === "holiday"),
  );
}

function subStreakAround(
  events: CalendarEvent[],
  date: string,
): { before: number; after: number } {
  const subs = new Set(
    events
      .filter((e) => e.kind === "substitute_holiday")
      .map((e) => e.date),
  );
  let before = 0;
  let cursor = previousDateKey(date);
  while (subs.has(cursor)) {
    before += 1;
    cursor = previousDateKey(cursor);
  }
  let after = 0;
  cursor = nextDateKey(date);
  while (subs.has(cursor)) {
    after += 1;
    cursor = nextDateKey(cursor);
  }
  return { before, after };
}

/**
 * 주말·공휴일 근무 1건에 대한 대체휴무 후보 추천.
 * - 평일만 / 기존 휴무 제외 / 연속 최대 2일
 * - 월·금이 최우선 (주말과 붙여 쓰기 좋음)
 * - 그다음 근무일 거리, 공휴일·이슈 인접 감점
 */
export function suggestSubstituteLeaveDays(
  sourceWorkDate: string,
  events: CalendarEvent[],
  limit = 3,
): { date: string; score: number; reasons: string[] }[] {
  const weekdays = weekdayKeysInSameMonth(sourceWorkDate);
  const scored: { date: string; score: number; reasons: string[] }[] = [];

  for (const date of weekdays) {
    if (hasLeaveOn(events, date)) continue;
    if (guardLeaveRules(date, "substitute_holiday", events)) continue;

    const { before, after } = subStreakAround(events, date);
    if (before + after + 1 > 2) continue;

    const reasons: string[] = [];
    let score = 40;

    const w = weekdayKst(date);
    if (w === 1 || w === 5) {
      score += 40;
      reasons.push(w === 1 ? "월요일" : "금요일");
    } else if (w === 2 || w === 4) {
      score += 8;
    } else {
      score += 4;
    }

    const dist = Math.abs(
      Date.parse(`${date}T12:00:00Z`) -
        Date.parse(`${sourceWorkDate}T12:00:00Z`),
    );
    const dayDist = Math.round(dist / 86_400_000);
    score += Math.max(0, 20 - dayDist * 2);
    if (dayDist <= 3) reasons.push("근무일과 가까움");

    // ⓒ 주말과 함께 2일 연속이면 주말 근무가 있는 편이 맞음
    if (before + after === 1) {
      const neighbor = before === 1 ? previousDateKey(date) : nextDateKey(date);
      const touchesWeekend =
        isWeekendKst(previousDateKey(date)) ||
        isWeekendKst(nextDateKey(date)) ||
        isWeekendKst(previousDateKey(neighbor)) ||
        isWeekendKst(nextDateKey(neighbor));
      if (touchesWeekend) {
        score += 10;
        reasons.push("주말과 이어짐");
      }
    }

    // ⓑ 공휴일 전후 휴무는 공휴일 근무자만 — 인접하면 주의
    const nearHoliday =
      isKoreanHoliday(previousDateKey(date)) ||
      isKoreanHoliday(nextDateKey(date)) ||
      events.some(
        (e) =>
          e.kind === "holiday" &&
          (e.date === previousDateKey(date) || e.date === nextDateKey(date)),
      );
    if (nearHoliday) {
      score -= 12;
      reasons.push("공휴일 인접");
    }

    // 시험일·점수발표 등 이슈일 휴무 지양
    const nearIssue = events.some(
      (e) =>
        e.kind === "other" &&
        (e.date === date ||
          e.date === previousDateKey(date) ||
          e.date === nextDateKey(date)),
    );
    if (nearIssue) {
      score -= 15;
      reasons.push("이슈일 인접");
    }

    scored.push({ date, score, reasons });
  }

  return scored.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date)).slice(0, limit);
}

export type SubstituteSourceOption = {
  workDate: string;
  /** 예: 토 21 · 시험일 */
  workLabel: string;
  earnedLabel: string;
};

function countSubstituteUseBySource(
  events: CalendarEvent[],
  sourceDay: string,
  kind: CalendarEventKind,
): number {
  return events.filter(
    (e) => e.kind === kind && e.sourceDay === sourceDay,
  ).length;
}

/**
 * 대체 신청 시 고를 수 있는 원근무일 (발생한 만큼만, 이미 연결된 건 제외)
 */
export function listSubstituteSourceWorkOptions(
  events: CalendarEvent[],
  publicHolidays: Set<string>,
  forKind: CalendarEventKind,
): SubstituteSourceOption[] {
  if (!isSubstituteEventKind(forKind)) return [];

  const workByDate = new Map<string, CalendarEventKind>();
  for (const e of events) {
    if (!EARNING_WORK_KINDS.includes(e.kind)) continue;
    if (!workByDate.has(e.date)) workByDate.set(e.date, e.kind);
  }

  const out: SubstituteSourceOption[] = [];

  for (const [date, kind] of workByDate) {
    const form = eventKindToWorkForm(kind, date);
    if (!form) continue;
    const earned = substituteEarnedForWork(date, form, {
      isPublicHoliday: publicHolidays.has(date),
    });

    if (forKind === "substitute_holiday") {
      if (earned.full < 1) continue;
      const used = countSubstituteUseBySource(
        events,
        date,
        "substitute_holiday",
      );
      if (used >= earned.full) continue;
      out.push({
        workDate: date,
        workLabel: `${shortWeekdayLabel(date)} · ${workKindShortLabel(kind)}`,
        earnedLabel: "대체휴무 1건",
      });
      continue;
    }

    if (forKind === "substitute_half") {
      if (earned.half < 1) continue;
      const used = countSubstituteUseBySource(events, date, "substitute_half");
      if (used >= earned.half) continue;
      out.push({
        workDate: date,
        workLabel: `${shortWeekdayLabel(date)} · ${workKindShortLabel(kind)}`,
        earnedLabel: "대체반차 1건",
      });
      continue;
    }

    if (forKind === "substitute_quarter") {
      if (earned.quarter < 1) continue;
      const used = countSubstituteUseBySource(
        events,
        date,
        "substitute_quarter",
      );
      if (used >= earned.quarter) continue;
      out.push({
        workDate: date,
        workLabel: `${shortWeekdayLabel(date)} · ${workKindShortLabel(kind)}`,
        earnedLabel: "대체반반차 1건",
      });
    }
  }

  return out.sort((a, b) => a.workDate.localeCompare(b.workDate));
}

/** 원근무일·중복 대체 검증 */
export function validateSubstituteSourceDay(
  leaveDate: string,
  kind: CalendarEventKind,
  sourceDay: string | null | undefined,
  events: CalendarEvent[],
  publicHolidays: Set<string>,
): string | null {
  if (!isSubstituteEventKind(kind)) return null;
  const src = (sourceDay ?? "").trim();
  if (!src) return "어느 날 근무의 대체인지 골라 주세요.";

  const allowed = listSubstituteSourceWorkOptions(events, publicHolidays, kind);
  if (!allowed.some((o) => o.workDate === src)) {
    return "이미 대체로 쓴 근무이거나, 대체가 생기지 않은 날이에요.";
  }

  if (events.some((e) => e.date === leaveDate && e.kind === kind)) {
    return "이 날에는 이미 같은 대체 휴무가 있어요.";
  }

  if (
    events.some(
      (e) => e.kind === kind && e.sourceDay === src && e.date !== leaveDate,
    )
  ) {
    return "그 근무일의 대체는 이미 다른 날에 등록돼 있어요.";
  }

  return null;
}
