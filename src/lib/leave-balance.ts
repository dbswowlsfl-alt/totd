import { isExamDayNightShift } from "@/lib/exam-day-policy";
import {
  isFridayKst,
  isWeekendKst,
  nextDateKey,
  previousDateKey,
} from "@/lib/schedule";
import { isFullDayLeaveEventKind } from "@/lib/types";
import type {
  CalendarEvent,
  CalendarEventKind,
  WorkForm,
} from "@/lib/types";

/** 대체는 건수 단위 (ⓐ 대체휴무를 반차로 쪼개 쓰기 불가) */
export type SubBuckets = {
  full: number;
  half: number;
  quarter: number;
};

export type LeaveLedgerEntry = {
  date: string;
  label: string;
  pool: "annual" | "sub_full" | "sub_half" | "sub_quarter";
  delta: number;
  reason: "earn" | "use";
};

export type LeaveBalanceReport = {
  earned: SubBuckets;
  usedSub: SubBuckets;
  usedAnnual: number;
  remaining: {
    annual: number;
    sub: SubBuckets;
  };
  ledger: LeaveLedgerEntry[];
  warnings: string[];
};

export type DayWorkSnapshot = {
  date: string;
  workForm: WorkForm | null;
};

const USE_ANNUAL: Partial<Record<CalendarEventKind, number>> = {
  annual_leave: 1,
  half_day: 0.5,
  quarter_day: 0.25,
};

const USE_SUB_KIND: Partial<
  Record<CalendarEventKind, keyof SubBuckets>
> = {
  substitute_holiday: "full",
  substitute_half: "half",
  substitute_quarter: "quarter",
};

const WORK_USE_ANNUAL: Partial<Record<WorkForm, number>> = {
  annual: 1,
  half: 0.5,
  quarter: 0.25,
};

const WORK_USE_SUB: Partial<Record<WorkForm, keyof SubBuckets>> = {
  sub_full: "full",
  sub_half: "half",
  sub_quarter: "quarter",
};

function emptySub(): SubBuckets {
  return { full: 0, half: 0, quarter: 0 };
}

function addSub(a: SubBuckets, b: SubBuckets): SubBuckets {
  return {
    full: a.full + b.full,
    half: a.half + b.half,
    quarter: a.quarter + b.quarter,
  };
}

function earnsFullSubstitute(form: WorkForm): boolean {
  return (
    form === "day_remote" ||
    form === "day_office" ||
    form === "night_remote" ||
    form === "exam_day"
  );
}

function workFormFromEventKind(kind: CalendarEventKind): WorkForm | null {
  switch (kind) {
    case "work_day":
      return "day_office";
    case "work_night":
      return "night_remote";
    case "work_night_out":
      return "night_out";
    case "work_exam":
      return "exam_day";
    default:
      return null;
  }
}

/**
 * 근무 1건 → 대체 발생 건수
 * 주말·공휴일 일근/야근/시험일 8H → 대체휴무 1
 * 금요일 야근 → 대체반차 1 (4H)
 * (2H 근무는 별도 입력 시 확장 — 기본 스케줄엔 8H/4H만)
 */
export function substituteEarnedForWork(
  dateKey: string,
  form: WorkForm,
  opts?: { isPublicHoliday?: boolean },
): SubBuckets {
  const earned = emptySub();
  const holidayLike = isWeekendKst(dateKey) || Boolean(opts?.isPublicHoliday);

  if (holidayLike) {
    if (earnsFullSubstitute(form)) {
      earned.full = 1; // 8H
    }
    return earned;
  }

  if (
    isFridayKst(dateKey) &&
    (form === "night_remote" || (form === "exam_day" && isExamDayNightShift()))
  ) {
    earned.half = 1; // 4H
  }
  return earned;
}

function hasLeaveEvent(
  events: CalendarEvent[],
  date: string,
  pool: "annual" | "sub",
): boolean {
  return events.some((e) => {
    if (e.date !== date) return false;
    if (pool === "annual") return Boolean(USE_ANNUAL[e.kind]);
    return Boolean(USE_SUB_KIND[e.kind]);
  });
}

/**
 * ⓒ 대체휴무 연속 최대 2일 (연차 끼우면 안 됨)
 * 주말과 함께 2일 연속이면 그 구간에 주말 근무 1회 필수
 */
