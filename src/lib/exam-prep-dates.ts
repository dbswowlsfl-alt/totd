export type ExamPrepDay = {
  dateKey: string;
  daysBefore: number;
  weekIndex: 1 | 2;
  isoWeekday: number;
};

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  return dt.toISOString().slice(0, 10);
}

function isoWeekday(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** 시험일 포함 앞 14일 (13일 전 ~ 시험 당일) */
export function listExamPrepDates(occurrenceDate: string): ExamPrepDay[] {
  const out: ExamPrepDay[] = [];
  for (let daysBefore = 13; daysBefore >= 0; daysBefore--) {
    const dateKey = addDays(occurrenceDate, -daysBefore);
    out.push({
      dateKey,
      daysBefore,
      weekIndex: daysBefore >= 7 ? 1 : 2,
      isoWeekday: isoWeekday(dateKey),
    });
  }
  return out;
}

/** 시험 전 2주(14일)를 월~일 7열 달력 그리드로 (앞뒤 빈 칸 포함) */
export function examPrepCalendarGrid(
  occurrenceDate: string,
): (ExamPrepDay | null)[] {
  const days = listExamPrepDates(occurrenceDate);
  if (days.length === 0) return [];
  const grid: (ExamPrepDay | null)[] = [];
  const pad = days[0]!.isoWeekday - 1;
  for (let i = 0; i < pad; i++) grid.push(null);
  for (const d of days) grid.push(d);
  while (grid.length % 7 !== 0) grid.push(null);
  return grid;
}

export function prepWeekGrid(
  occurrenceDate: string,
  weekIndex: 1 | 2,
): (ExamPrepDay | null)[] {
  const days = listExamPrepDates(occurrenceDate).filter(
    (d) => d.weekIndex === weekIndex,
  );
  const grid: (ExamPrepDay | null)[] = Array.from({ length: 7 }, () => null);
  for (const d of days) {
    grid[d.isoWeekday - 1] = d;
  }
  return grid;
}