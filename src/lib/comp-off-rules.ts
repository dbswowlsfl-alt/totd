import { substituteEarnedForWork, type SubBuckets } from "@/lib/leave-balance";
import {
  eventKindToWorkForm,
  isFridayKst,
  isWeekendKst,
  nextDateKey,
  previousDateKey,
  shortWeekdayLabel,
  weekdayKst,
} from "@/lib/schedule";
import type { CalendarEvent, CalendarEventKind } from "@/lib/types";

/**
 * 대체휴무 5가지 공식 규정 엔진 (순수 함수)
 *  ⓐ 대체휴무(8H)는 대체반차(4H)·대체반반차(2H)로 쪼개 쓸 수 없음
 *  ⓑ 공휴일 전/후 휴무는 공휴일 근무자만 신청 가능 (우선 배정)
 *  ⓒ 대체휴무는 연속 최대 2일 (연차를 붙여 3일 연속 불가)
 *  ⓓ 평일 야출 후 반차·대체반차 사용 불가 (8H 대체휴무는 가능)
 *  ⓔ 시험일·점수발표일에는 휴무 지양
 */

export type CompOffRuleId =
  | "no-split"
  | "holiday-adjacent"
  | "max-consecutive"
  | "night-out-half"
  | "exam-day";

export type CompOffRuleSeverity = "ok" | "warn" | "block";

export type CompOffRuleCheck = {
  id: CompOffRuleId;
  label: string;
  severity: CompOffRuleSeverity;
  message: string;
};

export const COMP_OFF_RULE_LABELS: Record<CompOffRuleId, string> = {
  "no-split": "ⓐ 쪼개기 불가",
  "holiday-adjacent": "ⓑ 공휴일 전후",
  "max-consecutive": "ⓒ 연속 최대 2일",
  "night-out-half": "ⓓ 야출 후 반차 불가",
  "exam-day": "ⓔ 시험·발표일 회피",
};

export type LeaveRequestKind =
  | "substitute_holiday"
  | "substitute_half"
  | "substitute_quarter"
  | "annual_leave"
  | "half_day"
  | "quarter_day";

export type CompOffPool = "full" | "half" | "quarter";

export const COMP_OFF_POOL_HOURS: Record<CompOffPool, 8 | 4 | 2> = {
  full: 8,
  half: 4,
  quarter: 2,
};

export const COMP_OFF_POOL_LABEL: Record<CompOffPool, string> = {
  full: "대체휴무 8H",
  half: "대체반차 4H",
  quarter: "대체반반차 2H",
};

export const COMP_OFF_POOL_KIND: Record<CompOffPool, LeaveRequestKind> = {
  full: "substitute_holiday",
  half: "substitute_half",
  quarter: "substitute_quarter",
};

export type IssueDates = {
  /** 시험일 (시험일 근무 포함 + 시험일 공지) */
  exam: Set<string>;
  /** 점수발표일 공지 */
  scoreRelease: Set<string>;
};

export type CompOffRemaining = {
  annual?: number;
  sub: SubBuckets;
};

export type LeaveRequestInput = {
  date: string;
  kind: LeaveRequestKind;
  events: CalendarEvent[];
  /** 남은 잔여 (있으면 쪼개기 규칙을 잔여 기준으로 판정) */
  remaining?: CompOffRemaining | null;
  /** 미리 계산한 이슈일 (없으면 events에서 추출) */
  issueDates?: IssueDates | null;
};

const LEAVE_KINDS: CalendarEventKind[] = [
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "annual_leave",
  "half_day",
  "quarter_day",
];

const WORK_SHIFT_KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
];

const EARNING_WORK_KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_exam",
];

export function isLeaveRequestKind(kind: string): kind is LeaveRequestKind {
  return (LEAVE_KINDS as string[]).includes(kind);
}

export function isSubstituteRequestKind(
  kind: LeaveRequestKind,
): kind is "substitute_holiday" | "substitute_half" | "substitute_quarter" {
  return (
    kind === "substitute_holiday" ||
    kind === "substitute_half" ||
    kind === "substitute_quarter"
  );
}

export function poolForLeaveKind(kind: LeaveRequestKind): CompOffPool | null {
  if (kind === "substitute_holiday") return "full";
  if (kind === "substitute_half") return "half";
  if (kind === "substitute_quarter") return "quarter";
  return null;
}