export function validateSubstituteStreak(
  leaveDates: string[],
  workByDate: Map<string, WorkForm>,
): string[] {
  const warnings: string[] = [];
  if (leaveDates.length === 0) return warnings;

  const sorted = [...new Set(leaveDates)].sort();
  let streak: string[] = [];

  const flush = () => {
    if (streak.length === 0) return;
    if (streak.length > 2) {
      warnings.push(
        `${streak[0]}~${streak[streak.length - 1]}: 대체휴무는 연속 최대 2일까지예요`,
      );
    }
    if (streak.length === 2) {
      const touchesWeekend = streak.some((d) => isWeekendKst(d));
      // 주말과 붙은 2일 연속이면 해당 주말 근무 필요
      if (touchesWeekend) {
        const weekendWorked = streak.some(
          (d) =>
            isWeekendKst(d) &&
            (workByDate.get(d) === "day_remote" ||
              workByDate.get(d) === "day_office" ||
              workByDate.get(d) === "night_remote" ||
              workByDate.get(d) === "exam_day"),
        );
        // also check adjacent weekend day not in streak
        const neighbors = [
          previousDateKey(streak[0]!),
          nextDateKey(streak[streak.length - 1]!),
        ];
        const neighborWeekendWork = neighbors.some((d) => {
          if (!isWeekendKst(d)) return false;
          const f = workByDate.get(d);
          return (
            f === "day_remote" ||
            f === "day_office" ||
            f === "night_remote" ||
            f === "exam_day"
          );
        });
        if (!weekendWorked && !neighborWeekendWork) {
          warnings.push(
            `${streak[0]}~${streak[1]}: 주말과 함께 대체 2일 연속이면 주말 근무 1회가 필요해요`,
          );
        }
      }
    }
    streak = [];
  };

  for (let i = 0; i < sorted.length; i++) {
    const d = sorted[i]!;
    if (streak.length === 0) {
      streak = [d];
      continue;
    }
    const prev = streak[streak.length - 1]!;
    if (nextDateKey(prev) === d) {
      streak.push(d);
    } else {
      flush();
      streak = [d];
    }
  }
  flush();
  return warnings;
}

/**
 * 평일 야출 다음날(또는 당일) 반차/대체반차 사용 불가 — 8H 대체휴무만 가능
 */
export function validateNightOutLeave(
  date: string,
  leaveKind: "half" | "sub_half" | "sub_full" | "annual" | string,
  workByDate: Map<string, WorkForm>,
): string | null {
  const form = workByDate.get(date);
  const prev = workByDate.get(previousDateKey(date));
  const afterNightOut =
    form === "night_out" || prev === "night_out";
  if (!afterNightOut) return null;
  if (
    leaveKind === "half" ||
    leaveKind === "sub_half" ||
    leaveKind === "half_day" ||
    leaveKind === "substitute_half"
  ) {
    return "평일 야출 뒤에는 반차·대체반차를 쓸 수 없어요. 대체휴무(8H)만 가능해요";
  }
  return null;
}

