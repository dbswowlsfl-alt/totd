import { guardLeaveRules } from "@/lib/conflicts";
import {
  isWeekendKst,
  nextDateKey,
  previousDateKey,
  weekdayKeysInSameMonth,
} from "@/lib/schedule";
import type { CalendarEvent } from "@/lib/types";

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
 * 팀 규정만 반영: 평일 / 기존 휴무 제외 / 연속 최대 2일 /
 * 공휴일·이슈일 인접 감점 / 원근무일과 가까운 날 우선.
 * (요일 선호 같은 임의 규칙은 넣지 않음)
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
    let score = 50;

    const dist = Math.abs(
      Date.parse(`${date}T12:00:00Z`) -
        Date.parse(`${sourceWorkDate}T12:00:00Z`),
    );
    const dayDist = Math.round(dist / 86_400_000);
    score += Math.max(0, 24 - dayDist * 2);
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
        score += 8;
        reasons.push("주말과 이어짐");
      }
    }

    // ⓑ 공휴일 전후 휴무는 공휴일 근무자만 — 인접하면 주의 표시
    const nearHoliday = events.some(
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