export function leaveKindForPool(pool: CompOffPool): LeaveRequestKind {
  return COMP_OFF_POOL_KIND[pool];
}

/** 이벤트에서 시험일·점수발표일을 뽑는다 (work_exam + 시험일/점수발표일 공지) */
export function collectIssueDates(events: CalendarEvent[]): IssueDates {
  const exam = new Set<string>();
  const scoreRelease = new Set<string>();
  for (const event of events) {
    if (event.kind === "work_exam") {
      exam.add(event.date);
      continue;
    }
    if (event.kind !== "other") continue;
    const title = (event.title ?? "").replace(/\s+/g, "");
    if (!title) continue;
    if (title.includes("점수발표")) scoreRelease.add(event.date);
    else if (title.includes("시험일")) exam.add(event.date);
  }
  return { exam, scoreRelease };
}

function rule(
  id: CompOffRuleId,
  severity: CompOffRuleSeverity,
  message: string,
): CompOffRuleCheck {
  return { id, label: COMP_OFF_RULE_LABELS[id], severity, message };
}

function checkNoSplit(
  kind: LeaveRequestKind,
  remaining: CompOffRemaining | null,
): CompOffRuleCheck {
  if (!isSubstituteRequestKind(kind)) {
    return rule(
      "no-split",
      "ok",
      kind === "annual_leave"
        ? "연차에서 차감 — 대체 쪼개기 규칙 해당 없음"
        : "반차 계열 — 대체 쪼개기 규칙 해당 없음",
    );
  }
  if (!remaining) {
    if (kind === "substitute_holiday") {
      return rule("no-split", "ok", "대체휴무 8H 1건 사용");
    }
    if (kind === "substitute_half") {
      return rule("no-split", "ok", "대체반차 4H 1건 사용 (8H 쪼개기 불가)");
    }
    return rule("no-split", "ok", "대체반반차 2H 1건 사용 (하위 쪼개기 불가)");
  }
  const { full, half, quarter } = remaining.sub;
  if (kind === "substitute_holiday") {
    if (full <= 0) {
      return rule(
        "no-split",
        "block",
        "대체휴무(8H) 잔여가 없어요. 반차 잔여로 8H를 만들 수 없어요",
      );
    }
    return rule("no-split", "ok", `대체휴무 8H 잔여 ${full}건`);
  }
  if (kind === "substitute_half") {
    if (half <= 0) {
      return rule(
        "no-split",
        "block",
        full > 0
          ? "대체휴무(8H)를 대체반차(4H)로 쪼개 쓸 수 없어요"
          : "대체반차(4H) 잔여가 없어요",
      );
    }
    return rule("no-split", "ok", `대체반차 4H 잔여 ${half}건`);
  }
  if (quarter <= 0) {
    return rule(
      "no-split",
      "block",
      full > 0 || half > 0
        ? "상위 대체(8H·4H)를 대체반반차(2H)로 쪼개 쓸 수 없어요"
        : "대체반반차(2H) 잔여가 없어요",
    );
  }
  return rule("no-split", "ok", `대체반반차 2H 잔여 ${quarter}건`);
}

function checkHolidayAdjacent(
  date: string,
  events: CalendarEvent[],
): CompOffRuleCheck {
  const holidays = new Set(
    events.filter((e) => e.kind === "holiday").map((e) => e.date),
  );
  if (holidays.has(date)) {
    return rule("holiday-adjacent", "ok", "공휴일 당일 — 규정 해당 없음");
  }
  const prev = previousDateKey(date);
  const next = nextDateKey(date);
  const near = holidays.has(prev) ? prev : holidays.has(next) ? next : null;
  if (!near) {
    return rule("holiday-adjacent", "ok", "공휴일 전/후 아님");
  }
  const workedHoliday = events.some(
    (e) =>
      e.date === near &&
      (e.kind === "work_day" ||
        e.kind === "work_night" ||
        e.kind === "work_exam"),
  );
  if (workedHoliday) {
    return rule(
      "holiday-adjacent",
      "ok",
      "공휴일 근무자 — 공휴일 전/후 휴무 가능",
    );
  }
  return rule(
    "holiday-adjacent",
    "warn",
    "공휴일 전/후 휴무는 공휴일 근무자만 신청할 수 있어요 (우선 배정)",
  );
}

