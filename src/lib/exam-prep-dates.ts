import { shiftDateKey } from "@/lib/schedule";

export type ExamPrepDay = {
  dateKey: string;
  /** 양수=시험 전, 0=D-Day, 음수=시험 후 */
  daysBefore: number;
  weekIndex: 1 | 2 | 3;
  isoWeekday: number;
};

/** 시험 주(월~일) 앞·뒤 각 1주 (총 3주 · 21일) */
export const EXAM_PREP_WINDOW_WEEKS = 3;
/** 시험 다음 주 일요일까지 (최대 8일 후) */
export const EXAM_PREP_DAYS_BEFORE_MIN = -8;
/** 시험 전 주 월요일까지 (최대 13일 전, 일요일 시험 기준) */
export const EXAM_PREP_DAYS_BEFORE_MAX = 13;

const addDays = shiftDateKey;

function isoWeekday(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** 시험일이 속한 주(월~일)의 월요일 */
function mondayOfExamWeek(occurrenceDate: string): string {
  return addDays(occurrenceDate, -(isoWeekday(occurrenceDate) - 1));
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

/** 전 주 월요일 ~ 시험 주 다음 주 일요일 (21일) */
export function examPrepWindowBounds(occurrenceDate: string): {
  start: string;
  end: string;
} {
  const examWeekMonday = mondayOfExamWeek(occurrenceDate);
  return {
    start: addDays(examWeekMonday, -7),
    end: addDays(examWeekMonday, 13),
  };
}

/**
 * 시험일이 포함된 주(월~일)의 전 주 월요일 ~ 다음 주 일요일.
 * 예: 2026-12-27(일) → 12/14(월)~1/3(일)
 */
export function listExamPrepDates(occurrenceDate: string): ExamPrepDay[] {
  const { start } = examPrepWindowBounds(occurrenceDate);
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

/** 3주를 월~일 7열 달력 그리드로 (시작·끝이 월요일·일요일이라 패딩 없음) */
export function examPrepCalendarGrid(
  occurrenceDate: string,
): (ExamPrepDay | null)[] {
  const days = listExamPrepDates(occurrenceDate);
  if (days.length === 0) return [];
  return days;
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