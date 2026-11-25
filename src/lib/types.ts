export type TaskStatus = "todo" | "doing" | "done";

export type Task = {
  id: string;
  title: string;
  time: string;
  status: TaskStatus;
  createdAt: number;
};

export type WorkForm =
  | "day_office"
  | "day_remote"
  | "night_remote"
  | "night_out"
  | "other"
  | "annual"
  | "half"
  | "quarter"
  | "sub_full"
  | "sub_half"
  | "sub_quarter";

export type LeaveSlot = "am" | "pm";

export type Learning = {
  id: string;
  body: string;
  tip: string;
  createdAt: number;
};

export type DayLog = {
  date: string;
  workForm: WorkForm;
  leaveSlot: LeaveSlot | null;
  clockInAt: string | null;
  clockInMessage: string | null;
  clockOutAt: string | null;
  clockOutMessage: string | null;
  clockOutSummary: string | null;
  /** @deprecated 하위 호환용 — learnings 본문을 줄바꿈으로 이은 값 */
  learned: string;
  learnings: Learning[];
  tasks: Task[];
};

export type CalendarDay = {
  date: string;
  taskCount: number;
  doneCount: number;
  hasLearned: boolean;
  clockedIn: boolean;
  clockedOut: boolean;
};

export type Tip = {
  id: string;
  date: string;
  tip: string;
  body: string;
};

export type SalarySettings = {
  annualSalary: number;
  workHoursPerDay: number;
  workDaysPerMonth: number;
  taxRate: number;
  payday: number;
};

export type CalendarEventCategory = "work" | "personal";

export type CalendarEventKind =
  | "work_day"
  | "work_night"
  | "work_night_out"
  | "holiday"
  | "annual_leave"
  | "substitute_holiday"
  | "substitute_half"
  | "substitute_quarter"
  | "half_day"
  | "quarter_day"
  | "other"
  | "personal";

export type CalendarEvent = {
  id: string;
  date: string;
  kind: CalendarEventKind;
  title: string;
  sourceDay: string | null;
  startTime: string;
  leaveSlot: LeaveSlot | null;
};

export type BusyLevel = "empty" | "light" | "normal" | "busy";

export const EVENT_KIND_LABEL: Record<CalendarEventKind, string> = {
  work_day: "일근",
  work_night: "야근",
  work_night_out: "야출",
  holiday: "휴무",
  annual_leave: "연차",
  substitute_holiday: "대체휴무",
  substitute_half: "대체반차",
  substitute_quarter: "대체반반차",
  half_day: "반차",
  quarter_day: "반반차",
  other: "기타",
  personal: "개인",
};

export const WORK_EVENT_KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_night_out",
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "half_day",
  "quarter_day",
  "other",
];

export const PERSONAL_EVENT_KINDS: CalendarEventKind[] = ["personal"];

export function eventCategory(kind: CalendarEventKind): CalendarEventCategory {
  return kind === "personal" ? "personal" : "work";
}

export function isSubstituteEventKind(kind: CalendarEventKind): boolean {
  return (
    kind === "substitute_holiday" ||
    kind === "substitute_half" ||
    kind === "substitute_quarter"
  );
}

export function busyLevel(taskCount: number): BusyLevel {
  if (taskCount <= 0) return "empty";
  if (taskCount <= 2) return "light";
  if (taskCount <= 5) return "normal";
  return "busy";
}
