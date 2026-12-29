import { FEATURE_TASK_LIST_RANK } from "@/lib/features";
import { isPlanMealTask } from "@/lib/plan-meal";
import { planEndHmFrom } from "@/lib/plan-blocks";
import { compareTasksForList } from "@/lib/task-order";
import type { Task } from "@/lib/types";

const SECTION_RANK = {
  pinned: 0,
  overdue: 1,
  active: 2,
  done: 3,
} as const;

function sectionForTask(task: Task, viewDay: string) {
  if (task.status === "done") return "done" as const;
  if (task.pinned) return "pinned" as const;
  const due = task.dueDate;
  if (due && due < viewDay) return "overdue" as const;
  return "active" as const;
}

function sortForAgenda(a: Task, b: Task, viewDay: string): number {
  const secA = sectionForTask(a, viewDay);
  const secB = sectionForTask(b, viewDay);
  const bySection = SECTION_RANK[secA] - SECTION_RANK[secB];
  if (bySection !== 0) return bySection;
  if (FEATURE_TASK_LIST_RANK) {
    return compareTasksForList(a, b, viewDay);
  }
  const byOrder = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (byOrder !== 0) return byOrder;
  return a.createdAt - b.createdAt;
}

/** 사이드바·목차용 — plan 블록 우선, 오늘 일시 다음, 없으면 미배치 */
export function agendaTimeLabel(task: Task, viewDay: string): string {
  const plan = planBlockTimeLabel(task);
  if (plan) return plan;
  if (task.scheduledDate === viewDay && task.scheduledTime) {
    return task.scheduledEndTime
      ? `${task.scheduledTime}~${task.scheduledEndTime}`
      : task.scheduledTime;
  }
  return "미배치";
}

export function planBlockTimeLabel(task: Task): string | null {
  if (!task.planStartTime || !task.planBlocks || task.planBlocks <= 0) {
    return null;
  }
  const end = planEndHmFrom(task.planStartTime, task.planBlocks);
  return `${task.planStartTime}–${end}`;
}

export function isTaskPlacedOnPlan(task: Task): boolean {
  return Boolean(task.planStartTime && task.planBlocks && task.planBlocks > 0);
}

/** 오늘 리스트에서 타임블록 미배치(완료·식사 제외) */
export function countUnplacedPlanTasks(tasks: Task[]): number {
  return tasks.filter(
    (task) =>
      !isPlanMealTask(task) &&
      task.status !== "done" &&
      !isTaskPlacedOnPlan(task),
  ).length;
}

export type DesktopTodayStats = {
  doneCount: number;
  totalCount: number;
  unplacedCount: number;
  /** 첫 번째 미완료 할 일 제목 (목차와 동일 정렬) */
  nextTitle: string | null;
};

export function desktopTodayStats(
  tasks: Task[],
  viewDay: string,
): DesktopTodayStats {
  const visible = tasks.filter((t) => !isPlanMealTask(t));
  const totalCount = visible.length;
  const doneCount = visible.filter((t) => t.status === "done").length;
  const unplacedCount = countUnplacedPlanTasks(visible);
  const next = pickAgendaTasks(visible, viewDay, 1)[0];
  return {
    doneCount,
    totalCount,
    unplacedCount,
    nextTitle: next?.title ?? null,
  };
}

/** 사이드바 「오늘 할 일」 — 미완료 위주, 최대 limit개 */
export function pickAgendaTasks(
  tasks: Task[],
  viewDay: string,
  limit: number,
): Task[] {
  const visible = tasks.filter(
    (task) => !isPlanMealTask(task) && task.status !== "done",
  );
  const sorted = [...visible].sort((a, b) => sortForAgenda(a, b, viewDay));
  return sorted.slice(0, limit);
}