function checkMaxConsecutive(
  date: string,
  kind: LeaveRequestKind,
  events: CalendarEvent[],
): CompOffRuleCheck {
  const kindsByDate = new Map<string, Set<CalendarEventKind>>();
  for (const e of events) {
    if (!LEAVE_KINDS.includes(e.kind)) continue;
    const set = kindsByDate.get(e.date) ?? new Set<CalendarEventKind>();
    set.add(e.kind);
    kindsByDate.set(e.date, set);
  }
  const candidate = new Set(
    kindsByDate.get(date) ?? new Set<CalendarEventKind>(),
  );
  candidate.add(kind);
  const hasSubOn = (set: Set<CalendarEventKind> | undefined) =>
    Boolean(
      set &&
        (set.has("substitute_holiday") ||
          set.has("substitute_half") ||
          set.has("substitute_quarter")),
    );
  const dayKindSet = (d: string) =>
    d === date ? candidate : kindsByDate.get(d);

  let before = 0;
  let cursor = previousDateKey(date);
  while (kindsByDate.has(cursor)) {
    before += 1;
    cursor = previousDateKey(cursor);
  }
  let after = 0;
  cursor = nextDateKey(date);
  while (kindsByDate.has(cursor)) {
    after += 1;
    cursor = nextDateKey(cursor);
  }
  const total = before + 1 + after;

  const runDates: string[] = [date];
  cursor = previousDateKey(date);
  for (let i = 0; i < before; i++) {
    runDates.unshift(cursor);
    cursor = previousDateKey(cursor);
  }
  cursor = nextDateKey(date);
  for (let i = 0; i < after; i++) {
    runDates.push(cursor);
    cursor = nextDateKey(cursor);
  }
  const runHasSub = runDates.some((d) => hasSubOn(dayKindSet(d)));
  const runHasAnnual = runDates.some((d) => {
    const set = dayKindSet(d);
    return Boolean(
      set &&
        (set.has("annual_leave") ||
          set.has("half_day") ||
          set.has("quarter_day")),
    );
  });

  if (total >= 3 && runHasSub) {
    if (isSubstituteRequestKind(kind)) {
      return rule(
        "max-consecutive",
        "block",
        "대체휴무는 연속 최대 2일까지예요. 연차를 붙여 3일 연속으로 쓸 수 없어요",
      );
    }
    return rule(
      "max-consecutive",
      "block",
      "대체휴무 연속 2일 옆에는 연차를 붙일 수 없어요 (최대 2일)",
    );
  }
  if (total === 2 && runHasSub && runHasAnnual) {
    return rule(
      "max-consecutive",
      "warn",
      "대체휴무 옆에 연차를 붙이는 건 피하는 게 좋아요 (최대 2일 기준)",
    );
  }
  if (total === 2) {
    return rule(
      "max-consecutive",
      "ok",
      "연속 2일 — 허용 범위예요 (최대 2일)",
    );
  }
  return rule("max-consecutive", "ok", "연속 휴무 아님 — 가능");
}

function checkNightOutHalf(
  date: string,
  kind: LeaveRequestKind,
  events: CalendarEvent[],
): CompOffRuleCheck {
  const isWeekdayNightOut = (d: string) =>
    !isWeekendKst(d) &&
    events.some((e) => e.date === d && e.kind === "work_night_out");
  const afterNightOut =
    isWeekdayNightOut(previousDateKey(date)) || isWeekdayNightOut(date);
  if (!afterNightOut) {
    return rule("night-out-half", "ok", "평일 야출 전날·당일 아님");
  }
  if (kind === "substitute_half" || kind === "half_day") {
    return rule(
      "night-out-half",
      "block",
      "평일 야출 다음날에는 반차·대체반차를 쓸 수 없어요. 8H 대체휴무는 가능해요",
    );
  }
  if (kind === "substitute_holiday") {
    return rule(
      "night-out-half",
      "ok",
      "야출 뒤에는 8H 대체휴무만 가능 — 조건 충족",
    );
  }
  return rule("night-out-half", "ok", "야출 뒤 반차 제한 해당 없음");
}

function checkExamDay(
  date: string,
  issues: IssueDates,
): CompOffRuleCheck {
  if (issues.exam.has(date)) {
    return rule(
      "exam-day",
      "warn",
      "시험일에는 휴무를 지양해요 — 이슈일",
    );
  }
  if (issues.scoreRelease.has(date)) {
    return rule(
      "exam-day",
      "warn",
      "점수발표일에는 휴무를 지양해요 — 이슈일",
    );
  }
  return rule("exam-day", "ok", "시험일·점수발표일 아님");
}

