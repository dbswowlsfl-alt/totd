export type TaskStatus = "todo" | "doing" | "done";

export type Task = {
  id: string;
  title: string;
  time: string;
  status: TaskStatus;
  createdAt: number;
};

export type DayLog = {
  date: string;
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

export type BusyLevel = "empty" | "light" | "normal" | "busy";

export function busyLevel(taskCount: number): BusyLevel {
  if (taskCount <= 0) return "empty";
  if (taskCount <= 2) return "light";
  if (taskCount <= 5) return "normal";
  return "busy";
}
