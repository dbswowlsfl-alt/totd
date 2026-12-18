export type ExamPrepDay = {
  dateKey: string;
  /** 양수=시험 전, 0=D-Day, 음수=시험 후 */
  daysBefore: number;
  weekIndex: 1 | 2 | 3;
  isoWeekday: number;
};

/** 시험 주(일~토)를 가운데 두고 앞뒤 한 주씩 (총 3주) */
export const EXAM_PREP_WINDOW_WEEKS = 3;
export const EXAM_PREP_DAYS_BEFORE_MIN = -7;
export const EXAM_PREP_DAYS_BEFORE_MAX = 20;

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

/** 해당 주의 일요일 (시험 주 · 달력 주 = 일~토) */
function sundayOnOrBefore(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay();
  return addDays(dateKey, -dow);
}

export function daysBeforeExam(occurrenceDate: string, dateKey: string): number {
  const [oy, om, od] = occurrenceDate.split("-").map(Number);
  const [dy, dm, dd] = dateKey.split("-").map(Number);
  const o = Date.UTC(oy!, om! - 1, od!);
  const d = Date.UTC(dy!, dm! - 1, dd!);
  return Math.round((o - d) / 86_400_000);
}

export function clampDaysBeforeExam(value: number): number {
  return Math.min(
    EXAM_PREP_DAYS_BEFORE_MAX,
    Math.max(EXAM_PREP_DAYS_BEFORE_MIN, Math.floor(value)),
  );
}

/** 시험일 주 전후 1주 포함 21일 (일~토 × 3) */
export function listExamPrepDates(occurrenceDate: string): ExamPrepDay[] {
  const examSunday = sundayOnOrBefore(occurrenceDate);
  const start = addDays(examSunday, -7);
  const out: ExamPrepDay[] = [];
  for (let i = 0; i < 21; i++) {
    const dateKey = addDays(start, i);
    out.push({
      dateKey,
      daysBefore: daysBeforeExam(occurrenceDate, dateKey),
      weekIndex: (Math.floor(i / 7) + 1) as 1 | 2 | 3,
      isoWeekday: isoWeekday(dateKey),
    });
  }
  return out;
}

export function examPrepDateRange(occurrenceDate: string): {
  start: string;
  end: string;
} {
  const days = listExamPrepDates(occurrenceDate);
  return {
    start: days[0]!.dateKey,
    end: days[days.length - 1]!.dateKey,
  };
}

export function isDateInExamPrepWindow(
  occurrenceDate: string,
  dateKey: string,
): boolean {
  const { start, end } = examPrepDateRange(occurrenceDate);
  return dateKey >= start && dateKey <= end;
}

/** 3주를 월~일 7열 달력 그리드로 (앞뒤 빈 칸 포함) */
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
  weekIndex: 1 | 2 | 3,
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