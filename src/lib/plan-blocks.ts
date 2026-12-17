import { compareTasksForList } from "@/lib/task-order";
import type { Task } from "@/lib/types";

export const DEFAULT_PLAN_DAY_START = "08:30";
export const PLAN_SLOT_MINUTES = 30;
export const PLAN_TIMELINE_END = "22:00";

export const PLAN_BLOCK_PRESETS: { label: string; blocks: number }[] = [
  { label: "15분", blocks: 0.5 },
  { label: "30분", blocks: 1 },
  { label: "45분", blocks: 1.5 },
  { label: "60분", blocks: 2 },
  { label: "90분", blocks: 3 },
];

export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function minutesToHm(total: number): string {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatPlanRange(startHm: string, endHm: string): string {
  return `${startHm}–${endHm}`;
}

type FixedSpan = { start: number; end: number; taskId: string; title: string };

function fixedSpansForDay(tasks: Task[], viewDay: string): FixedSpan[] {
  const spans: FixedSpan[] = [];
  for (const t of tasks) {
    if (t.scheduledDate !== viewDay || !t.scheduledTime) continue;
    const start = hmToMinutes(t.scheduledTime);
    let end = start + PLAN_SLOT_MINUTES;
    if (
      t.scheduledEndTime &&
      t.scheduledEndTime > t.scheduledTime &&
      hmToMinutes(t.scheduledEndTime) > start
    ) {
      end = hmToMinutes(t.scheduledEndTime);
    }
    spans.push({ start, end, taskId: t.id, title: t.title });
  }
  return spans.sort((a, b) => a.start - b.start);
}

function overlapsFixed(cursor: number, end: number, fixed: FixedSpan[]): boolean {
  return fixed.some((f) => cursor < f.end && end > f.start);
}

function bumpPastFixed(cursor: number, fixed: FixedSpan[]): number {
  let c = cursor;
  for (const f of fixed) {
    if (c >= f.start && c < f.end) c = f.end;
  }
  return c;
}

export type PlanPlacement = {
  taskId: string;
  title: string;
  blocks: number;
  startHm: string;
  endHm: string;
  listRank?: number | null;
};

/** 고정 일정을 비키며 순위→시간 순으로 블록 자동 배치 */
export function autoPlacePlanBlocks(
  tasks: Task[],
  viewDay: string,
  dayStartHm = DEFAULT_PLAN_DAY_START,
): { placements: PlanPlacement[]; fixed: FixedSpan[] } {
  const fixed = fixedSpansForDay(tasks, viewDay);
  const endLimit = hmToMinutes(PLAN_TIMELINE_END);

  const planTasks = tasks
    .filter((t) => t.status !== "done" && (t.planBlocks ?? 0) > 0)
    .sort((a, b) => compareTasksForList(a, b, viewDay));

  let cursor = hmToMinutes(dayStartHm);
  const placements: PlanPlacement[] = [];

  for (const task of planTasks) {
    const blocks = Number(task.planBlocks);
    if (!blocks || blocks <= 0) continue;
    const durationMin = Math.round(blocks * PLAN_SLOT_MINUTES);
    cursor = bumpPastFixed(cursor, fixed);
    let start = cursor;
    let end = start + durationMin;

    while (overlapsFixed(start, end, fixed)) {
      const blocker = fixed.find((f) => start < f.end && end > f.start);
      if (!blocker) break;
      start = blocker.end;
      end = start + durationMin;
    }

    if (end > endLimit) break;

    placements.push({
      taskId: task.id,
      title: task.title,
      blocks,
      startHm: minutesToHm(start),
      endHm: minutesToHm(end),
      listRank: task.listRank,
    });
    cursor = end;
  }

  return { placements, fixed };
}

export function timelineTicks(
  startHm: string,
  endHm: string,
  stepMin = 30,
): string[] {
  const out: string[] = [];
  for (let m = hmToMinutes(startHm); m <= hmToMinutes(endHm); m += stepMin) {
    out.push(minutesToHm(m));
  }
  return out;
}