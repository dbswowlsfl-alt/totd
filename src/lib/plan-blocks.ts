import { isPlanMealTask } from "@/lib/plan-meal";
import { compareTasksForList } from "@/lib/task-order";
import type { Task } from "@/lib/types";

export const DEFAULT_PLAN_DAY_START = "08:30";
export const PLAN_SLOT_MINUTES = 30;
/** 실행 블록 타임라인 표시 끝 (스크롤 과다 방지) */
export const PLAN_TIMELINE_END = "18:30";

/** 낮 타임라인에서 야근 전환 이모지 위치 */
export const PLAN_EVENING_ENTRY_MARK = "17:30";

/** 블록 탭 야근(18시 이후) 구간 */
export const PLAN_EVENING_START = "18:00";
/** 야근 타임라인 끝 (25:00 = 새벽 1시) */
export const PLAN_EVENING_END = "25:00";

export function planEveningSplitMinutes(): number {
  return hmToMinutes(PLAN_EVENING_START);
}

export function planBlockStartsInEvening(startHm: string): boolean {
  return hmToMinutes(startHm) >= planEveningSplitMinutes();
}

export type PlanTimelineWindow = {
  startHm: string;
  endHm: string;
};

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
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatPlanRange(startHm: string, endHm: string): string {
  return `${startHm}–${endHm}`;
}

export function planEndHmFrom(startHm: string, blocks: number): string {
  return minutesToHm(hmToMinutes(startHm) + blocks * PLAN_SLOT_MINUTES);
}

export function snapYToStartHm(
  offsetY: number,
  dayStartHm = DEFAULT_PLAN_DAY_START,
  pxPerSlot = 28,
  padPx = 0,
): string {
  const dayStart = hmToMinutes(dayStartHm);
  const adjusted = Math.max(0, offsetY - padPx);
  const slot = Math.max(0, Math.round(adjusted / pxPerSlot));
  return minutesToHm(dayStart + slot * PLAN_SLOT_MINUTES);
}

export function blocksFromHeightPx(heightPx: number, pxPerSlot = 28): number {
  const raw = heightPx / pxPerSlot;
  return Math.max(0.5, Math.min(24, Math.round(raw * 2) / 2));
}

export type PlanFixedSpan = {
  start: number;
  end: number;
  taskId: string;
  title: string;
};

