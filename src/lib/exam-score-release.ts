import { listExamPrepDates } from "@/lib/exam-prep-dates";

/**
 * 성적발표일 = 시험 준비 3주 창의 3주차 금요일 (엑셀 Plan 표 하단 금요일 열과 동일 오프셋).
 */
export function scoreReleaseDateKey(occurrenceDate: string): string | null {
  const days = listExamPrepDates(occurrenceDate);
  const friday = days.find(
    (d) => d.weekIndex === 3 && d.isoWeekday === 5,
  );
  return friday?.dateKey ?? null;
}

export function scoreReleaseDaysBefore(occurrenceDate: string): number | null {
  const key = scoreReleaseDateKey(occurrenceDate);
  if (!key) return null;
  const [oy, om, od] = occurrenceDate.split("-").map(Number);
  const [sy, sm, sd] = key.split("-").map(Number);
  const o = Date.UTC(oy!, om! - 1, od!);
  const s = Date.UTC(sy!, sm! - 1, sd!);
  return Math.round((o - s) / 86_400_000);
}