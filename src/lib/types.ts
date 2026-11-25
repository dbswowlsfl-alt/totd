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
  tasks: Task[];
};