export function fixedSpansForDay(
  tasks: Task[],
  viewDay: string,
): PlanFixedSpan[] {
  const spans: PlanFixedSpan[] = [];
  for (const t of tasks) {
    if (isPlanMealTask(t)) continue;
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

function overlapsFixed(
  cursor: number,
  end: number,
  fixed: PlanFixedSpan[],
): boolean {
  return fixed.some((f) => cursor < f.end && end > f.start);
}

function bumpPastFixed(cursor: number, fixed: PlanFixedSpan[]): number {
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
  /** 사용자가 실행 블록에서 시작 시각을 지정함 */
  manual?: boolean;
};

type MinuteSpan = { start: number; end: number };

function placementToSpan(p: PlanPlacement): MinuteSpan {
  return { start: hmToMinutes(p.startHm), end: hmToMinutes(p.endHm) };
}

function overlapsAny(start: number, end: number, spans: MinuteSpan[]): boolean {
  return spans.some((s) => start < s.end && end > s.start);
}

function bumpPastSpans(cursor: number, spans: MinuteSpan[]): number {
  let c = cursor;
  let moved = true;
  while (moved) {
    moved = false;
    for (const s of spans) {
      if (c >= s.start && c < s.end) {
        c = s.end;
        moved = true;
      }
    }
  }
  return c;
}

export function buildPlanObstacles(
  fixed: PlanFixedSpan[],
  placements: PlanPlacement[],
  excludeTaskId?: string,
): MinuteSpan[] {
  return [
    ...fixed
      .filter((f) => f.taskId !== excludeTaskId)
      .map((f) => ({ start: f.start, end: f.end })),
    ...placements
      .filter((p) => p.taskId !== excludeTaskId)
      .map(placementToSpan),
  ];
}

/** 다른 막대·일정과 겹치지 않게 빈 칸까지 밀어 스냅 */
export function resolveSpanStartMinutes(
  desiredStart: number,
  durationMin: number,
  obstacles: MinuteSpan[],
): number | null {
  const endLimit = hmToMinutes(PLAN_TIMELINE_END);
  let start = desiredStart;
  for (let i = 0; i < 48; i++) {
    start = bumpPastSpans(start, obstacles);
    const end = start + durationMin;
    if (end > endLimit) return null;
    if (!overlapsAny(start, end, obstacles)) return start;
    const block = obstacles
      .filter((o) => start < o.end && end > o.start)
      .sort((a, b) => a.end - b.end)[0];
    if (!block) return null;
    start = block.end;
  }
  return null;
}

/** 실행 블록 배치 (고정 일정 + 다른 블록 비키기) */
export function resolvePlanStartMinutes(
  desiredStart: number,
  durationMin: number,
  fixed: PlanFixedSpan[],
  placements: PlanPlacement[],
  excludeTaskId?: string,
): number | null {
  return resolveSpanStartMinutes(
    desiredStart,
    durationMin,
    buildPlanObstacles(fixed, placements, excludeTaskId),
  );
}

/** 수동 시작 시각 + 나머지 자동 배치 */
export function autoPlacePlanBlocks(
  tasks: Task[],
  viewDay: string,
  dayStartHm = DEFAULT_PLAN_DAY_START,
): { placements: PlanPlacement[]; fixed: PlanFixedSpan[] } {
  const fixed = fixedSpansForDay(tasks, viewDay);
  const endLimit = hmToMinutes(PLAN_TIMELINE_END);

  const planTasks = tasks
    .filter((t) => t.status !== "done" && (t.planBlocks ?? 0) > 0)
    .sort((a, b) => compareTasksForList(a, b, viewDay));

  const placements: PlanPlacement[] = [];

  for (const task of planTasks) {
    if (isPlanMealTask(task)) continue;
    if (!task.planStartTime) continue;
    const blocks = Number(task.planBlocks);
    if (!blocks || blocks <= 0) continue;
    const durationMin = Math.round(blocks * PLAN_SLOT_MINUTES);
    const start = hmToMinutes(task.planStartTime);
    const end = start + durationMin;
    if (end > endLimit) continue;
    // 같은 시각 동시 배치 허용 (타임라인에서 레인으로 나란히 표시)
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

  const occupied = placements.map(placementToSpan);
  let cursor = hmToMinutes(dayStartHm);

  for (const task of planTasks) {
    if (task.planStartTime) continue;
    if (isPlanMealTask(task)) continue;
    const blocks = Number(task.planBlocks);
    if (!blocks || blocks <= 0) continue;
    const durationMin = Math.round(blocks * PLAN_SLOT_MINUTES);

    cursor = bumpPastFixed(cursor, fixed);
    cursor = bumpPastSpans(cursor, occupied);
    let start = cursor;
    let end = start + durationMin;

    while (
      overlapsFixed(start, end, fixed) ||
      overlapsAny(start, end, occupied)
    ) {
      const candidates = [
        ...fixed.filter((f) => start < f.end && end > f.start),
        ...occupied.filter((o) => start < o.end && end > o.start),
      ].sort((a, b) => a.end - b.end);
      const blocker = candidates[0];
      if (!blocker) break;
      start = blocker.end;
      end = start + durationMin;
    }

    if (end > endLimit) break;

    const placement: PlanPlacement = {
      taskId: task.id,
      title: task.title,
      blocks,
      startHm: minutesToHm(start),
      endHm: minutesToHm(end),
      listRank: task.listRank,
      manual: false,
    };
    placements.push(placement);
    occupied.push(placementToSpan(placement));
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

/** 실행 블록 축: 8:30 한 번, 이후 정각(1시간)만 */
export type TimelineLaneBar = {
  id: string;
  start: number;
  end: number;
  order: number;
};

export type PlanDropBar = { id: string; start: number; end: number };

export type TimelineLaneLayout = { lane: number; laneCount: number };

function gatherOverlapComponent(
  seed: TimelineLaneBar,
  all: TimelineLaneBar[],
): TimelineLaneBar[] {
  const out: TimelineLaneBar[] = [];
  const stack = [seed];
  const seen = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur.id)) continue;
    seen.add(cur.id);
    out.push(cur);
    for (const o of all) {
      if (
        !seen.has(o.id) &&
        cur.start < o.end &&
        cur.end > o.start
      ) {
        stack.push(o);
      }
    }
  }
  return out;
}

/** 동시에 나란히 놓을 수 있는 최대 열 수 */
export const MAX_PLAN_PARALLEL_LANES = 2;

export function planLaneFromClientX(
  clientX: number,
  laneRectLeft: number,
  laneRectWidth: number,
): 0 | 1 {
  const t = (clientX - laneRectLeft) / Math.max(1, laneRectWidth);
  return t < 0.5 ? 0 : 1;
}

export type PlanLaneTask = Pick<
  Task,
  | "id"
  | "title"
  | "planStartTime"
  | "planBlocks"
  | "planLaneIndex"
  | "createdAt"
  | "scheduledDate"
  | "scheduledTime"
  | "scheduledEndTime"
>;

export function taskPlanSpanMinutes(
  task: Pick<Task, "planStartTime" | "planBlocks">,
  defaultBlocks = 1,
): { start: number; end: number } | null {
  if (!task.planStartTime) return null;
  const blocks =
    task.planBlocks && task.planBlocks > 0
      ? Number(task.planBlocks)
      : defaultBlocks;
  const start = hmToMinutes(task.planStartTime);
  const end = start + Math.round(blocks * PLAN_SLOT_MINUTES);
  return { start, end };
}

/** 실행 블록 + 당일 근무표 일정 모두 타임라인 구간 */
export function taskTimelineSpanMinutes(
  task: PlanLaneTask,
  viewDay: string,
  defaultBlocks = 1,
): { start: number; end: number; startHm: string } | null {
  if (task.scheduledDate === viewDay && task.scheduledTime) {
    const start = hmToMinutes(task.scheduledTime);
    let end = start + PLAN_SLOT_MINUTES;
    if (
      task.scheduledEndTime &&
      task.scheduledEndTime > task.scheduledTime &&
      hmToMinutes(task.scheduledEndTime) > start
    ) {
      end = hmToMinutes(task.scheduledEndTime);
    }
    return { start, end, startHm: task.scheduledTime };
  }
  const span = taskPlanSpanMinutes(task, defaultBlocks);
  if (!span || !task.planStartTime) return null;
  return { start: span.start, end: span.end, startHm: task.planStartTime };
}

/**
 * 타임라인 드롭 시 열(0|1) 할당 — 모든 실행 블록 공통.
 * - 겹치는 시작 시각: 먼저 있던 블록은 왼쪽(0), 새 블록은 드롭 X(충돌 시 반대 열).
 * - 겹치기만 다른 시각: 새 블록만 planLaneIndex를 X로.
 * - 🍙 식사 블록은 병렬 시 항상 왼쪽.
 */
export function planLaneUpdatesOnDrop(
  dropTask: PlanLaneTask,
  startHm: string,
  durationMin: number,
  laneFromX: 0 | 1,
  allTasks: PlanLaneTask[],
  viewDay: string,
): Map<string, 0 | 1> {
  const updates = new Map<string, 0 | 1>();
  const start = hmToMinutes(startHm);
  const end = start + durationMin;
  const dropId = dropTask.id;

  const overlapping = allTasks.filter((t) => {
    if (t.id === dropId) return false;
    const span = taskTimelineSpanMinutes(t, viewDay);
    if (!span) return false;
    return start < span.end && end > span.start;
  });

  const sameStart = overlapping.filter((t) => {
    const span = taskTimelineSpanMinutes(t, viewDay);
    return span != null && span.start === start;
  });

  if (isPlanMealTask(dropTask)) {
    updates.set(dropId, 0);
    for (const p of sameStart) {
      if (!isPlanMealTask(p)) updates.set(p.id, 1);
    }
    return updates;
  }

  const mealPeer = sameStart.find((t) => isPlanMealTask(t));
  if (mealPeer) {
    updates.set(mealPeer.id, 0);
    updates.set(dropId, 1);
    return updates;
  }

  if (sameStart.length === 0) {
    updates.set(dropId, laneFromX);
    if (laneFromX === 1) {
      for (const e of overlapping) {
        if (e.planLaneIndex == null) updates.set(e.id, 0);
      }
    }
    return updates;
  }

  const existing = [...sameStart].sort((a, b) => a.createdAt - b.createdAt);
  const used = new Set<0 | 1>();

  for (const e of existing) {
    let lane: 0 | 1;
    if (e.planLaneIndex === 0 || e.planLaneIndex === 1) {
      lane = e.planLaneIndex;
    } else if (!used.has(0)) {
      lane = 0;
    } else {
      lane = 1;
    }
    used.add(lane);
    updates.set(e.id, lane);
  }

  let dropLane = laneFromX;
  if (used.has(dropLane)) {
    dropLane = dropLane === 0 ? 1 : 0;
  }
  updates.set(dropId, dropLane);
  return updates;
}

export type PlanDropLanePick = {
  laneIndex: 0 | 1;
  laneLayout: Map<string, TimelineLaneLayout>;
};

function dropHitInLane(barId: string, pick: PlanDropLanePick): boolean {
  const lay = pick.laneLayout.get(barId) ?? { lane: 0, laneCount: 1 };
  if (lay.laneCount > 1) {
    return lay.lane === pick.laneIndex;
  }
  // 한 열만 쓰는 구간(가로 전체 막대): 오른쪽 절반 드롭은 hit 아님 → 옆 열 배치
  return pick.laneIndex === 0;
}

/** 겹치는 구간을 가로로 나란히 (레인) 배치 — 최대 2열, planLaneIndex 우선 */
export function layoutTimelineLanes(
  bars: TimelineLaneBar[],
  pinnedLaneById?: Map<string, number>,
): Map<string, TimelineLaneLayout> {
  const out = new Map<string, TimelineLaneLayout>();
  const visited = new Set<string>();

  for (const bar of bars) {
    if (visited.has(bar.id)) continue;
    const component = gatherOverlapComponent(bar, bars);
    for (const b of component) visited.add(b.id);

    const sorted = [...component].sort(
      (a, b) =>
        a.start - b.start ||
        a.order - b.order ||
        a.end - b.end ||
        a.id.localeCompare(b.id),
    );
    const laneEnds = Array.from(
      { length: MAX_PLAN_PARALLEL_LANES },
      () => 0,
    );
    const laneById = new Map<string, number>();

    for (const b of sorted) {
      const pinned = pinnedLaneById?.get(b.id);
      if (pinned != null) {
        const lane = Math.min(
          MAX_PLAN_PARALLEL_LANES - 1,
          Math.max(0, pinned),
        );
        laneById.set(b.id, lane);
        laneEnds[lane] = Math.max(laneEnds[lane]!, b.end);
        continue;
      }
      let lane = 0;
      for (; lane < MAX_PLAN_PARALLEL_LANES; lane++) {
        if (b.start >= laneEnds[lane]!) break;
      }
      if (lane >= MAX_PLAN_PARALLEL_LANES) {
        lane = MAX_PLAN_PARALLEL_LANES - 1;
      }
      laneEnds[lane] = Math.max(laneEnds[lane]!, b.end);
      laneById.set(b.id, lane);
    }

    let laneCount = 1;
    for (const lane of laneById.values()) {
      laneCount = Math.max(laneCount, lane + 1);
    }
    laneCount = Math.min(MAX_PLAN_PARALLEL_LANES, laneCount);

    for (const b of component) {
      const lane = Math.min(
        laneCount - 1,
        laneById.get(b.id) ?? 0,
      );
      out.set(b.id, { lane, laneCount });
    }
  }
  return out;
}

/** 수동 배치: 같은 시각 겹침 허용 (레인으로 표시) */
export function snapPlanStartMinutes(
  desiredStart: number,
  durationMin: number,
  window?: PlanTimelineWindow,
): number | null {
  const dayStart = hmToMinutes(window?.startHm ?? DEFAULT_PLAN_DAY_START);
  const endLimit = hmToMinutes(window?.endHm ?? PLAN_TIMELINE_END);
  const start = Math.max(dayStart, desiredStart);
  if (start + durationMin > endLimit) return null;
  return start;
}

/** 타임라인 드롭: 칸 단위 floor + 기존 막대 위는 동시(레인) / 아래쪽은 이어 붙이기 */
export function resolvePlanDropStartMinutes(
  offsetY: number,
  dayStartHm: string,
  pxPerSlot: number,
  padPx: number,
  durationMin: number,
  dragTaskId: string,
  bars: PlanDropBar[],
  endHm = PLAN_TIMELINE_END,
  lanePick?: PlanDropLanePick,
): number | null {
  const dayStart = hmToMinutes(dayStartHm);
  const endLimit = hmToMinutes(endHm);
  const window: PlanTimelineWindow = { startHm: dayStartHm, endHm };
  const adjusted = Math.max(0, offsetY - padPx);
  const slotIndex = Math.max(0, Math.floor(adjusted / pxPerSlot + 1e-6));
  let desired = dayStart + slotIndex * PLAN_SLOT_MINUTES;

  const pointerMin = dayStart + (adjusted / pxPerSlot) * PLAN_SLOT_MINUTES;
  const others = bars.filter((b) => b.id !== dragTaskId);
  const hit = others.find((b) => {
    if (!(pointerMin >= b.start && pointerMin < b.end)) return false;
    if (!lanePick) return true;
    return dropHitInLane(b.id, lanePick);
  });

  if (hit) {
    const tailFrom = hit.end - PLAN_SLOT_MINUTES;
    if (pointerMin >= tailFrom && hit.end + durationMin <= endLimit) {
      desired = hit.end;
    } else {
      const lay = lanePick?.laneLayout.get(hit.id);
      const dropParallelInOtherLane =
        lanePick &&
        lay &&
        lay.laneCount > 1 &&
        lay.lane !== lanePick.laneIndex;

      if (dropParallelInOtherLane) {
        desired = hit.start;
      } else if (hit.end + durationMin <= endLimit) {
        desired = hit.end;
      } else {
        desired = hit.start;
      }
    }
  }

  return snapPlanStartMinutes(desired, durationMin, window);
}

export function toLaneBars(
  spans: PlanDropBar[],
  orderById: Map<string, number>,
): TimelineLaneBar[] {
  return spans.map((b) => ({
    ...b,
    order: orderById.get(b.id) ?? 0,
  }));
}

export function planTimelineAxisLabels(
  dayStartHm = DEFAULT_PLAN_DAY_START,
  endHm = PLAN_TIMELINE_END,
): string[] {
  const start = hmToMinutes(dayStartHm);
  const end = hmToMinutes(endHm);
  const out: string[] = [dayStartHm];
  let m = Math.ceil((start + 1) / 60) * 60;
  if (m <= start) m += 60;
  for (; m <= end; m += 60) {
    out.push(minutesToHm(m));
  }
  return out;
}