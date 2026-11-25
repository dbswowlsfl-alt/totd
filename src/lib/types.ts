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
  | "annual"
  | "half"
  | "quarter"
  | "sub_full"
  | "sub_half"
  | "sub_quarter";

export type DayLog = {
  date: string;
  workForm: WorkForm;
  clockInAt: string | null;
  clockInMessage: string | null;
  clockOutAt: string | null;
  clockOutMessage: string | null;
  clockOutSummary: string | null;
  learned: string;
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
  date: string;
  learned: string;
};

export type SalarySettings = {
  annualSalary: number;
  workHoursPerDay: number;
  workDaysPerMonth: number;
  taxRate: number;
  payday: number;
};

export type CalendarEventKind =
  | "holiday"
  | "annual_leave"
  | "substitute_holiday"
  | "half_day"
  | "other";

export type CalendarEvent = {
  id: string;
  date: string;
  kind: CalendarEventKind;
  title: string;
};

export type BusyLevel = "empty" | "light" | "normal" | "busy";

export const EVENT_KIND_LABEL: Record<CalendarEventKind, string> = {
  holiday: "휴무",
  annual_leave: "연차",
  substitute_holiday: "대체휴무",
  half_day: "반차",
  other: "기타",
};

export function busyLevel(taskCount: number): BusyLevel {
  if (taskCount <= 0) return "empty";
  if (taskCount <= 2) return "light";
  if (taskCount <= 5) return "normal";
  return "busy";
}