/** 휴무 신청 후보(날짜 + 종류)에 대해 5가지 규정을 모두 판정한다 */
export function evaluateLeaveRequest(
  input: LeaveRequestInput,
): CompOffRuleCheck[] {
  const issues = input.issueDates ?? collectIssueDates(input.events);
  return [
    checkNoSplit(input.kind, input.remaining ?? null),
    checkHolidayAdjacent(input.date, input.events),
    checkMaxConsecutive(input.date, input.kind, input.events),
    checkNightOutHalf(input.date, input.kind, input.events),
    checkExamDay(input.date, issues),
  ];
}

export function overallLeaveSeverity(
  checks: CompOffRuleCheck[],
): CompOffRuleSeverity {
  if (checks.some((c) => c.severity === "block")) return "block";
  if (checks.some((c) => c.severity === "warn")) return "warn";
  return "ok";
}

export function leaveRequestBlockMessage(
  checks: CompOffRuleCheck[],
): string | null {
  return checks.find((c) => c.severity === "block")?.message ?? null;
}

export function leaveRequestWarnMessages(checks: CompOffRuleCheck[]): string[] {
  return checks.filter((c) => c.severity === "warn").map((c) => c.message);
}

/** 아직 대체로 쓰지 않은, 대체휴무를 발생시킨 근무(원근무일) 목록 */
export type EarnedCompOffSource = {
  workDate: string;
  pool: CompOffPool;
  hours: 8 | 4 | 2;
  /** 발생시킨 근무 종류 */
  kind: CalendarEventKind;
  /** 예: 토 20 */
  workLabel: string;
  earnedCount: number;
  usedCount: number;
  remaining: number;
  /** 금요일 야근(4H)으로 생긴 대체반차인지 */
  fridayNightHalf: boolean;
};

export function listEarnedCompOffSources(
  events: CalendarEvent[],
  publicHolidays?: Set<string>,
): EarnedCompOffSource[] {
  const holidays =
    publicHolidays ??
    new Set(events.filter((e) => e.kind === "holiday").map((e) => e.date));
  const workByDate = new Map<string, CalendarEventKind>();
  for (const e of events) {
    if (!EARNING_WORK_KINDS.includes(e.kind)) continue;
    if (!workByDate.has(e.date)) workByDate.set(e.date, e.kind);
  }
  const out: EarnedCompOffSource[] = [];
  for (const [date, workKind] of workByDate) {
    const form = eventKindToWorkForm(workKind, date);
    if (!form) continue;
    const earned = substituteEarnedForWork(date, form, {
      isPublicHoliday: holidays.has(date),
    });
    const pools: { pool: CompOffPool; count: number; useKind: CalendarEventKind }[] =
      [
        { pool: "full", count: earned.full, useKind: "substitute_holiday" },
        { pool: "half", count: earned.half, useKind: "substitute_half" },
        { pool: "quarter", count: earned.quarter, useKind: "substitute_quarter" },
      ];
    for (const item of pools) {
      if (item.count < 1) continue;
      const used = events.filter(
        (e) => e.kind === item.useKind && e.sourceDay === date,
      ).length;
      if (used >= item.count) continue;
      out.push({
        workDate: date,
        pool: item.pool,
        hours: COMP_OFF_POOL_HOURS[item.pool],
        kind: workKind,
        workLabel: shortWeekdayLabel(date),
        earnedCount: item.count,
        usedCount: used,
        remaining: item.count - used,
        fridayNightHalf: item.pool === "half" && isFridayKst(date),
      });
    }
  }
  return out.sort(
    (a, b) => a.workDate.localeCompare(b.workDate) || a.hours - b.hours,
  );
}

export type CompOffRecommendation = {
  date: string;
  pool: CompOffPool;
  kind: LeaveRequestKind;
  /** 월요일·금요일 골든스팟 여부 */
  golden: boolean;
  score: number;
  reasons: string[];
  checks: CompOffRuleCheck[];
};

export type RecommendCompOffInput = {
  year: number;
  /** 1–12 */
  month: number;
  events: CalendarEvent[];
  /** 남은 대체 잔여 — 있으면 여유 있는 풀(8H→4H→2H)로 추천한다 */
  remaining?: SubBuckets | null;
  limit?: number;
};

