import { shiftDateKey } from "@/lib/schedule";

export type ExamPrepDay = {
  dateKey: string;
  /** 양수=시험 전, 0=D-Day, 음수=시험 후 */
  daysBefore: number;
  weekIndex: 1 | 2 | 3;
  isoWeekday: number;
};

/** 시험 주(일~토)를 가운데 두고 앞뒤 한 주씩 (총 3주 · 21일) */
export const EXAM_PREP_WINDOW_WEEKS = 3;
export const EXAM_PREP_DAYS_BEFORE_MIN = -7;
export const EXAM_PREP_DAYS_BEFORE_MAX = 20;

const addDays = shiftDateKey;

function isoWeekday(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay();
  return dow === 0 ? 7 : dow;
}

function utcSunday(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

/** 시험이 속한 일~토 주의 일요일 (schedule.weekKeysFor 와 동일 기준) */
function sundayOnOrBefore(dateKey: string): string {
  return addDays(dateKey, -utcSunday(dateKey));
}

/**
 * 시험 주(일~토)의 시작 일요일.
 * 일요일 시험은 12/21~12/27처럼 그 주의 마지막 날로 본다. (시작일 = 시험일 - 6일)
 */
function examPrepWeekSunday(occurrenceDate: string): string {
  if (utcSunday(occurrenceDate) === 0) {
    return addDays(occurrenceDate, -6);
  }
  return sundayOnOrBefore(occurrenceDate);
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

/**
 * 시험일 포함 주(일~토)의 앞뒤 각 1주.
 * 예: 시험 12/27 → 12/14(일)~1/3(토) (토·일 시험 동일)
 */
export function listExamPrepDates(occurrenceDate: string): ExamPrepDay[] {
  const examWeekSunday = examPrepWeekSunday(occurrenceDate);
  const start = addDays(examWeekSunday, -7);
  const windowEnd = addDays(examWeekSunday, 13);
  const out: ExamPrepDay[] = [];
  for (let i = 0; i < 21; i++) {
    const dateKey = addDays(start, i);
    if (dateKey > windowEnd) break;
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

/** 배정 가능 구간 라벨 (예: 12/14~1/3) */
export function formatExamPrepWindowSlashed(occurrenceDate: string): string {
  const { start, end } = examPrepDateRange(occurrenceDate);
  const sl = (key: string) => {
    const m = Number(key.slice(5, 7));
    const d = Number(key.slice(8, 10));
    return `${m}/${d}`;
  };
  return `${sl(start)}~${sl(end)}`;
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