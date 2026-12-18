import type { Task } from "@/lib/types";

/** 블록 탭 전용 식사 항목 — 제목은 이모지만 */
export const PLAN_MEAL_TASK_TITLE = "🍙";

export const PLAN_MEAL_BLOCKS = 2;

export function isPlanMealTask(task: Pick<Task, "title">): boolean {
  return task.title === PLAN_MEAL_TASK_TITLE;
}