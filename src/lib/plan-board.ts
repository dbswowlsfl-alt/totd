import {
  DEFAULT_PLAN_DAY_START,
  PLAN_SLOT_MINUTES,
  PLAN_TIMELINE_END,
  hmToMinutes,
  minutesToHm,
  type PlanPlacement,
} from "@/lib/plan-blocks";
import type { Task } from "@/lib/types";

export type PlanBoardItem = {
  taskId: string;
  startSlot: number;
  blocks: number;
  lane?: 0 | 1;
};

export type PlanBoard = {
  v: 1;
  items: PlanBoardItem[];
};

export function emptyPlanBoard(): PlanBoard {
  return { v: 1, items: [] };
}

export function parsePlanBoard(raw: unknown): PlanBoard | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as { v?: unknown; items?: unknown };
  if (o.v !== 1 || !Array.isArray(o.items)) return null;
  const items: PlanBoardItem[] = [];
  for (const row of o.items) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const taskId = typeof r.taskId === "string" ? r.taskId : "";
    const startSlot = Number(r.startSlot);
    const blocks = Number(r.blocks);
    if (!taskId || !Number.isFinite(startSlot) || !Number.isFinite(blocks)) {
      continue;
    }
    const laneRaw = r.lane;
    const lane =
      laneRaw === 0 || laneRaw === 1 ? (laneRaw as 0 | 1) : undefined;
    items.push({
      taskId,
      startSlot: Math.max(0, Math.floor(startSlot)),
      blocks: Math.max(0.5, Math.min(24, Math.round(blocks * 2) / 2)),
      lane,
    });
  }
  return { v: 1, items };
}

export function planBoardOnTimelineIds(board: PlanBoard | null | undefined): Set<string> {
  return new Set((board?.items ?? []).map((i) => i.taskId));
}

export function hmToStartSlot(hm: string, dayStartHm: string): number {
  const delta = hmToMinutes(hm) - hmToMinutes(dayStartHm);
  return Math.max(0, Math.round(delta / PLAN_SLOT_MINUTES));
}

export function startSlotToHm(slot: number, dayStartHm: string): string {
  return minutesToHm(hmToMinutes(dayStartHm) + slot * PLAN_SLOT_MINUTES);
}

/** tasks.plan_start_time 에서 보드 마이그레이션 */
export function planBoardFromLegacyTasks(
  tasks: Task[],
  viewDay: string,
  dayStartHm = DEFAULT_PLAN_DAY_START,
): PlanBoard {
  const items: PlanBoardItem[] = [];
  for (const t of tasks) {
    if (!t.planStartTime || !(t.planBlocks && t.planBlocks > 0)) continue;
    if (t.scheduledDate === viewDay && t.scheduledTime) continue;
    items.push({
      taskId: t.id,
      startSlot: hmToStartSlot(t.planStartTime, dayStartHm),
      blocks: Number(t.planBlocks),
      lane:
        t.planLaneIndex === 0 || t.planLaneIndex === 1
          ? t.planLaneIndex
          : undefined,
    });
  }
  return { v: 1, items };
}

export function placementsFromPlanBoard(
  board: PlanBoard,
  tasks: Task[],
  dayStartHm: string,
  endHm = PLAN_TIMELINE_END,
): PlanPlacement[] {
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const endLimit = hmToMinutes(endHm);
  const dayStart = hmToMinutes(dayStartHm);
  const placements: PlanPlacement[] = [];

  for (const item of board.items) {
    const task = taskById.get(item.taskId);
    if (!task) continue;
    const blocks = item.blocks;
    const start = dayStart + item.startSlot * PLAN_SLOT_MINUTES;
    const end = start + Math.round(blocks * PLAN_SLOT_MINUTES);
    if (end > endLimit) continue;
    placements.push({
      taskId: task.id,
      title: task.title,
      blocks,
      startHm: minutesToHm(start),
      endHm: minutesToHm(end),
      listRank: task.listRank,
      manual: true,
    });
  }
  return placements;
}

export function upsertPlanBoardItem(
  board: PlanBoard,
  item: PlanBoardItem,
): PlanBoard {
  const rest = board.items.filter((i) => i.taskId !== item.taskId);
  return { v: 1, items: [...rest, item] };
}

export function removePlanBoardItem(board: PlanBoard, taskId: string): PlanBoard {
  return {
    v: 1,
    items: board.items.filter((i) => i.taskId !== taskId),
  };
}

/** 왼쪽 시간축 — 30분마다 짧은 눈금 (정각 라벨 제외) */
export function planTimelineHalfHourMarkMinutes(
  dayStartHm: string,
  endHm: string,
): number[] {
  const start = hmToMinutes(dayStartHm);
  const end = hmToMinutes(endHm);
  const out: number[] = [];
  let m = start + PLAN_SLOT_MINUTES;
  while (m <= end) {
    if (m % 60 !== 0) out.push(m);
    m += PLAN_SLOT_MINUTES;
  }
  return out;
}