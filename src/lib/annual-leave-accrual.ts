/**
 * 근속 1년 미만 월차(연차) 자동 계산 — 순수 함수.
 *
 * 근로기준법(근속 1년 미만): 1개월 개근마다 연차 1일 발생, 1년 미만 기간 중 최대 11일.
 * 입사일은 공개 저장소에 남기지 않고 브라우저 localStorage에만 보관한다.
 */

export const HIRE_DATE_STORAGE_KEY = "totd-leave-hire-date";
export const MAX_FIRST_YEAR_MONTHLY_ACCRUAL = 11;

export type FirstYearAccrual = {
  /** 입사일 YYYY-MM-DD */
  hireDate: string;
  /** 기준일 YYYY-MM-DD */
  asOf: string;
  /** 입사일부터 지난 개월 수 (만 개월) */
  monthsCompleted: number;
  /** 적립된 연차 일수 (0–11) */
  earned: number;
  /** 사용한 연차 일수 */
  used: number;
  /** 잔여 연차 일수 (적립 − 사용) */
  remaining: number;
  /** 다음 +1일 적립일 (YYYY-MM-DD), 11일 상한에 도달하면 null */
  nextAccrualDate: string | null;
  /** 다음 적립일까지 남은 일수 (기준일 포함하지 않음), 없으면 null */
  daysUntilNext: number | null;
  /** 11일 적립 상한 도달 여부 */
  capped: boolean;
};

type DateParts = { year: number; month: number; day: number };

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonthUtc(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** YYYY-MM-DD 형식이면서 실제 달력에 존재하는 날짜인지 */
export function isValidDateKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonthUtc(year, month);
}

function parseDateKey(value: string): DateParts {
  const [year, month, day] = value.split("-").map(Number);
  return { year: year!, month: month!, day: day! };
}

function toDateKey(parts: DateParts): string {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function dayNumber(dateKey: string): number {
  const { year, month, day } = parseDateKey(dateKey);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** `dateKey`에 `months`개월을 더한다. 그 달에 없는 날짜(예: 1/31 + 1개월)는 말일로 보정. */
export function addMonthsClamped(dateKey: string, months: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const totalMonths = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(day, daysInMonthUtc(nextYear, nextMonth));
  return toDateKey({ year: nextYear, month: nextMonth, day: clampedDay });
}

/** 입사일부터 기준일까지 지난 만 개월 수 (음수는 0) */
export function completedMonthsSince(hireDate: string, asOf: string): number {
  if (!isValidDateKey(hireDate) || !isValidDateKey(asOf)) return 0;
  if (dayNumber(asOf) < dayNumber(hireDate)) return 0;
  const hire = parseDateKey(hireDate);
  const cur = parseDateKey(asOf);
  let months = (cur.year - hire.year) * 12 + (cur.month - hire.month);
  if (dayNumber(addMonthsClamped(hireDate, months)) > dayNumber(asOf)) {
    months -= 1;
  }
  return Math.max(0, months);
}

/** 1년 미만 월차 적립일 수 (1개월 만근마다 +1, 최대 11일) */
export function earnedMonthlyLeave(hireDate: string, asOf: string): number {
  return Math.min(
    MAX_FIRST_YEAR_MONTHLY_ACCRUAL,
    completedMonthsSince(hireDate, asOf),
  );
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * 입사일 기준 1년 미만 월차 적립·잔여 계산.
 * 입사일이 없거나 올바르지 않으면 null (호출부에서 기존 잔여값으로 폴백).
 */
export function computeFirstYearAccrual(input: {
  hireDate: string | null | undefined;
  asOf: string;
  usedAnnual?: number | null;
}): FirstYearAccrual | null {
  const hireDate = (input.hireDate ?? "").trim();
  if (!isValidDateKey(hireDate) || !isValidDateKey(input.asOf)) return null;

  const monthsCompleted = completedMonthsSince(hireDate, input.asOf);
  const earned = Math.min(MAX_FIRST_YEAR_MONTHLY_ACCRUAL, monthsCompleted);
  const capped = earned >= MAX_FIRST_YEAR_MONTHLY_ACCRUAL;
  const used = round4(Math.max(0, input.usedAnnual ?? 0));

  let nextAccrualDate: string | null = null;
  let daysUntilNext: number | null = null;
  if (!capped) {
    nextAccrualDate = addMonthsClamped(hireDate, earned + 1);
    daysUntilNext = Math.max(0, dayNumber(nextAccrualDate) - dayNumber(input.asOf));
  }

  return {
    hireDate,
    asOf: input.asOf,
    monthsCompleted,
    earned,
    used,
    remaining: round4(earned - used),
    nextAccrualDate,
    daysUntilNext,
    capped,
  };
}

/** 예: `다음 +1일 · 1/15 (D-1)` / 상한 도달 시 null */
export function formatNextAccrualLabel(accrual: FirstYearAccrual): string | null {
  if (!accrual.nextAccrualDate || accrual.daysUntilNext == null) return null;
  const [, m, d] = accrual.nextAccrualDate.split("-").map(Number);
  return `다음 +1일 · ${m}/${d} (D-${accrual.daysUntilNext})`;
}

/** localStorage에 저장된 입사일 읽기 (없거나 잘못됐으면 빈 문자열) */
export function loadHireDate(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem(HIRE_DATE_STORAGE_KEY) ?? "";
    return isValidDateKey(raw) ? raw : "";
  } catch {
    return "";
  }
}

/** localStorage에 입사일 저장 (빈 문자열이면 삭제) */
export function saveHireDate(value: string): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = value.trim();
    if (!trimmed) {
      window.localStorage.removeItem(HIRE_DATE_STORAGE_KEY);
      return;
    }
    if (isValidDateKey(trimmed)) {
      window.localStorage.setItem(HIRE_DATE_STORAGE_KEY, trimmed);
    }
  } catch {
    /* ignore */
  }
}