function workedShiftOn(events: CalendarEvent[], date: string): boolean {
  return events.some(
    (e) => e.date === date && EARNING_WORK_KINDS.includes(e.kind),
  );
}

/**
 * 월요일·금요일 골든스팟 중심으로 이번 달 대체휴무 추천일을 뽑는다.
 * 규정상 block이거나 회피 대상(시험일·점수발표일, 공휴일 인접 비근무자)은 제외한다.
 */
export function recommendCompOffDays(
  input: RecommendCompOffInput,
): CompOffRecommendation[] {
  const { year, month, events } = input;
  const limit = input.limit ?? 4;
  const remaining = input.remaining ?? null;

  let pool: CompOffPool = "full";
  if (remaining) {
    if (remaining.full > 0) pool = "full";
    else if (remaining.half > 0) pool = "half";
    else if (remaining.quarter > 0) pool = "quarter";
    else return [];
  }
  const kind = COMP_OFF_POOL_KIND[pool];
  const issues = collectIssueDates(events);
  const holidays = new Set(
    events.filter((e) => e.kind === "holiday").map((e) => e.date),
  );
  const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const out: CompOffRecommendation[] = [];

  for (let day = 1; day <= last; day++) {
    const date = `${monthPrefix}-${String(day).padStart(2, "0")}`;
    const weekday = weekdayKst(date);
    if (weekday === 0 || weekday === 6) continue;
    if (holidays.has(date)) continue;
    if (events.some((e) => e.date === date && LEAVE_KINDS.includes(e.kind))) {
      continue;
    }
    const checks = evaluateLeaveRequest({
      date,
      kind,
      events,
      remaining: input.remaining
        ? { sub: input.remaining }
        : null,
      issueDates: issues,
    });
    if (checks.some((c) => c.severity === "block")) continue;
    if (
      checks.some(
        (c) =>
          (c.id === "exam-day" || c.id === "holiday-adjacent") &&
          c.severity === "warn",
      )
    ) {
      continue;
    }

    const reasons: string[] = [];
    let score = 40;
    const golden = weekday === 1 || weekday === 5;
    if (weekday === 1) {
      score += 24;
      reasons.push("월요일 골든스팟 — 주말과 이어 붙이기 좋아요");
    } else if (weekday === 5) {
      score += 24;
      reasons.push("금요일 골든스팟 — 주말과 이어 붙이기 좋아요");
    } else if (weekday === 2 || weekday === 4) {
      score += 6;
    }

    const weekendLink =
      (weekday === 1 && workedShiftOn(events, previousDateKey(date))) ||
      (weekday === 5 && workedShiftOn(events, nextDateKey(date)));
    if (weekendLink) {
      score += 8;
      reasons.push("앞뒤 주말 근무와 이어짐");
    }
    if (
      checks.some(
        (c) => c.id === "holiday-adjacent" && c.severity === "ok" &&
          c.message.includes("공휴일 근무자"),
      )
    ) {
      score += 6;
      reasons.push("공휴일 근무자 우선 적용");
    }
    if (reasons.length === 0) {
      reasons.push("평일 · 규정 충돌 없음");
    }

    out.push({ date, pool, kind, golden, score, reasons, checks });
  }

  return out
    .sort((a, b) => b.score - a.score || a.date.localeCompare(b.date))
    .slice(0, limit);
}

/** 대체휴무 사용 시 연결할 수 있는 '원근무일' 선택지 (UI용 라벨 포함) */
export function listUnusedEarnedShiftsForKind(
  events: CalendarEvent[],
  kind: LeaveRequestKind,
  publicHolidays?: Set<string>,
): EarnedCompOffSource[] {
  const pool = poolForLeaveKind(kind);
  if (!pool) return [];
  return listEarnedCompOffSources(events, publicHolidays).filter(
    (s) => s.pool === pool,
  );
}

/** 이 날짜가 이미 근무·휴무 이벤트를 갖고 있는지 (도장·추천 공통) */
export function hasWorkOrLeaveOn(
  events: CalendarEvent[],
  date: string,
): boolean {
  return events.some(
    (e) =>
      e.date === date &&
      (WORK_SHIFT_KINDS.includes(e.kind) || LEAVE_KINDS.includes(e.kind)),
  );
}
