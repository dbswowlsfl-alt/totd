import {
  countsAsNightShiftForm,
  isExamDayNightShift,
} from "@/lib/exam-day-policy";
import { isKoreanHoliday } from "@/lib/korean-holidays";
import type { CalendarEvent, CalendarEventKind, WorkForm } from "@/lib/types";

export const WORK_FORM_OPTIONS: {
  id: WorkForm;
  label: string;
  group: "work" | "leave";
}[] = [
  { id: "day_office", label: "일근", group: "work" },
  { id: "day_remote", label: "일근", group: "work" },
  { id: "night_remote", label: "야근", group: "work" },
  { id: "night_out", label: "야출", group: "work" },
  { id: "exam_day", label: "시험일", group: "work" },
  { id: "other", label: "기타", group: "work" },
  { id: "annual", label: "연차", group: "leave" },
  { id: "half", label: "반차", group: "leave" },
  { id: "quarter", label: "반반차", group: "leave" },
  { id: "sub_full", label: "대체휴무", group: "leave" },
  { id: "sub_half", label: "대체반차", group: "leave" },
  { id: "sub_quarter", label: "대체반반차", group: "leave" },
];

export const LEAVE_FORM_OPTIONS = WORK_FORM_OPTIONS.filter(
  (o) => o.group === "leave",
);

/** 1단계: 연차 / 반차 / 반반차 / 대체 */
export const LEAVE_ROOT_OPTIONS: {
  id: "annual" | "half" | "quarter" | "sub";
  label: string;
}[] = [
  { id: "annual", label: "연차" },
  { id: "half", label: "반차" },
  { id: "quarter", label: "반반차" },
  { id: "sub", label: "대체" },
];

/** 대체 고르면 2단계 */
export const SUB_LEAVE_OPTIONS: { id: WorkForm; label: string }[] = [
  { id: "sub_full", label: "대체휴무" },
  { id: "sub_half", label: "대체반차" },
  { id: "sub_quarter", label: "대체반반차" },
];

export const WORK_FORM_LABEL: Record<WorkForm, string> = {
  day_office: "일근·출근",
  day_remote: "일근·재택",
  night_remote: "야근·재택",
  night_out: "야출",
  exam_day: "시험일",
  other: "기타",
  annual: "연차",
  half: "반차",
  quarter: "반반차",
  sub_full: "대체휴무",
  sub_half: "대체반차",
  sub_quarter: "대체반반차",
};

/**
 * 교육사업팀 근무시간표
 * 평일 일근 08:30–17:30 / 야근(회사→이동→재택) / 야출 13:30–17:30
 * 주말·공휴일 일근 09–17 재택 / 야근 17–25 재택 / 야출 12:00–17:30
 */
export const SCHEDULE_HOURS = {
  weekday: {
    day: { start: "08:30", end: "17:30", hours: 8 },
    nightOffice: { start: "09:00", end: "15:00" },
    nightMove: { start: "15:00", end: "18:00" },
    nightRemote: { start: "18:00", end: "25:00" },
    nightOut: { start: "13:30", end: "17:30", hours: 4 },
    /** 금요일 야근 → 대체반차 1건 (4H) */
    fridayNightSubHours: 4,
  },
  weekend: {
    day: { start: "09:00", end: "17:00", hours: 8 },
    night: { start: "17:00", end: "25:00", hours: 8 },
    nightOut: { start: "12:00", end: "17:30", hours: 5.5 },
  },
} as const;

const LEAVE_FRACTION: Partial<Record<WorkForm, number>> = {
  annual: 1,
  half: 0.5,
  quarter: 0.25,
  sub_full: 1,
  sub_half: 0.5,
  sub_quarter: 0.25,
};

export function isLeaveForm(form: WorkForm): boolean {
  return form in LEAVE_FRACTION;
}

export function leavePayFraction(form: WorkForm): number {
  return LEAVE_FRACTION[form] ?? 0;
}

/** 반차·반반차·대체반차·대체반반차는 오전/오후 필요 */
export function needsLeaveSlot(form: WorkForm): boolean {
  return (
    form === "half" ||
    form === "quarter" ||
    form === "sub_half" ||
    form === "sub_quarter"
  );
}

/** 하루 통으로 쉼 → zzz 쉬는 화면 (연차·대체휴무) */
export function isFullDayLeave(form: WorkForm): boolean {
  return form === "annual" || form === "sub_full";
}

/** 반나절만 쉼 → 출근은 하되 늦게/일찍 (할 일 페이지) */
export function isPartialLeave(form: WorkForm): boolean {
  return needsLeaveSlot(form);
}