export function computeLeaveBalance(input: {
  events: CalendarEvent[];
  dayLogs: DayWorkSnapshot[];
  annualStart?: number;
  subStart?: SubBuckets;
  /** 공휴일로 표시된 날짜 (캘린더 holiday 이벤트) */
  publicHolidays?: Set<string>;
}): LeaveBalanceReport {
  const annualStart = input.annualStart ?? 0;
  const subStart = input.subStart ?? emptySub();
  const holidays = input.publicHolidays ?? new Set<string>();
  const ledger: LeaveLedgerEntry[] = [];
  const warnings: string[] = [];

  const workByDate = new Map<string, WorkForm>();
  for (const log of input.dayLogs) {
    if (log.workForm) workByDate.set(log.date, log.workForm);
  }
  const fullLeaveDays = new Set<string>();
  for (const event of input.events) {
    if (isFullDayLeaveEventKind(event.kind)) {
      fullLeaveDays.add(event.date);
    }
  }
  for (const event of input.events) {
    if (fullLeaveDays.has(event.date)) continue;
    const form = workFormFromEventKind(event.kind);
    if (form) {
      // 주말 일근은 재택으로 취급
      if (form === "day_office" && isWeekendKst(event.date)) {
        workByDate.set(event.date, "day_remote");
      } else {
        workByDate.set(event.date, form);
      }
    }
  }

  const earned = emptySub();
  const sortedWork = [...workByDate.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  );
  for (const [date, form] of sortedWork) {
    const piece = substituteEarnedForWork(date, form, {
      isPublicHoliday: holidays.has(date),
    });
    if (piece.full + piece.half + piece.quarter === 0) continue;
    earned.full += piece.full;
    earned.half += piece.half;
    earned.quarter += piece.quarter;
    if (piece.full) {
      ledger.push({
        date,
        label: "주말·공휴일 근무 8H → 대체휴무 1건",
        pool: "sub_full",
        delta: piece.full,
        reason: "earn",
      });
    }
    if (piece.half) {
      ledger.push({
        date,
        label: "금요일 야근 4H → 대체반차 1건",
        pool: "sub_half",
        delta: piece.half,
        reason: "earn",
      });
    }
    if (piece.quarter) {
      ledger.push({
        date,
        label: "2H 근무 → 대체반반차 1건",
        pool: "sub_quarter",
        delta: piece.quarter,
        reason: "earn",
      });
    }
  }

  const usedSub = emptySub();
  let usedAnnual = 0;
  const subLeaveDates: string[] = [];

  for (const event of input.events) {
    const annual = USE_ANNUAL[event.kind];
    if (annual) {
      usedAnnual += annual;
      ledger.push({
        date: event.date,
        label: event.title || "연차 사용",
        pool: "annual",
        delta: -annual,
        reason: "use",
      });
    }
    const bucket = USE_SUB_KIND[event.kind];
    if (bucket) {
      usedSub[bucket] += 1;
      subLeaveDates.push(event.date);
      ledger.push({
        date: event.date,
        label: event.title || "대체 사용",
        pool:
          bucket === "full"
            ? "sub_full"
            : bucket === "half"
              ? "sub_half"
              : "sub_quarter",
        delta: -1,
        reason: "use",
      });
      const nightOutWarn = validateNightOutLeave(
        event.date,
        event.kind,
        workByDate,
      );
      if (nightOutWarn) warnings.push(`${event.date}: ${nightOutWarn}`);
    }
  }

  for (const [date, form] of sortedWork) {
    const annual = WORK_USE_ANNUAL[form];
    if (annual && !hasLeaveEvent(input.events, date, "annual")) {
      usedAnnual += annual;
      ledger.push({
        date,
        label: "연차 사용",
        pool: "annual",
        delta: -annual,
        reason: "use",
      });
    }
    const bucket = WORK_USE_SUB[form];
    if (bucket && !hasLeaveEvent(input.events, date, "sub")) {
      usedSub[bucket] += 1;
      subLeaveDates.push(date);
      ledger.push({
        date,
        label: "대체 사용",
        pool:
          bucket === "full"
            ? "sub_full"
            : bucket === "half"
              ? "sub_half"
              : "sub_quarter",
        delta: -1,
        reason: "use",
      });
      const nightOutWarn = validateNightOutLeave(date, form, workByDate);
      if (nightOutWarn) warnings.push(`${date}: ${nightOutWarn}`);
    }
  }

  warnings.push(...validateSubstituteStreak(subLeaveDates, workByDate));

  // ⓐ 잔여 검증: 반차 사용이 반차 잔여보다 많으면 경고 (쪼개 쓰기 의심)
  const remFull = subStart.full + earned.full - usedSub.full;
  const remHalf = subStart.half + earned.half - usedSub.half;
  const remQuarter = subStart.quarter + earned.quarter - usedSub.quarter;
  if (remHalf < 0 && remFull > 0) {
    warnings.push(
      "대체반차 잔여가 부족해요. 대체휴무를 반차로 나눠 쓸 수 없어요 (ⓐ)",
    );
  }
  if (remQuarter < 0 && (remFull > 0 || remHalf > 0)) {
    warnings.push(
      "대체반반차 잔여가 부족해요. 상위 대체휴무를 쪼개 쓸 수 없어요 (ⓐ)",
    );
  }

  // 야근+대체+일반연차 패턴 (참고1)
  for (const date of subLeaveDates) {
    const prev = previousDateKey(date);
    const next = nextDateKey(date);
    const prevNight = workByDate.get(prev) === "night_remote";
    const nextAnnual = input.events.some(
      (e) => e.date === next && e.kind === "annual_leave",
    );
    const nextAnnualLog = workByDate.get(next) === "annual";
    if (prevNight && (nextAnnual || nextAnnualLog)) {
      warnings.push(
        `${date}: 야근 다음 대체휴무 뒤에 일반연차를 붙이면 안 돼요 (대체 2일만 연속 가능)`,
      );
    }
  }

  ledger.sort((a, b) => a.date.localeCompare(b.date));

  return {
    earned,
    usedSub,
    usedAnnual: round4(usedAnnual),
    remaining: {
      annual: round4(annualStart - usedAnnual),
      sub: {
        full: remFull,
        half: remHalf,
        quarter: remQuarter,
      },
    },
    ledger,
    warnings: [...new Set(warnings)],
  };
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function formatSubBuckets(sub: SubBuckets): string {
  const parts: string[] = [];
  if (sub.full) parts.push(`휴무 ${sub.full}`);
  if (sub.half) parts.push(`반차 ${sub.half}`);
  if (sub.quarter) parts.push(`반반차 ${sub.quarter}`);
  return parts.length ? parts.join(" · ") : "없음";
}

export function formatLeaveDays(days: number): string {
  if (Number.isInteger(days)) return `${days}일`;
  if (Math.abs(days - 0.5) < 1e-9) return "0.5일";
  if (Math.abs(days - 0.25) < 1e-9) return "0.25일";
  return `${days}일`;
}
