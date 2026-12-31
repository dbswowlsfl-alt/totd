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

/**
 * 사이드바·목차용 시간 라벨 — 오늘 실제 일시(캘린더·일정으로 잡힌 시간)만 표시한다.
 * 타임블록(plan_blocks) 배치는 스티커 보드 전용이라 여기에 시간을 표시하지 않는다.
 */
export function agendaTimeLabel(task: Task, viewDay: string): string {
  if (task.scheduledDate === viewDay && task.scheduledTime) {
    return task.scheduledEndTime
      ? `${task.scheduledTime}~${task.scheduledEndTime}`
      : task.scheduledTime;
  }
  return "";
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