/** KST calendar weekday 0=Sun … 6=Sat */
export function weekdayKst(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

export function isWeekendKst(dateKey: string): boolean {
  const w = weekdayKst(dateKey);
  return w === 0 || w === 6;
}

/** 해당 날짜가 속한 달의 평일(월~금) 날짜 키 */
export function weekdayKeysInSameMonth(dateKey: string): string[] {
  const [y, m] = dateKey.split("-").map(Number);
  if (!y || !m) return [];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const month = String(m).padStart(2, "0");
  const keys: string[] = [];
  for (let d = 1; d <= last; d++) {
    const key = `${y}-${month}-${String(d).padStart(2, "0")}`;
    if (!isWeekendKst(key)) keys.push(key);
  }
  return keys;
}

/** 짧은 요일+일 라벨 (예: 월 15) */
export function shortWeekdayLabel(dateKey: string): string {
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  return `${names[weekdayKst(dateKey)]!} ${Number(dateKey.slice(8))}`;
}

export function isFridayKst(dateKey: string): boolean {
  return weekdayKst(dateKey) === 5;
}

export function previousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function nextDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/** 일~토 7일 날짜 키 반환 */
export function weekKeysFor(dateKey: string): string[] {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!));
  const start = new Date(utc);
  start.setUTCDate(utc.getUTCDate() - utc.getUTCDay());
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(start);
    x.setUTCDate(start.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

/** 일요일 야근 → 다음날(월요일) 야출 자동 등록 대상 */
export function sundayNightFollowUp(
  dateKey: string,
  kind: CalendarEventKind,
): { date: string; kind: "work_night_out"; title: string } | null {
  if (kind !== "work_night") return null;
  if (weekdayKst(dateKey) !== 0) return null;
  return {
    date: nextDateKey(dateKey),
    kind: "work_night_out",
    title: "야출",
  };
}

/** 시험일(야근) 또는 일요일 야근 → 다음날 야출 캘린더 등록. 다음 날이 공휴일이면 건너뛴다. */
export function calendarNightOutFollowUp(
  dateKey: string,
  kind: CalendarEventKind,
): { date: string; kind: "work_night_out"; title: string } | null {
  const next = nextDateKey(dateKey);
  if (isKoreanHoliday(next)) return null;
  if (kind === "work_exam" && isExamDayNightShift()) {
    return {
      date: next,
      kind: "work_night_out",
      title: "야출",
    };
  }
  return sundayNightFollowUp(dateKey, kind);
}

/**
 * 캘린더에 찍힌 근무 칩의 기준 근무 시간 (실제 출퇴근 기록이 없을 때 보여주는 기준선).
 * 일요일(주말) 시험일은 17:00–25:00 고정.
 */
export function shiftBaselineLabel(
  kind: CalendarEventKind,
  dateKey: string,
): string {
  const weekend = isWeekendKst(dateKey);
  switch (kind) {
    case "work_day":
      return weekend ? "09:00–17:00" : "08:30–17:30";
    case "work_night":
      return weekend ? "17:00–25:00" : "18:00–25:00";
    case "work_night_out": {
      const afterSunday = weekdayKst(previousDateKey(dateKey)) === 0;
      return weekend || afterSunday ? "12:00–17:30" : "13:30–17:30";
    }
    case "work_exam":
      return weekend ? "17:00–25:00" : "18:00–25:00";
    default:
      return "";
  }
}

export type WorkChoice = {
  id: WorkForm;
  label: string;
};

/**
 * 주말 → 무조건 재택, 일근/야근만
 * 평일 + 전날 평일 야근 → 야출 고정
 * 월요일 + 전날(일요일) 야근 → 야출 고정 (12:00–17:30)
 * 평일 → 일근(출근) / 야근
 */
export function workChoicesForDay(
  dateKey: string,
  previousWorkForm: WorkForm | null,
): {
  choices: WorkChoice[];
  locked: boolean;
  note: string;
  defaultForm: WorkForm;
} {
  const weekend = isWeekendKst(dateKey);
  const prevKey = previousDateKey(dateKey);
  const prevWasSunday = weekdayKst(prevKey) === 0;
  const prevWasWeekdayNight =
    countsAsNightShiftForm(previousWorkForm) && !isWeekendKst(prevKey);
  const prevWasSundayNight =
    countsAsNightShiftForm(previousWorkForm) && prevWasSunday;
  // 평일 야근·시험일(야근) 다음날, 또는 일요일 야근 → 월요일 야출
  const forcedNightOut =
    !weekend &&
    countsAsNightShiftForm(previousWorkForm) &&
    (prevWasWeekdayNight || prevWasSundayNight);

  if (forcedNightOut) {
    const sundayAfter = prevWasSundayNight;
    return {
      choices: [{ id: "night_out", label: "야출" }],
      locked: true,
      note: sundayAfter
        ? "일요일 야근 다음날 → 야출(12:00–17:30)로 고정돼요"
        : "전날 평일 야근 → 오늘은 야출(13:30–17:30)로 고정돼요",
      defaultForm: "night_out",
    };
  }

  if (weekend) {
    return {
      choices: [
        { id: "day_remote", label: "일근" },
        { id: "night_remote", label: "야근" },
        { id: "exam_day", label: "시험일" },
        { id: "other", label: "기타" },
      ],
      locked: false,
      note: "주말·공휴일 재택 · 일근 09–17(8H) / 야근·시험일 17–25(8H) → 대체휴무 1건 · 기타(외근·이슈)",
      defaultForm: "day_remote",
    };
  }

  return {
    choices: [
      { id: "day_office", label: "일근" },
      { id: "night_remote", label: "야근" },
      { id: "exam_day", label: "시험일" },
      { id: "other", label: "기타" },
    ],
    locked: false,
    note: isFridayKst(dateKey)
      ? "평일 일근 08:30–17:30 · 금요일 야근은 대체반차 1건(4H) · 기타(외근·이슈)"
      : "평일 일근 08:30–17:30 · 야근은 회사→이동→재택(18–25) · 기타(외근·이슈)",
    defaultForm: "day_office",
  };
}

export function workFormToEventKind(form: WorkForm): CalendarEventKind {
  switch (form) {
    case "day_office":
    case "day_remote":
      return "work_day";
    case "night_remote":
      return "work_night";
    case "night_out":
      return "work_night_out";
    case "exam_day":
      return "work_exam";
    case "other":
      return "other";
    case "annual":
      return "annual_leave";
    case "half":
      return "half_day";
    case "quarter":
      return "quarter_day";
    case "sub_full":
      return "substitute_holiday";
    case "sub_half":
      return "substitute_half";
    case "sub_quarter":
      return "substitute_quarter";
    default:
      return "other";
  }
}

export function eventKindToWorkForm(
  kind: CalendarEventKind,
  dateKey: string,
): WorkForm | null {
  if (kind === "work_day") {
    return isWeekendKst(dateKey) ? "day_remote" : "day_office";
  }
  if (kind === "work_night") return "night_remote";
  if (kind === "work_night_out") return "night_out";
  if (kind === "work_exam") return "exam_day";
  if (kind === "other") return "other";
  if (kind === "annual_leave") return "annual";
  if (kind === "half_day") return "half";
  if (kind === "quarter_day") return "quarter";
  if (kind === "substitute_holiday") return "sub_full";
  if (kind === "substitute_half") return "sub_half";
  if (kind === "substitute_quarter") return "sub_quarter";
  return null;
}

/** 전날 근무 일정으로 야출 강제 여부 판단 */
export function previousWorkFormFromEvents(
  events: CalendarEvent[],
  dateKey: string,
): WorkForm | null {
  const prev = previousDateKey(dateKey);
  const work = events.find(
    (e) =>
      e.date === prev &&
      (e.kind === "work_day" ||
        e.kind === "work_night" ||
        e.kind === "work_night_out" ||
        e.kind === "work_exam"),
  );
  return work ? eventKindToWorkForm(work.kind, prev) : null;
}

export function formatScheduleHint(form: WorkForm, dateKey?: string): string {
  const weekend = dateKey ? isWeekendKst(dateKey) : false;
  if (isLeaveForm(form)) {
    const f = leavePayFraction(form);
    if (form.startsWith("sub_")) {
      if (f === 1) return "대체휴무 1건 사용 · 반차로 쪼개기 불가";
      if (f === 0.5) return "대체반차 1건 사용";
      return "대체반반차 1건 사용";
    }
    if (f === 1) return "연차 1일 사용";
    if (f === 0.5) return "연차 반차(0.5) · 오전/오후";
    return "연차 반반차(0.25)";
  }
  if (form === "other") {
    return "외근·이슈 등 · 시간은 메모로 남겨 주세요";
  }
  if (form === "night_out") {
    const afterSundayNight =
      dateKey && weekdayKst(previousDateKey(dateKey)) === 0;
    return afterSundayNight || weekend
      ? "야출 12:00–17:30 (일요일 야근 후)"
      : "야출 13:30–17:30 · 이후 반차/대체반차 사용 불가";
  }
  if (form === "exam_day") {
    if (isExamDayNightShift()) {
      if (weekend) return "주말 시험일 야근 17:00–25:00 재택 · 8H → 대체휴무 1건 · 다음날(월) 야출은 공휴일이면 제외";
      if (dateKey && isFridayKst(dateKey)) {
        return "시험일 야근 09–15 회사 / 15–18 이동·식사 / 18–25 재택 · 금요일 대체반차 1건";
      }
      return "시험일 야근 · 회사→이동→재택(18–25) · 다음날 야출 자동";
    }
    if (weekend) return "주말 시험일 09:00–17:00 · 8H → 대체휴무 1건";
    return "시험일 근무 · 일근과 같은 시간";
  }
  if (form === "night_remote") {
    if (weekend) return "주말 야근 17:00–25:00 재택 · 8H → 대체휴무 1건";
    if (dateKey && isFridayKst(dateKey))
      return "금요일 야근 · 4H 대체반차 1건 발생";
    return "야근 · 09–15 회사 / 15–18 이동·식사 / 18–25 재택";
  }
  if (form === "day_remote") {
    return weekend
      ? "주말 일근 09:00–17:00 재택 · 8H → 대체휴무 1건"
      : "일근·재택";
  }
  return "일근·출근 08:30–17:30";
}
