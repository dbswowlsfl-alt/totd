import type { WorkForm } from "@/lib/types";

export const WORK_FORM_OPTIONS: {
  id: WorkForm;
  label: string;
  group: "work" | "leave";
}[] = [
  { id: "day_office", label: "일근", group: "work" },
  { id: "day_remote", label: "일근", group: "work" },
  { id: "night_remote", label: "야근", group: "work" },
  { id: "night_out", label: "야출", group: "work" },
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

export const WORK_FORM_LABEL: Record<WorkForm, string> = {
  day_office: "일근·출근",
  day_remote: "일근·재택",
  night_remote: "야근·재택",
  night_out: "야출",
  annual: "연차",
  half: "반차",
  quarter: "반반차",
  sub_full: "대체휴무",
  sub_half: "대체반차",
  sub_quarter: "대체반반차",
};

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

/** KST calendar weekday 0=Sun … 6=Sat */
export function weekdayKst(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

export function isWeekendKst(dateKey: string): boolean {
  const w = weekdayKst(dateKey);
  return w === 0 || w === 6;
}

export function previousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export type WorkChoice = {
  id: WorkForm;
  label: string;
};

/**
 * 주말 → 무조건 재택, 일근/야근만
 * 평일 + 전날(평일) 야근 → 야출 고정
 * 평일 → 일근(출근) / 야근
 */
export function workChoicesForDay(
  dateKey: string,
  previousWorkForm: WorkForm | null,
): { choices: WorkChoice[]; locked: boolean; note: string; defaultForm: WorkForm } {
  const weekend = isWeekendKst(dateKey);
  const prevWeekend = previousWorkForm
    ? isWeekendKst(previousDateKey(dateKey))
    : true;
  const forcedNightOut =
    !weekend && previousWorkForm === "night_remote" && !prevWeekend;

  if (forcedNightOut) {
    return {
      choices: [{ id: "night_out", label: "야출" }],
      locked: true,
      note: "전날 평일 야근 → 오늘은 야출로 고정돼요",
      defaultForm: "night_out",
    };
  }

  if (weekend) {
    return {
      choices: [
        { id: "day_remote", label: "일근" },
        { id: "night_remote", label: "야근" },
      ],
      locked: false,
      note: "주말·휴일 근무는 재택이에요. 일근 / 야근만 고르면 돼요",
      defaultForm: "day_remote",
    };
  }

  return {
    choices: [
      { id: "day_office", label: "일근" },
      { id: "night_remote", label: "야근" },
    ],
    locked: false,
    note: "평일 일근은 출근(08:30–17:30), 야근은 재택 야근 스케줄이에요",
    defaultForm: "day_office",
  };
}

export function formatScheduleHint(form: WorkForm): string {
  if (isLeaveForm(form)) {
    const f = leavePayFraction(form);
    if (f === 1) return "유급 하루치로 대충 적립";
    if (f === 0.5) return "유급 반나절(0.5)로 적립";
    return "유급 반반차(0.25)로 적립";
  }
  if (form === "night_out") return "야출 · 출근~퇴근 시간으로 적립";
  if (form === "night_remote") return "야근 · 출근~퇴근 시간으로 적립";
  if (form === "day_remote") return "일근·재택";
  return "일근·출근 · 08:30–17:30";
}
