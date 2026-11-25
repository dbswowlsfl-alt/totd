import type { WorkForm } from "@/lib/types";

export const WORK_FORM_OPTIONS: {
  id: WorkForm;
  label: string;
  group: "work" | "leave";
}[] = [
  { id: "day_office", label: "일근·출근", group: "work" },
  { id: "day_remote", label: "일근·재택", group: "work" },
  { id: "night_remote", label: "야근·재택", group: "work" },
  { id: "night_out", label: "야출", group: "work" },
  { id: "annual", label: "연차", group: "leave" },
  { id: "half", label: "반차", group: "leave" },
  { id: "quarter", label: "반반차", group: "leave" },
  { id: "sub_full", label: "대체휴무", group: "leave" },
  { id: "sub_half", label: "대체반차", group: "leave" },
  { id: "sub_quarter", label: "대체반반차", group: "leave" },
];

export const WORK_FORM_LABEL: Record<WorkForm, string> = Object.fromEntries(
  WORK_FORM_OPTIONS.map((o) => [o.id, o.label]),
) as Record<WorkForm, string>;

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

/** Default 일근 window hint (동기부여용, 급여는 단순 시급 계산). */
export function formatScheduleHint(form: WorkForm): string {
  if (isLeaveForm(form)) {
    const f = leavePayFraction(form);
    if (f === 1) return "유급 하루치로 대충 적립";
    if (f === 0.5) return "유급 반나절(0.5)로 적립";
    return "유급 반반차(0.25)로 적립";
  }
  if (form === "night_out") return "야출 · 시간은 출근~퇴근으로 적립";
  if (form === "night_remote") return "야근 · 시간은 출근~퇴근으로 적립";
  if (form === "day_remote") return "일근 재택 · 기본 08:30–17:30 감각";
  return "일근 출근 · 기본 08:30–17:30 감각";
}
