import { guardLeaveRules } from "@/lib/conflicts";
import {
  isWeekendKst,
  nextDateKey,
  previousDateKey,
  weekdayKeysInSameMonth,
  weekdayKst,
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
 * 주말·공휴일 근무 1건에 대한 대체휴무 후보를 규칙에 맞춰 점수화해 추천.
 * - 평일만 / 이미 휴무 있는 날 제외 / 연속 3일 대체 금지
 * - 원근무일과 가까운 평일, 화~목 선호, 공휴일·이슈(other) 인접 감점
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

    const w = weekdayKst(date);
    if (w >= 2 && w <= 4) {
      score += 18;
      reasons.push("화~목");
    } else if (w === 1) {
      score += 6;
      reasons.push("월요일");
    } else {
      score += 4;
      reasons.push("금요일");
    }

    const dist = Math.abs(
      Date.parse(`${date}T12:00:00Z`) -
        Date.parse(`${sourceWorkDate}T12:00:00Z`),
    );
    const dayDist = Math.round(dist / 86_400_000);
    score += Math.max(0, 20 - dayDist * 2);
    if (dayDist <= 3) reasons.push("근무일과 가까움");

    // 주말과 붙여 2일 연속이면 주말 근무가 있는 편이 유리 (ⓒ)
    if (before + after === 1) {
      const neighbor = before === 1 ? previousDateKey(date) : nextDateKey(date);
      const touchesWeekend =
        isWeekendKst(previousDateKey(date)) ||
        isWeekendKst(nextDateKey(date)) ||
        isWeekendKst(previousDateKey(neighbor)) ||
        isWeekendKst(nextDateKey(neighbor));
      if (touchesWeekend) {
        score += 8;
        reasons.push("주말과 자연스럽게 이어짐");
      }
    }

    const nearHoliday = events.some(
      (e) =>
        e.kind === "holiday" &&
        (e.date === previousDateKey(date) || e.date === nextDateKey(date)),
    );
    if (nearHoliday) {
      score -= 12;
      reasons.push("공휴일 인접(주의)");
    }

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
