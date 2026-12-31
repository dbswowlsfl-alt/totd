"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  GripVertical,
  X,
} from "lucide-react";
import {
  DEFAULT_PLAN_DAY_START,
  PLAN_EVENING_END,
  PLAN_EVENING_ENTRY_MARK,
  PLAN_EVENING_START,
  PLAN_SLOT_MINUTES,
  PLAN_TIMELINE_END,
  planBlockStartsInEvening,
  autoPlacePlanBlocks,
  blocksFromHeightPx,
  hmToMinutes,
  planEndHmFrom,
  layoutTimelineLanes,
  minutesToHm,
  planLaneFromClientX,
  planLaneUpdatesOnDrop,
  type PlanDropLanePick,
  resolvePlanDropStartMinutes,
  toLaneBars,
  type PlanDropBar,
  type PlanFixedSpan,
  type PlanPlacement,
} from "@/lib/plan-blocks";
import { planBoardOnTimelineIds, type PlanBoard } from "@/lib/plan-board";
import { isPlanMealTask } from "@/lib/plan-meal";
import type {
  WorkPlanLayoutHints,
  WorkScheduleSegment,
} from "@/lib/work-schedule";
import { softLabelBlockStyle } from "@/lib/task-label-colors";
import type { Task } from "@/lib/types";
import { compareTasksForList } from "@/lib/task-order";
import { cn } from "@/lib/utils";

const TIMELINE_START = DEFAULT_PLAN_DAY_START;
const MIN_PX_PER_SLOT = 13;
const DESKTOP_MIN_BLOCK_PX = 32;
const DESKTOP_MIN_PX_PER_SLOT = 32;
const TIMELINE_PAD_SLOTS = 0.5;

type LabelInfo = { name: string; color: string };

type Props = {
  tasks: Task[];
  planBoard?: PlanBoard | null;
  viewDay: string;
  canEdit: boolean;
  labelById: Map<string, LabelInfo>;
  onPlanChange: (
    taskId: string,
    patch: {
      planStartTime?: string | null;
      planBlocks?: number | null;
      planLaneIndex?: number | null;
    },
  ) => void | Promise<void>;
  onScheduleChange: (
    taskId: string,
    patch: { scheduledTime: string; scheduledEndTime: string },
  ) => void | Promise<void>;
  onUnplace: (taskId: string) => void | Promise<void>;
  /** 왼쪽 풀에서 제거(🍙은 할 일 삭제, 그 외 plan_blocks 해제) */
  onDismissFromPool?: (taskId: string) => void | Promise<void>;
  /** 오늘 식사(🍙) 생략 상태 — 명시적 복원 버튼 표시 */
  mealSkipped?: boolean;
  onRestoreMeal?: () => void | Promise<void>;
  /** 가운데 할 일 목록에서 풀로 끌어오기 */
  onAddToPool?: (taskId: string) => void | Promise<void>;
  onDuplicatePlanBlock: (
    sourceTaskId: string,
    placement: {
      planStartTime: string;
      planBlocks: number;
      planLaneIndex: 0 | 1;
    },
  ) => void | Promise<void>;
  onResetPlanLayout: () => void | Promise<void>;
  /** 캘린더·출근 근무형에 따른 고정 근무 구간 (편집 불가) */
  workSchedule?: WorkScheduleSegment[];
  workScheduleLabel?: string;
  /** PC 헤더 부가 정보 — 근무 시간대·상태 (예: "08:30–17:30 · 근무 중") */
  workHeaderMeta?: string;
  planLayoutHints?: WorkPlanLayoutHints;
  /** PC /desktop 우측 열 — 지금 선·지금 스크롤 */
  desktopLayout?: boolean;
  /** PC 타임라인 열이 지금 왼쪽/오른쪽 어느 쪽에 있는지 (기본 오른쪽) */
  timelineSide?: "left" | "right";
  /** 헤더의 ⇄ 버튼 또는 길게 눌러 끌기로 좌우 위치 바꾸기 */
  onSwapSide?: () => void;
};

type PlanClipboard = { op: "copy" | "cut"; taskId: string };
/** 붙여넣기 칸 (야근/낮 타임라인 구분) */
type PasteSlot = {
  startHm: string;
  planLaneIndex: 0 | 1;
  evening: boolean;
};

const DRAG_TASK_MIME = "application/x-totd-plan-task";

function isScheduledOnDay(task: Task, viewDay: string): boolean {
  return task.scheduledDate === viewDay && Boolean(task.scheduledTime);
}

function scheduledDurationMin(task: Task): number {
  if (!task.scheduledTime) return PLAN_SLOT_MINUTES;
  let end = hmToMinutes(task.scheduledTime) + PLAN_SLOT_MINUTES;
  if (
    task.scheduledEndTime &&
    task.scheduledEndTime > task.scheduledTime &&
    hmToMinutes(task.scheduledEndTime) > hmToMinutes(task.scheduledTime)
  ) {
    end = hmToMinutes(task.scheduledEndTime);
  }
  return Math.max(PLAN_SLOT_MINUTES, end - hmToMinutes(task.scheduledTime));
}

function laneBoxStyle(lane: number, laneCount: number): CSSProperties {
  const gap = 3;
  const share = 100 / laneCount;
  return {
    left: `calc(${lane * share}% + ${gap / 2}px)`,
    width: `calc(${share}% - ${gap}px)`,
  };
}

/** 병렬 레인 등 좁을 때 한 줄 …, 호버 시 브라우저 툴팁(title)으로 전문 */
function PlanTimelineTitle({
  title,
  meal,
  done,
  narrow,
  desktopLayout,
}: {
  title: string;
  meal?: boolean;
  done?: boolean;
  narrow: boolean;
  desktopLayout?: boolean;
}) {
  const display = done && !meal ? `– ${title}` : title;
  if (meal) {
    return (
      <span
        className={cn(
          "min-w-0 flex-1 text-center leading-none text-[#191F28] dark:text-[#E8ECF2]",
          done && "text-[#6B7684] line-through",
        )}
      >
        {title}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "min-w-0 flex-1 block leading-tight text-[#191F28] dark:text-[#E8ECF2]",
        desktopLayout ? "text-[12px]" : "text-[11px] leading-snug",
        done && "text-[#6B7684] line-through",
        desktopLayout
          ? "line-clamp-2 break-words whitespace-normal"
          : narrow
            ? "truncate"
            : "line-clamp-2",
      )}
      title={narrow && !desktopLayout ? title : undefined}
    >
      {display}
    </span>
  );
}

export function TodayPlanBlocksPanel({
  tasks,
  planBoard,
  viewDay,
  canEdit,
  labelById,
  onPlanChange,
  onScheduleChange,
  onUnplace,
  onDismissFromPool,
  mealSkipped = false,
  onRestoreMeal,
  onAddToPool,
  onDuplicatePlanBlock,
  onResetPlanLayout,
  workSchedule = [],
  workScheduleLabel,
  workHeaderMeta,
  planLayoutHints,
  desktopLayout = false,
  timelineSide = "right",
  onSwapSide,
}: Props) {
  const timelineWrapRef = useRef<HTMLDivElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const timelineLaneRef = useRef<HTMLDivElement>(null);
  /** 드래그 시작 시 블록(또는 풀 칩) 안에서 잡은 Y — 드롭 시 블록 윗변 기준 스냅 */
  const dragGrabOffsetYRef = useRef(0);
  const [pxPerSlot, setPxPerSlot] = useState(20);

  const taskById = useMemo(
    () => new Map(tasks.map((t) => [t.id, t])),
    [tasks],
  );

  const dayTimelineStart =
    planLayoutHints?.dayTimelineStartHm ?? TIMELINE_START;

  const boardOnTimeline = useMemo(
    () => planBoardOnTimelineIds(planBoard),
    [planBoard],
  );

  const { placements, fixed } = useMemo(
    () =>
      autoPlacePlanBlocks(tasks, viewDay, dayTimelineStart, planBoard ?? null),
    [dayTimelineStart, planBoard, tasks, viewDay],
  );

  const placementById = useMemo(
    () => new Map(placements.map((p) => [p.taskId, p])),
    [placements],
  );

  const poolTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (boardOnTimeline.has(t.id)) return false;
        if (t.status === "done") return false;
        if (isPlanMealTask(t)) return true;
        if (t.planStartTime) return false;
        return !isScheduledOnDay(t, viewDay);
      })
      .sort((a, b) => {
        const mealA = isPlanMealTask(a);
        const mealB = isPlanMealTask(b);
        if (mealA !== mealB) return mealA ? -1 : 1;
        return compareTasksForList(a, b, viewDay);
      });
  }, [boardOnTimeline, tasks, viewDay]);

  const [eveningMode, setEveningMode] = useState(
    () => planLayoutHints?.eveningTimelineDefault ?? false,
  );
  const eveningDefaultKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!planLayoutHints?.eveningTimelineDefault) return;
    const key = `${viewDay}:${workScheduleLabel ?? ""}`;
    if (eveningDefaultKeyRef.current === key) return;
    eveningDefaultKeyRef.current = key;
    setEveningMode(true);
  }, [planLayoutHints?.eveningTimelineDefault, viewDay, workScheduleLabel]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  /** 풀 칩을 클릭해 선택한 뒤 타임라인 칸을 클릭하면 바로 배치 (Esc 취소) */
  const [armedTaskId, setArmedTaskId] = useState<string | null>(null);
  const [poolBarOpen, setPoolBarOpen] = useState(true);
  const [clipboard, setClipboard] = useState<PlanClipboard | null>(null);
  const [pasteSlot, setPasteSlot] = useState<PasteSlot | null>(null);
  /** Ctrl+C/X 후 타임라인 탭으로 붙일 위치 확정 */
  const [pasteMode, setPasteMode] = useState(false);
  /** 키보드·연속 탭이 setState 이전에 동작하도록 동기 값 유지 */
  const clipboardRef = useRef<PlanClipboard | null>(null);
  const pasteSlotRef = useRef<PasteSlot | null>(null);
  const pendingPasteSlotRef = useRef<PasteSlot | null>(null);
  const pasteAtRef = useRef<(slot: PasteSlot) => boolean>(() => false);

  // ── 타임라인 헤더 길게 누르기(≈350ms) → 좌우 스왑 모드 ──
  const swapHeaderRef = useRef<HTMLDivElement>(null);
  const [swapArmed, setSwapArmed] = useState(false);
  const [swapCrossed, setSwapCrossed] = useState(false);
  const swapTimerRef = useRef<number | null>(null);
  const swapArmedRef = useRef(false);
  const swapCrossedRef = useRef(false);
  const swapPointerIdRef = useRef<number | null>(null);
  const swapStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearSwapTimer = useCallback(() => {
    if (swapTimerRef.current != null) {
      window.clearTimeout(swapTimerRef.current);
      swapTimerRef.current = null;
    }
  }, []);

  const resetSwap = useCallback(() => {
    clearSwapTimer();
    swapArmedRef.current = false;
    swapCrossedRef.current = false;
    swapPointerIdRef.current = null;
    swapStartRef.current = null;
    setSwapArmed(false);
    setSwapCrossed(false);
  }, [clearSwapTimer]);

  useEffect(() => clearSwapTimer, [clearSwapTimer]);

  /** 할 일(main) 영역의 가운데 선을 넘었는지 — 넘어야 놓을 때 반대쪽으로 바뀐다 */
  const isPastMainMidpoint = useCallback(
    (clientX: number): boolean => {
      const main = document.querySelector("main");
      if (!main) return false;
      const rect = main.getBoundingClientRect();
      const mid = rect.left + rect.width / 2;
      return timelineSide === "right" ? clientX < mid : clientX > mid;
    },
    [timelineSide],
  );

  const onSwapHeaderPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (!onSwapSide || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select")) return;
    resetSwap();
    const header = event.currentTarget;
    const pointerId = event.pointerId;
    swapPointerIdRef.current = pointerId;
    swapStartRef.current = { x: event.clientX, y: event.clientY };
    // 길게 누르기 전에 손을 떼거나 밖으로 나가도 pointerup 을 놓치지 않게 캡처
    try {
      header.setPointerCapture(pointerId);
    } catch {
      /* ignore */
    }
    swapTimerRef.current = window.setTimeout(() => {
      swapTimerRef.current = null;
      swapArmedRef.current = true;
      setSwapArmed(true);
    }, 350);
  };

  const onSwapHeaderPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (swapPointerIdRef.current !== event.pointerId) return;
    if (!swapArmedRef.current) {
      const start = swapStartRef.current;
      if (
        start &&
        (Math.abs(event.clientX - start.x) > 10 ||
          Math.abs(event.clientY - start.y) > 10)
      ) {
        // 길게 누르지 않고 움직였으면 그냥 스크롤·선택으로 둔다
        clearSwapTimer();
      }
      return;
    }
    const crossed = isPastMainMidpoint(event.clientX);
    if (crossed !== swapCrossedRef.current) {
      swapCrossedRef.current = crossed;
      setSwapCrossed(crossed);
    }
  };

  const onSwapHeaderPointerUp = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (swapPointerIdRef.current !== event.pointerId) return;
    const header = event.currentTarget;
    if (header.hasPointerCapture(event.pointerId)) {
      header.releasePointerCapture(event.pointerId);
    }
    const shouldSwap = swapArmedRef.current && swapCrossedRef.current;
    resetSwap();
    if (shouldSwap) onSwapSide?.();
  };

  const onSwapHeaderPointerCancel = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (swapPointerIdRef.current !== event.pointerId) return;
    resetSwap();
  };

  const timelineStartHm = eveningMode ? PLAN_EVENING_START : dayTimelineStart;
  const timelineEndHm = eveningMode ? PLAN_EVENING_END : PLAN_TIMELINE_END;

  const visibleFixed = useMemo(
    () =>
      fixed.filter((f) => {
        return eveningMode
          ? planBlockStartsInEvening(minutesToHm(f.start))
          : !planBlockStartsInEvening(minutesToHm(f.start));
      }),
    [eveningMode, fixed, taskById],
  );

  const visiblePlacements = useMemo(
    () =>
      placements.filter((p) => {
        return eveningMode
          ? planBlockStartsInEvening(p.startHm)
          : !planBlockStartsInEvening(p.startHm);
      }),
    [eveningMode, placements, taskById],
  );

  const dayStart = hmToMinutes(timelineStartHm);
  const dayEnd = hmToMinutes(timelineEndHm);
  const slotCount = (dayEnd - dayStart) / PLAN_SLOT_MINUTES;
  const padPx = TIMELINE_PAD_SLOTS * pxPerSlot;
  const laneHeight = padPx + slotCount * pxPerSlot;
  /** 30분마다 균등한 시간축 눈금·라벨 — 정각은 "09:00", 반시는 ":30" (처음·끝은 전체 시각) */
  const axisMarks = useMemo(() => {
    const out: { min: number; label: string; major: boolean }[] = [];
    for (let m = dayStart; m <= dayEnd; m += PLAN_SLOT_MINUTES) {
      const major = m % 60 === 0;
      const full = major || m === dayStart || m === dayEnd;
      out.push({
        min: m,
        label: full ? minutesToHm(m) : ":30",
        major,
      });
    }
    return out;
  }, [dayStart, dayEnd]);

  const workScheduleInWindow = useMemo(() => {
    const winStart = hmToMinutes(timelineStartHm);
    const winEnd = hmToMinutes(timelineEndHm);
    const out: Array<
      WorkScheduleSegment & { start: number; end: number }
    > = [];
    for (const seg of workSchedule) {
      const rawStart = hmToMinutes(seg.startHm);
      const rawEnd = hmToMinutes(seg.endHm);
      const start = Math.max(rawStart, winStart);
      const end = Math.min(rawEnd, winEnd);
      if (end <= start) continue;
      out.push({ ...seg, start, end });
    }
    return out;
  }, [timelineEndHm, timelineStartHm, workSchedule]);

  /** 드롭·레인 배치용 — 근무 배경은 표시만 하고 겹침/2열 분할에 넣지 않음 */
  const dropBarsBase = useMemo((): PlanDropBar[] => {
    return [
      ...visibleFixed.map((f) => ({
        id: f.taskId,
        start: f.start,
        end: f.end,
      })),
      ...visiblePlacements.map((p) => ({
        id: p.taskId,
        start: hmToMinutes(p.startHm),
        end: hmToMinutes(p.endHm),
      })),
    ];
  }, [visibleFixed, visiblePlacements]);

  const laneOrderById = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tasks) {
      if (isPlanMealTask(t)) m.set(t.id, -1_000_000_000);
      else if (t.planLaneIndex != null) {
        m.set(t.id, t.planLaneIndex * 1_000_000_000 + t.createdAt);
      } else m.set(t.id, t.createdAt);
    }
    return m;
  }, [tasks]);

  const planLaneById = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tasks) {
      if (t.planLaneIndex != null) m.set(t.id, t.planLaneIndex);
    }
    return m;
  }, [tasks]);

  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    taskId: string;
    offsetY: number;
    laneIndex: 0 | 1;
  } | null>(null);
  const durationMinForTask = useCallback(
    (task: Task) => {
      if (isScheduledOnDay(task, viewDay)) return scheduledDurationMin(task);
      const blocks =
        task.planBlocks && task.planBlocks > 0 ? Number(task.planBlocks) : 1;
      return Math.round(blocks * PLAN_SLOT_MINUTES);
    },
    [viewDay],
  );

  const laneLayoutForDropResolve = useMemo(() => {
    const spans = dragPreview
      ? dropBarsBase.filter((s) => s.id !== dragPreview.taskId)
      : dropBarsBase;
    return layoutTimelineLanes(toLaneBars(spans, laneOrderById), planLaneById);
  }, [dragPreview, dropBarsBase, laneOrderById, planLaneById]);

  const lanePickForDrag = useMemo((): PlanDropLanePick | undefined => {
    if (!dragPreview) return undefined;
    return {
      laneIndex: dragPreview.laneIndex,
      laneLayout: laneLayoutForDropResolve,
    };
  }, [dragPreview, laneLayoutForDropResolve]);

  const previewStartMin = useMemo(() => {
    if (!dragPreview) return null;
    const task = taskById.get(dragPreview.taskId);
    if (!task) return null;
    return resolvePlanDropStartMinutes(
      dragPreview.offsetY,
      timelineStartHm,
      pxPerSlot,
      padPx,
      durationMinForTask(task),
      dragPreview.taskId,
      dropBarsBase,
      timelineEndHm,
      lanePickForDrag,
    );
  }, [
    dragPreview,
    dropBarsBase,
    durationMinForTask,
    lanePickForDrag,
    padPx,
    pxPerSlot,
    taskById,
    timelineEndHm,
    timelineStartHm,
  ]);

  const laneLayout = useMemo(() => {
    let spans = [...dropBarsBase];
    if (dragPreview && previewStartMin != null) {
      const task = taskById.get(dragPreview.taskId);
      if (task) {
        const end = previewStartMin + durationMinForTask(task);
        spans = spans.filter((s) => s.id !== dragPreview.taskId);
        spans.push({
          id: dragPreview.taskId,
          start: previewStartMin,
          end,
        });
      }
    }
    let bars = toLaneBars(spans, laneOrderById);
    const pinned = new Map(planLaneById);
    if (dragPreview?.laneIndex != null) {
      pinned.set(dragPreview.taskId, dragPreview.laneIndex);
    }
    return layoutTimelineLanes(bars, pinned);
  }, [
    dragPreview,
    dropBarsBase,
    durationMinForTask,
    laneOrderById,
    planLaneById,
    previewStartMin,
    taskById,
  ]);

  useLayoutEffect(() => {
    const el = timelineWrapRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.clientHeight;
      if (h < 40) return;
      const slotsWithPad = slotCount + TIMELINE_PAD_SLOTS;
      const floor = desktopLayout ? DESKTOP_MIN_PX_PER_SLOT : MIN_PX_PER_SLOT;
      const next = Math.max(
        floor,
        Math.floor(h / Math.max(1, slotsWithPad)),
      );
      setPxPerSlot(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [slotCount, desktopLayout]);

  const topForMinutes = useCallback(
    (minutes: number) =>
      padPx + ((minutes - dayStart) / PLAN_SLOT_MINUTES) * pxPerSlot,
    [dayStart, padPx, pxPerSlot],
  );

  const topForHm = useCallback(
    (hm: string) => topForMinutes(hmToMinutes(hm)),
    [topForMinutes],
  );

  // 현재 시각 빨간 줄·라벨은 타임라인에서 그리지 않는다 (겹침·잘림 방지)

  const heightForBlocks = useCallback(
    (blocks: number) => blocks * pxPerSlot,
    [pxPerSlot],
  );

  const heightForMinutes = useCallback(
    (minutes: number) => (minutes / PLAN_SLOT_MINUTES) * pxPerSlot,
    [pxPerSlot],
  );

  /** 타임라인에서 블록 **윗변**이 놓일 Y (px) */
  const blockTopYFromClientY = useCallback(
    (clientY: number) => {
      const lane = timelineLaneRef.current;
      if (!lane) return padPx;
      const rect = lane.getBoundingClientRect();
      const top =
        clientY - rect.top - dragGrabOffsetYRef.current;
      return Math.max(0, Math.min(laneHeight, top));
    },
    [laneHeight, padPx],
  );

  const allowDrop = useCallback((e: React.DragEvent) => {
    if (!canEdit) return;
    if (e.dataTransfer.types.includes(DRAG_TASK_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
    }
  }, [canEdit]);

  const laneIndexFromClientX = useCallback((clientX: number): 0 | 1 => {
    const lane = timelineLaneRef.current;
    if (!lane) return 1;
    const rect = lane.getBoundingClientRect();
    return planLaneFromClientX(clientX, rect.left, rect.width);
  }, []);

  const applyTaskAtTimelinePoint = useCallback(
    (taskId: string, offsetY: number, clientX: number) => {
      const task = tasks.find((t) => t.id === taskId);
      // 🍙 식사 블록도 드래그·클릭 배치 가능해야 한다
      if (!task) return false;

      const durationMin = durationMinForTask(task);
      const laneFromX = laneIndexFromClientX(clientX);
      const lanePick: PlanDropLanePick = {
        laneIndex: laneFromX,
        laneLayout: laneLayoutForDropResolve,
      };
      const resolved = resolvePlanDropStartMinutes(
        offsetY,
        timelineStartHm,
        pxPerSlot,
        padPx,
        durationMin,
        taskId,
        dropBarsBase,
        timelineEndHm,
        lanePick,
      );
      if (resolved == null) return false;

      if (isScheduledOnDay(task, viewDay)) {
        const startHm = minutesToHm(resolved);
        const laneUpdates = planLaneUpdatesOnDrop(
          task,
          startHm,
          durationMin,
          laneFromX,
          tasks,
          viewDay,
        );
        void onScheduleChange(taskId, {
          scheduledTime: startHm,
          scheduledEndTime: minutesToHm(resolved + durationMin),
        });
        for (const [id, planLaneIndex] of laneUpdates) {
          if (id !== taskId) void onPlanChange(id, { planLaneIndex });
          else void onPlanChange(taskId, { planLaneIndex });
        }
        return true;
      }

      const blocks =
        task.planBlocks && task.planBlocks > 0 ? Number(task.planBlocks) : 1;
      const startHm = minutesToHm(resolved);
      const laneUpdates = planLaneUpdatesOnDrop(
        task,
        startHm,
        durationMin,
        laneFromX,
        tasks,
        viewDay,
      );
      for (const [id, planLaneIndex] of laneUpdates) {
        if (id === taskId) {
          void onPlanChange(taskId, {
            planBlocks: blocks,
            planStartTime: startHm,
            planLaneIndex,
          });
        } else {
          void onPlanChange(id, { planLaneIndex });
        }
      }
      return true;
    },
    [
      dropBarsBase,
      durationMinForTask,
      laneIndexFromClientX,
      laneLayoutForDropResolve,
      onPlanChange,
      onScheduleChange,
      pxPerSlot,
      padPx,
      tasks,
      timelineEndHm,
      timelineStartHm,
      viewDay,
    ],
  );

  const commitDropOnTimeline = useCallback(
    (taskId: string, offsetY: number, clientX: number) => {
      applyTaskAtTimelinePoint(taskId, offsetY, clientX);
    },
    [applyTaskAtTimelinePoint],
  );

  const pickPasteSlotFromPointer = useCallback(
    (clientY: number, clientX: number): PasteSlot | null => {
      const clip = clipboardRef.current;
      const durSource = clip
        ? taskById.get(clip.taskId)
        : selectedTaskId
          ? taskById.get(selectedTaskId)
          : null;
      if (!durSource) return null;

      const offsetY = blockTopYFromClientY(clientY);
      const planLaneIndex = laneIndexFromClientX(clientX);
      const lanePick: PlanDropLanePick = {
        laneIndex: planLaneIndex,
        laneLayout: laneLayoutForDropResolve,
      };
      const resolved = resolvePlanDropStartMinutes(
        offsetY,
        timelineStartHm,
        pxPerSlot,
        padPx,
        durationMinForTask(durSource),
        clip?.taskId ?? durSource.id,
        dropBarsBase,
        timelineEndHm,
        lanePick,
      );
      if (resolved == null) return null;
      return {
        startHm: minutesToHm(resolved),
        planLaneIndex,
        evening: eveningMode,
      };
    },
    [
      blockTopYFromClientY,
      dropBarsBase,
      durationMinForTask,
      eveningMode,
      laneIndexFromClientX,
      laneLayoutForDropResolve,
      padPx,
      pxPerSlot,
      selectedTaskId,
      taskById,
      timelineEndHm,
      timelineStartHm,
    ],
  );

  const clientXForPlanLane = useCallback((planLaneIndex: 0 | 1) => {
    const lane = timelineLaneRef.current;
    if (!lane) return 0;
    const rect = lane.getBoundingClientRect();
    return rect.left + rect.width * (planLaneIndex === 0 ? 0.25 : 0.75);
  }, []);

  const offsetYForPasteSlot = useCallback(
    (slot: PasteSlot) => {
      const winStart = slot.evening ? PLAN_EVENING_START : timelineStartHm;
      const minutes = hmToMinutes(slot.startHm) - hmToMinutes(winStart);
      return padPx + (minutes / PLAN_SLOT_MINUTES) * pxPerSlot;
    },
    [padPx, pxPerSlot, timelineStartHm],
  );

  const clearClipboard = useCallback(() => {
    clipboardRef.current = null;
    setClipboard(null);
    setPasteMode(false);
  }, []);

  const executePasteAtSlot = useCallback(
    (slot: PasteSlot): boolean => {
      const clip = clipboardRef.current;
      if (!clip || !canEdit) return false;
      if (slot.evening !== eveningMode) return false;
      const source = taskById.get(clip.taskId);
      if (!source || isPlanMealTask(source)) return false;

      const offsetY = offsetYForPasteSlot(slot);
      const clientX = clientXForPlanLane(slot.planLaneIndex);

      if (clip.op === "cut") {
        if (applyTaskAtTimelinePoint(clip.taskId, offsetY, clientX)) {
          clearClipboard();
          pasteSlotRef.current = null;
          setPasteSlot(null);
          setSelectedTaskId(clip.taskId);
          return true;
        }
        return false;
      }

      const task = tasks.find((t) => t.id === clip.taskId);
      if (!task) return false;
      const durationMin = durationMinForTask(task);
      const blocks =
        task.planBlocks && task.planBlocks > 0 ? Number(task.planBlocks) : 1;
      const laneUpdates = planLaneUpdatesOnDrop(
        task,
        slot.startHm,
        durationMin,
        slot.planLaneIndex,
        tasks,
        viewDay,
      );
      for (const [id, planLaneIndex] of laneUpdates) {
        if (id !== clip.taskId) void onPlanChange(id, { planLaneIndex });
      }
      const planLaneIndex = (laneUpdates.get(clip.taskId) ??
        slot.planLaneIndex) as 0 | 1;
      void onDuplicatePlanBlock(clip.taskId, {
        planStartTime: slot.startHm,
        planBlocks: blocks,
        planLaneIndex,
      });
      setPasteMode(false);
      return true;
    },
    [
      applyTaskAtTimelinePoint,
      canEdit,
      clearClipboard,
      clientXForPlanLane,
      durationMinForTask,
      eveningMode,
      offsetYForPasteSlot,
      onDuplicatePlanBlock,
      onPlanChange,
      taskById,
      tasks,
      viewDay,
    ],
  );

  const pasteFromClipboardAt = useCallback(
    (slot: PasteSlot): boolean => {
      if (slot.evening !== eveningMode) {
        pendingPasteSlotRef.current = slot;
        dragGrabOffsetYRef.current = 0;
        setDraggingTaskId(null);
        setDragPreview(null);
        setEveningMode(slot.evening);
        return true;
      }
      return executePasteAtSlot(slot);
    },
    [eveningMode, executePasteAtSlot],
  );

  pasteAtRef.current = pasteFromClipboardAt;

  useLayoutEffect(() => {
    const pending = pendingPasteSlotRef.current;
    if (!pending || pending.evening !== eveningMode) return;
    pendingPasteSlotRef.current = null;
    executePasteAtSlot(pending);
  }, [eveningMode, executePasteAtSlot]);

  const pasteMarkerBlocks = useMemo(() => {
    if (!clipboard) return 1;
    const t = taskById.get(clipboard.taskId);
    if (!t) return 1;
    return t.planBlocks && t.planBlocks > 0 ? Number(t.planBlocks) : 1;
  }, [clipboard, taskById]);

  const visiblePasteSlot = useMemo(() => {
    if (!pasteSlot || pasteSlot.evening !== eveningMode) return null;
    return pasteSlot;
  }, [eveningMode, pasteSlot]);

  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (target.isContentEditable) return;
      }

      const key = e.key.toLowerCase();
      if (key === "c" && selectedTaskId) {
        const t = taskById.get(selectedTaskId);
        if (t && !isPlanMealTask(t)) {
          e.preventDefault();
          const next: PlanClipboard = { op: "copy", taskId: selectedTaskId };
          clipboardRef.current = next;
          pasteSlotRef.current = null;
          setPasteSlot(null);
          setClipboard(next);
          setPasteMode(true);
        }
      } else if (key === "x" && selectedTaskId) {
        const t = taskById.get(selectedTaskId);
        if (t && !isPlanMealTask(t)) {
          e.preventDefault();
          const next: PlanClipboard = { op: "cut", taskId: selectedTaskId };
          clipboardRef.current = next;
          pasteSlotRef.current = null;
          setPasteSlot(null);
          setClipboard(next);
          setPasteMode(true);
        }
      } else if (key === "v" && clipboardRef.current) {
        e.preventDefault();
        const slot = pasteSlotRef.current;
        if (slot) {
          pasteAtRef.current(slot);
        } else {
          setPasteMode(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [canEdit, selectedTaskId, taskById]);

  // 클릭 배치 선택 — Esc로 취소. 풀에서 사라진 선택은 파생값으로 무시
  const activeArmedId =
    armedTaskId && poolTasks.some((t) => t.id === armedTaskId)
      ? armedTaskId
      : null;
  useEffect(() => {
    if (!activeArmedId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setArmedTaskId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeArmedId]);

  const onTimelinePickPasteSlot = useCallback(
    (clientY: number, clientX: number) => {
      if (!clipboardRef.current) return;
      dragGrabOffsetYRef.current = 0;
      const slot = pickPasteSlotFromPointer(clientY, clientX);
      if (!slot) return;
      pasteSlotRef.current = slot;
      setPasteSlot(slot);
    },
    [pickPasteSlotFromPointer],
  );

  const clearDrag = useCallback(() => {
    dragGrabOffsetYRef.current = 0;
    setDraggingTaskId(null);
    setDragPreview(null);
  }, []);

  const enterEveningTimeline = useCallback(() => {
    clearDrag();
    setEveningMode(true);
  }, [clearDrag]);

  const leaveEveningTimeline = useCallback(() => {
    clearDrag();
    setEveningMode(false);
  }, [clearDrag]);

  const onTimelineDragOver = useCallback(
    (e: React.DragEvent) => {
      allowDrop(e);
      if (!draggingTaskId) return;
      setDragPreview({
        taskId: draggingTaskId,
        offsetY: blockTopYFromClientY(e.clientY),
        laneIndex: laneIndexFromClientX(e.clientX),
      });
    },
    [allowDrop, blockTopYFromClientY, draggingTaskId, laneIndexFromClientX],
  );

  const [resizeState, setResizeState] = useState<{
    kind: "plan" | "fixed";
    taskId: string;
    startY: number;
    startBlocks: number;
    startDurationMin: number;
    fixedStartMin: number;
  } | null>(null);
  const [resizePreviewBlocks, setResizePreviewBlocks] = useState<number | null>(
    null,
  );
  const [resizePreviewDurationMin, setResizePreviewDurationMin] = useState<
    number | null
  >(null);

  const onPlanResizePointerDown = useCallback(
    (taskId: string, blocks: number, event: ReactPointerEvent) => {
      if (!canEdit) return;
      event.preventDefault();
      event.stopPropagation();
      (event.target as HTMLElement).setPointerCapture(event.pointerId);
      setResizeState({
        kind: "plan",
        taskId,
        startY: event.clientY,
        startBlocks: blocks,
        startDurationMin: 0,
        fixedStartMin: 0,
      });
      setResizePreviewBlocks(blocks);
      setResizePreviewDurationMin(null);
    },
    [canEdit],
  );

  const onFixedResizePointerDown = useCallback(
    (
      taskId: string,
      startMin: number,
      durationMin: number,
      event: ReactPointerEvent,
    ) => {
      if (!canEdit) return;
      event.preventDefault();
      event.stopPropagation();
      (event.target as HTMLElement).setPointerCapture(event.pointerId);
      setResizeState({
        kind: "fixed",
        taskId,
        startY: event.clientY,
        startBlocks: 0,
        startDurationMin: durationMin,
        fixedStartMin: startMin,
      });
      setResizePreviewDurationMin(durationMin);
      setResizePreviewBlocks(null);
    },
    [canEdit],
  );

  const onResizePointerMove = useCallback(
    (event: ReactPointerEvent) => {
      if (!resizeState) return;
      const delta = event.clientY - resizeState.startY;
      if (resizeState.kind === "plan") {
        const next = blocksFromHeightPx(
          resizeState.startBlocks * pxPerSlot + delta,
          pxPerSlot,
        );
        setResizePreviewBlocks(next);
      } else {
        const nextMin = Math.max(
          PLAN_SLOT_MINUTES,
          Math.min(
            dayEnd - resizeState.fixedStartMin,
            Math.round(
              ((resizeState.startDurationMin / PLAN_SLOT_MINUTES) *
                pxPerSlot +
                delta) /
                pxPerSlot,
            ) * PLAN_SLOT_MINUTES,
          ),
        );
        setResizePreviewDurationMin(nextMin);
      }
    },
    [dayEnd, pxPerSlot, resizeState],
  );

  const finishResize = useCallback(() => {
    if (!resizeState) {
      setResizePreviewBlocks(null);
      setResizePreviewDurationMin(null);
      return;
    }
    if (resizeState.kind === "plan" && resizePreviewBlocks != null) {
      if (resizePreviewBlocks !== resizeState.startBlocks) {
        void onPlanChange(resizeState.taskId, {
          planBlocks: resizePreviewBlocks,
        });
      }
    }
    if (
      resizeState.kind === "fixed" &&
      resizePreviewDurationMin != null &&
      resizePreviewDurationMin !== resizeState.startDurationMin
    ) {
      const start = resizeState.fixedStartMin;
      void onScheduleChange(resizeState.taskId, {
        scheduledTime: minutesToHm(start),
        scheduledEndTime: minutesToHm(start + resizePreviewDurationMin),
      });
    }
    setResizeState(null);
    setResizePreviewBlocks(null);
    setResizePreviewDurationMin(null);
  }, [onPlanChange, onScheduleChange, resizePreviewBlocks, resizePreviewDurationMin, resizeState]);

  const dragMimeHandlers = useCallback(
    (taskId: string) => ({
      draggable: canEdit && resizeState?.taskId !== taskId,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.setData(DRAG_TASK_MIME, taskId);
        e.dataTransfer.effectAllowed = "move";
        const el = e.currentTarget as HTMLElement;
        const rect = el.getBoundingClientRect();
        dragGrabOffsetYRef.current = Math.max(0, e.clientY - rect.top);
        setDraggingTaskId(taskId);
      },
      onDragEnd: () => clearDrag(),
    }),
    [canEdit, clearDrag, resizeState?.taskId],
  );

  const stylesForTask = useCallback(
    (taskId: string) => {
      const task = taskById.get(taskId);
      const label = task?.labelId ? labelById.get(task.labelId) : undefined;
      if (label?.color) {
        return softLabelBlockStyle(label.color) as CSSProperties;
      }
      return undefined;
    },
    [labelById, taskById],
  );

  const previewGhost = useMemo(() => {
    if (!dragPreview || previewStartMin == null) return null;
    const task = taskById.get(dragPreview.taskId);
    if (!task) return null;
    const blocks =
      task.planBlocks && task.planBlocks > 0 ? Number(task.planBlocks) : 1;
    return {
      taskId: dragPreview.taskId,
      title: task.title,
      blocks,
      startHm: minutesToHm(previewStartMin),
      manual: true,
    };
  }, [dragPreview, previewStartMin, taskById]);

  const renderBlock = (p: PlanPlacement, opts?: { preview?: boolean }) => {
    const blocks =
      resizeState?.kind === "plan" &&
      resizeState.taskId === p.taskId &&
      resizePreviewBlocks != null
        ? resizePreviewBlocks
        : p.blocks;
    const auto = !p.manual;
    const meal = isPlanMealTask({ title: p.title });
    const taskRow = taskById.get(p.taskId);
    const done = taskRow?.status === "done";
    const lay = laneLayout.get(p.taskId) ?? { lane: 0, laneCount: 1 };
    const narrow = lay.laneCount > 1;
    const selected = selectedTaskId === p.taskId && !opts?.preview;
    const cutPending =
      clipboard?.op === "cut" &&
      clipboard.taskId === p.taskId &&
      !opts?.preview;
    const customStyle = stylesForTask(p.taskId);

    return (
      <div
        key={opts?.preview ? `${p.taskId}-preview` : p.taskId}
        data-plan-block=""
        {...(opts?.preview ? {} : dragMimeHandlers(p.taskId))}
        onClick={(e) => {
          e.stopPropagation();
          if (opts?.preview) return;
          setSelectedTaskId(p.taskId);
        }}
        className={cn(
          "group absolute flex flex-col overflow-hidden rounded-md font-semibold",
          "px-2 py-1",
          desktopLayout ? "text-[12px]" : "text-[11px]",
          selected && "z-20 outline-2 outline-solid outline-[var(--totd-accent)]",
          cutPending && "outline-1 outline-dashed outline-[#8B95A1]",
          done && !opts?.preview && "bg-[var(--totd-gray-100)] text-[#6B7684]",
          customStyle && !done && !opts?.preview && "plan-label-block",
          opts?.preview &&
            "pointer-events-none bg-[var(--totd-accent)]/12 shadow-sm outline-2 outline-dashed outline-[var(--totd-accent)]",
          meal &&
            "bg-[var(--totd-warm-soft)] text-[14px] leading-none text-[#191F28] dark:text-[#E8ECF2]",
          !opts?.preview &&
            !done &&
            !customStyle &&
            !meal &&
            (auto
              ? "bg-[var(--totd-accent-wash-2)] text-[#191F28] outline-1 outline-dashed outline-[var(--totd-accent-border-strong)] dark:text-[#E8ECF2]"
              : "bg-[var(--totd-soft)] text-[#191F28] dark:text-[#E8ECF2]"),
        )}
        style={{
          top: topForHm(p.startHm),
          height: Math.max(
            desktopLayout ? DESKTOP_MIN_BLOCK_PX : MIN_PX_PER_SLOT - 2,
            heightForBlocks(blocks),
          ),
          ...laneBoxStyle(lay.lane, lay.laneCount),
          ...(!done && !opts?.preview ? customStyle : undefined),
        }}
      >
        <div className="flex min-h-0 items-start gap-1">
          {!meal ? (
            <GripVertical className="mt-1 size-3 shrink-0 text-[#4E5968]" />
          ) : null}
          {!meal && p.listRank != null && p.listRank > 0 ? (
            <span className="shrink-0 rounded bg-[#191F28] px-1 text-[11px] font-semibold text-white tabular-nums">
              {p.listRank}
            </span>
          ) : null}
          <PlanTimelineTitle
            title={p.title}
            meal={meal}
            done={done}
            narrow={narrow}
            desktopLayout={desktopLayout}
          />
        </div>
        {canEdit && !meal && !done ? (
          <div
            role="separator"
            aria-label="길이 조절"
            className="absolute right-0 bottom-0 left-0 h-2 cursor-ns-resize bg-[var(--totd-accent)]/0 transition-colors group-hover:bg-[var(--totd-accent)]/15"
            onPointerDown={(e) => onPlanResizePointerDown(p.taskId, p.blocks, e)}
            onPointerMove={onResizePointerMove}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
          />
        ) : null}
      </div>
    );
  };

  const renderFixed = (f: PlanFixedSpan) => {
    const durationMin =
      resizeState?.kind === "fixed" &&
      resizeState.taskId === f.taskId &&
      resizePreviewDurationMin != null
        ? resizePreviewDurationMin
        : f.end - f.start;
    const lay = laneLayout.get(f.taskId) ?? { lane: 0, laneCount: 1 };
    const narrow = lay.laneCount > 1;
    const selected = selectedTaskId === f.taskId;
    const cutPending =
      clipboard?.op === "cut" && clipboard.taskId === f.taskId;
    const customStyle = stylesForTask(f.taskId);
    const fixedTask = taskById.get(f.taskId);
    const fixedDone = fixedTask?.status === "done";

    return (
      <div
        key={f.taskId}
        data-plan-block=""
        {...dragMimeHandlers(f.taskId)}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedTaskId(f.taskId);
        }}
        className={cn(
          "group absolute flex flex-col overflow-hidden rounded-md font-semibold",
          "px-2 py-1",
          desktopLayout ? "text-[12px]" : "text-[11px]",
          selected && "z-20 outline-2 outline-solid outline-[var(--totd-accent)] outline-offset-1",
          cutPending && "outline-1 outline-dashed outline-[#8B95A1]",
          fixedDone && "bg-[var(--totd-gray-100)] text-[#6B7684]",
          !fixedDone && !customStyle && "bg-[var(--totd-accent-soft)] text-[#191F28] dark:text-[#E8ECF2]",
          customStyle && !fixedDone && "plan-label-block",
        )}
        style={{
          top: topForMinutes(f.start),
          height: Math.max(
            desktopLayout ? DESKTOP_MIN_BLOCK_PX : MIN_PX_PER_SLOT - 2,
            heightForMinutes(durationMin),
          ),
          ...laneBoxStyle(lay.lane, lay.laneCount),
          ...(!fixedDone ? customStyle : undefined),
        }}
      >
        <div className="flex min-h-0 items-start gap-1">
          <GripVertical className="mt-1 size-3 shrink-0 text-[#4E5968]" />
          <PlanTimelineTitle
            title={f.title}
            done={fixedDone}
            narrow={narrow}
            desktopLayout={desktopLayout}
          />
        </div>
        {canEdit && !fixedDone ? (
          <div
            role="separator"
            aria-label="일정 길이 조절"
            className="absolute right-0 bottom-0 left-0 h-2 cursor-ns-resize bg-[var(--totd-accent)]/0 transition-colors group-hover:bg-[var(--totd-accent)]/12"
            onPointerDown={(e) =>
              onFixedResizePointerDown(f.taskId, f.start, f.end - f.start, e)
            }
            onPointerMove={onResizePointerMove}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
          />
        ) : null}
      </div>
    );
  };

  const empty =
    placements.length === 0 && fixed.length === 0 && poolTasks.length === 0;

  const autoCollapsePool = !empty && poolTasks.length === 0;
  const [poolPeekOpen, setPoolPeekOpen] = useState(false);
  const poolCollapsed = autoCollapsePool && !poolPeekOpen;

  useEffect(() => {
    if (poolTasks.length > 0) setPoolPeekOpen(false);
  }, [poolTasks.length]);

  const poolDropHandlers = {
    onDragOver: allowDrop,
    onDrop: (e: React.DragEvent) => {
      if (!canEdit) return;
      const fromPlan = e.dataTransfer.getData(DRAG_TASK_MIME);
      const plain = e.dataTransfer.getData("text/plain");
      const taskId = fromPlan || plain;
      if (!taskId) return;
      e.preventDefault();
      if (fromPlan) {
        void onUnplace(taskId);
        return;
      }
      if (onAddToPool) void onAddToPool(taskId);
    },
  };

  const requestResetPlanLayout = useCallback(() => {
    if (!canEdit) return;
    const ok = window.confirm(
      "고정 일정(캘린더)과 식사(🍙)만 남기고, 나머지 실행 블록을 할 일 목록으로 되돌릴까요?",
    );
    if (!ok) return;
    void onResetPlanLayout();
    setClipboard(null);
    clipboardRef.current = null;
    pasteSlotRef.current = null;
    setPasteSlot(null);
    setPasteMode(false);
    setSelectedTaskId(null);
  }, [canEdit, onResetPlanLayout]);

  return (
    <div className="mx-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-white dark:bg-[var(--card)]">
      {desktopLayout ? (
        /* PC: 실제 근무형태(일근·출근 등)와 시간대·상태를 한 줄 헤더로 — ⇄ 또는 길게 눌러 끌어 좌우 스왑 */
        <div
          ref={swapHeaderRef}
          onPointerDown={onSwapHeaderPointerDown}
          onPointerMove={onSwapHeaderPointerMove}
          onPointerUp={onSwapHeaderPointerUp}
          onPointerCancel={onSwapHeaderPointerCancel}
          onContextMenu={(e) => {
            if (swapArmedRef.current) e.preventDefault();
          }}
          className={cn(
            "flex shrink-0 items-center gap-2 px-3 py-2 select-none",
            onSwapSide && "touch-none",
            swapArmed && "totd-swap-armed cursor-grabbing",
          )}
        >
          <h2 className="shrink-0 text-[13px] leading-none font-semibold break-keep text-[#191F28] dark:text-[#E8ECF2]">
            {workScheduleLabel ?? "오늘 근무"}
          </h2>
          {workHeaderMeta ? (
            <span
              className="min-w-0 truncate text-[11px] leading-none font-medium text-[#4E5968] tabular-nums dark:text-[#C9CDD2]"
              title={workHeaderMeta}
            >
              {workHeaderMeta}
            </span>
          ) : null}
          <span className="min-w-0 flex-1" aria-hidden />
          {swapArmed ? (
            <span className="shrink-0 rounded-md bg-[var(--totd-accent-soft)] px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-[var(--totd-accent-ink)]">
              {swapCrossed
                ? timelineSide === "right"
                  ? "놓으면 왼쪽으로 이동"
                  : "놓으면 오른쪽으로 이동"
                : timelineSide === "right"
                  ? "왼쪽으로 끌어서 놓기"
                  : "오른쪽으로 끌어서 놓기"}
            </span>
          ) : null}
          {onSwapSide ? (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onSwapSide}
              title="좌우 위치 바꾸기"
              aria-label="좌우 위치 바꾸기"
              className="grid size-8 min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
            >
              <ArrowLeftRight className="size-4" />
            </button>
          ) : null}
        </div>
      ) : workScheduleLabel ? (
        <div className="shrink-0 bg-[var(--totd-gray-50)] px-3 py-2 dark:bg-[var(--card)]">
          <p className="text-[12px] leading-none font-semibold text-[var(--totd-accent)]">오늘 근무</p>
          <p className="mt-1 text-[13px] leading-tight font-semibold text-[#191F28] dark:text-[#E8ECF2]">
            {workScheduleLabel}
          </p>
        </div>
      ) : null}
      {!desktopLayout && (canEdit || (mealSkipped && onRestoreMeal)) ? (
        <div className="flex shrink-0 items-center justify-end gap-1 px-2 py-1">
          {mealSkipped && onRestoreMeal ? (
            <button
              type="button"
              onClick={() => void onRestoreMeal()}
              className="min-h-[32px] rounded-md px-3 text-[12px] font-semibold text-[var(--totd-warm-ink)] hover:bg-[var(--totd-warm-soft)]"
              title="오늘 식사(🍙) 블록을 다시 풀에 넣기"
            >
              🍙 식사 다시 넣기
            </button>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              onClick={requestResetPlanLayout}
              className="min-h-[32px] rounded-md px-3 text-[12px] font-semibold text-[#4E5968] hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] dark:hover:bg-white/10"
            >
              재배치
            </button>
          ) : null}
        </div>
      ) : null}
      {empty ? (
        <div className="px-4 py-8 text-center">
          <p className="text-[15px] font-semibold text-[#191F28]">
            실행 블록이 없어요
          </p>
        </div>
      ) : (
        <div
          className={cn(
            "min-h-0 flex-1 transition-[grid-template-columns] duration-200 ease-out",
            desktopLayout
              ? "flex flex-col"
              : cn(
                  "grid",
                  poolCollapsed
                    ? "grid-cols-[28px_minmax(0,1fr)]"
                    : "grid-cols-[minmax(0,38%)_minmax(0,1fr)]",
                ),
          )}
        >
          {desktopLayout ? (
            <div
              className="shrink-0 bg-[var(--totd-gray-50)] px-2 py-2 dark:bg-[var(--background)]"
              aria-label="대기 할 일"
              {...poolDropHandlers}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPoolBarOpen((v) => !v)}
                  aria-expanded={poolBarOpen}
                  className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold text-[#4E5968] hover:bg-[var(--totd-gray-100)]"
                >
                  <ChevronDown
                    className={cn(
                      "size-4 transition-transform",
                      !poolBarOpen && "-rotate-90",
                    )}
                  />
                  대기 할 일
                  <span className="rounded bg-[var(--totd-soft)] px-1 text-[11px] font-semibold text-[var(--totd-accent)] tabular-nums">
                    {poolTasks.length}
                  </span>
                </button>
                <span className="min-w-0 flex-1" aria-hidden />
                {mealSkipped && onRestoreMeal ? (
                  <button
                    type="button"
                    onClick={() => void onRestoreMeal()}
                    className="shrink-0 rounded-md px-2 py-1 text-[12px] leading-none font-semibold text-[var(--totd-warm-ink)] transition-colors hover:bg-[var(--totd-warm-soft)]"
                    title="오늘 식사(🍙) 블록을 다시 풀에 넣기"
                  >
                    🍙 식사 다시 넣기
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    type="button"
                    onClick={requestResetPlanLayout}
                    className="shrink-0 rounded-md px-2 py-1 text-[12px] leading-none font-semibold text-[#4E5968] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] dark:hover:bg-white/10"
                    title="고정 일정(캘린더)과 식사(🍙)만 남기고 실행 블록 되돌리기"
                  >
                    재배치
                  </button>
                ) : null}
              </div>
              {poolBarOpen ? (
                <ul className="mt-1 flex flex-wrap items-center gap-1">
                  {poolTasks.length === 0 ? (
                    <li className="px-1 py-1 text-[12px] text-[#4E5968]">
                      비어 있어요
                    </li>
                  ) : (
                    poolTasks.map((task) => {
                      const meal = isPlanMealTask(task);
                      const label = task.labelId
                        ? labelById.get(task.labelId)
                        : undefined;
                      const armed = activeArmedId === task.id;
                      return (
                        <li key={task.id} className="flex items-center gap-1">
                          <button
                            type="button"
                            {...dragMimeHandlers(task.id)}
                            disabled={!canEdit}
                            onClick={() => {
                              if (!canEdit) return;
                              if (activeArmedId === task.id) {
                                setArmedTaskId(null);
                              } else {
                                setArmedTaskId(task.id);
                                clearClipboard();
                              }
                            }}
                            aria-pressed={armed}
                            title={
                              meal
                                ? "🍙 식사 — 클릭 후 타임라인에 배치"
                                : `${task.title} — 클릭 후 타임라인에 배치`
                            }
                            className={cn(
                              "flex min-h-[28px] max-w-[240px] items-center gap-1 rounded-lg bg-white px-2 py-1 text-left text-[12px] font-medium text-[#191F28] active:scale-[0.99] dark:bg-[var(--card)]",
                              meal && "bg-[var(--totd-warm-soft)] px-3 text-[15px]",
                              !canEdit && "bg-[var(--totd-gray-50)] text-[#4E5968]",
                              armed &&
                                "bg-[var(--totd-soft)] outline-2 outline-solid outline-[var(--totd-accent)]",
                            )}
                          >
                            {meal ? (
                              <span>{task.title}</span>
                            ) : label ? (
                              <span
                                className="size-2 shrink-0 rounded-full"
                                style={{ backgroundColor: label.color }}
                              />
                            ) : (
                              <GripVertical className="size-3 shrink-0 text-[#4E5968]" />
                            )}
                            {!meal ? (
                              <span className="min-w-0 truncate">
                                {task.title}
                              </span>
                            ) : null}
                            {!meal && task.planBlocks && task.planBlocks > 0 ? (
                              <span className="shrink-0 rounded bg-[var(--totd-soft)] px-1 text-[11px] font-semibold text-[var(--totd-accent)] tabular-nums">
                                {task.planBlocks}
                              </span>
                            ) : null}
                          </button>
                          {canEdit && onDismissFromPool ? (
                            <button
                              type="button"
                              onClick={() => void onDismissFromPool(task.id)}
                              className="grid size-8 shrink-0 place-items-center rounded-lg text-[#4E5968] transition-colors hover:bg-[#FFF1F1] hover:text-[#F04452]"
                              aria-label={
                                meal ? "식사 항목 제거" : "대기 목록에서 빼기"
                              }
                              title={meal ? "식사 항목 제거" : "대기에서 제거"}
                            >
                              <X className="size-4" />
                            </button>
                          ) : null}
                        </li>
                      );
                    })
                  )}
                </ul>
              ) : null}
            </div>
          ) : poolCollapsed ? (
            <div
              className="flex min-h-0 flex-col items-center bg-[var(--totd-gray-50)] py-2 dark:bg-[var(--background)]"
              aria-label="대기 할 일 접힘"
              {...poolDropHandlers}
            >
              <button
                type="button"
                className="flex flex-1 flex-col items-center justify-center gap-1 text-[#8B95A1] hover:text-[var(--totd-accent)]"
                aria-label="할 일 목록 펼치기"
                onClick={() => setPoolPeekOpen(true)}
              >
                <ChevronRight className="size-4 shrink-0" />
                <span className="text-[11px] font-semibold [writing-mode:vertical-rl]">
                  할일
                </span>
              </button>
            </div>
          ) : (
            <div
              className="flex min-h-0 min-w-0 flex-col bg-[var(--totd-gray-50)] dark:bg-[var(--background)]"
              aria-label="대기 할 일"
              {...poolDropHandlers}
            >
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-2">
              {poolTasks.length === 0 ? (
                <li className="rounded-lg px-2 py-3 text-center text-[12px] text-[#4E5968]">
                  비어 있어요
                </li>
              ) : (
                poolTasks.map((task) => {
                  const onTimeline = placementById.has(task.id);
                  const meal = isPlanMealTask(task);
                  const label = task.labelId
                    ? labelById.get(task.labelId)
                    : undefined;
                  const armed = activeArmedId === task.id;
                  return (
                    <li key={task.id} className="flex items-stretch gap-1">
                      <button
                        type="button"
                        {...dragMimeHandlers(task.id)}
                        disabled={!canEdit}
                        onClick={() => {
                          if (!canEdit) return;
                          if (activeArmedId === task.id) {
                            setArmedTaskId(null);
                          } else {
                            setArmedTaskId(task.id);
                            clearClipboard();
                          }
                        }}
                        aria-pressed={armed}
                        className={cn(
                          "flex min-w-0 flex-1 gap-1 rounded-lg bg-white px-2 py-2 text-left text-[12px] font-medium text-[#191F28] active:scale-[0.99] dark:bg-[var(--card)]",
                          desktopLayout
                            ? "items-start"
                            : "items-center",
                          meal &&
                            "justify-center bg-[var(--totd-warm-soft)] py-2 text-[18px]",
                          !canEdit && "bg-[var(--totd-gray-50)] text-[#4E5968]",
                          onTimeline && "text-[#4E5968]",
                          armed && "bg-[var(--totd-soft)] outline-2 outline-solid outline-[var(--totd-accent)]",
                        )}
                        aria-label={meal ? "식사 블록" : undefined}
                      >
                        {meal ? (
                          <span>{task.title}</span>
                        ) : label ? (
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: label.color }}
                          />
                        ) : (
                          <GripVertical className="size-4 shrink-0 text-[#4E5968]" />
                        )}
                        {!meal ? (
                          <span
                            className={cn(
                              "min-w-0 flex-1",
                              desktopLayout
                                ? "break-words leading-snug"
                                : "truncate",
                            )}
                          >
                            {task.title}
                          </span>
                        ) : null}
                        {!meal && task.planBlocks && task.planBlocks > 0 ? (
                          <span className="shrink-0 rounded bg-[var(--totd-soft)] px-2 py-1 text-[11px] font-semibold tabular-nums text-[var(--totd-accent)]">
                            {task.planBlocks}
                          </span>
                        ) : null}
                      </button>
                      {canEdit && onDismissFromPool ? (
                        <button
                          type="button"
                          onClick={() => void onDismissFromPool(task.id)}
                          className="grid size-8 shrink-0 place-items-center rounded-lg text-[#4E5968] transition-colors hover:bg-[#FFF1F1] hover:text-[#F04452]"
                          aria-label={
                            meal ? "식사 항목 제거" : "대기 목록에서 빼기"
                          }
                          title={meal ? "풀에서 삭제" : "대기에서 제거"}
                        >
                          <X className="size-4" />
                        </button>
                      ) : null}
                    </li>
                  );
                })
              )}
            </ul>
            </div>
          )}
          <div
            ref={timelineWrapRef}
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
            aria-label={eveningMode ? "18시 이후 타임라인" : "실행 타임라인"}
          >
            {eveningMode ? (
              <button
                type="button"
                className="flex w-full shrink-0 touch-manipulation items-center gap-2 bg-[var(--totd-warm-soft)] px-3 py-2 text-left active:bg-[var(--totd-warm-soft-2)]"
                onClick={leaveEveningTimeline}
              >
                <span className="text-[18px] leading-none" aria-hidden>
                  😑
                </span>
                <span className="text-[12px] font-semibold text-[#4E5968]">
                  18시 이후
                </span>
                <span className="text-[11px] font-medium text-[#4E5968] dark:text-[#C9CDD2]">
                  ← 낮 타임라인
                </span>
              </button>
            ) : null}
            <div
              ref={timelineScrollRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
              <div className="pb-3">
              <div
                className="grid grid-cols-[56px_1fr]"
                style={{ height: laneHeight }}
                onDragOver={onTimelineDragOver}
                onDragLeave={(e) => {
                  if (
                    e.currentTarget.contains(e.relatedTarget as Node | null)
                  ) {
                    return;
                  }
                  setDragPreview(null);
                }}
                onDrop={(e) => {
                  if (!canEdit) return;
                  const taskId = e.dataTransfer.getData(DRAG_TASK_MIME);
                  if (!taskId) return;
                  e.preventDefault();
                  commitDropOnTimeline(
                    taskId,
                    blockTopYFromClientY(e.clientY),
                    e.clientX,
                  );
                  clearDrag();
                }}
              >
              <div
                className="relative"
                style={{ height: laneHeight }}
              >
                {axisMarks.map(({ min, label, major }) => (
                  <div key={min} aria-hidden>
                    <div
                      className={cn(
                        "pointer-events-none absolute right-0 h-px",
                        major
                          ? "w-1.5 bg-[#98A2AE] dark:bg-white/30"
                          : "w-1 bg-[#D1D6DB] dark:bg-white/20",
                      )}
                      style={{ top: topForMinutes(min) }}
                    />
                    <span
                      className={cn(
                        "pointer-events-none absolute right-3 -translate-y-1/2 text-[11px] leading-none tabular-nums text-[#191F28] dark:text-[#E8ECF2]",
                        major ? "font-semibold" : "font-medium",
                      )}
                      style={{ top: topForMinutes(min) }}
                    >
                      {label}
                    </span>
                  </div>
                ))}
              </div>
              <div
                ref={timelineLaneRef}
                onDragOver={onTimelineDragOver}
                onPointerDown={(e) => {
                  const target = e.target as HTMLElement;
                  const onBlock = target.closest("[data-plan-block]");
                  const onDraggable = target.closest("[draggable='true']");
                  if (activeArmedId && canEdit && !onDraggable) {
                    const lane = timelineLaneRef.current;
                    if (lane) {
                      const rect = lane.getBoundingClientRect();
                      const offsetY = Math.max(
                        0,
                        Math.min(laneHeight, e.clientY - rect.top),
                      );
                      if (
                        applyTaskAtTimelinePoint(
                          activeArmedId,
                          offsetY,
                          e.clientX,
                        )
                      ) {
                        setArmedTaskId(null);
                      }
                    }
                    return;
                  }
                  if (onBlock) return;
                  if (clipboardRef.current) {
                    onTimelinePickPasteSlot(e.clientY, e.clientX);
                    return;
                  }
                  setSelectedTaskId(null);
                }}
                className="plan-timeline-grid relative min-w-0"
                style={
                  {
                    height: laneHeight,
                    "--slot": `${pxPerSlot}px`,
                    backgroundPositionY: `${padPx}px`,
                  } as CSSProperties
                }
              >
                {workScheduleInWindow.map((seg) => (
                  <div
                    key={seg.id}
                    className="pointer-events-none absolute inset-x-1 z-0 flex flex-col justify-center rounded-md bg-[var(--totd-soft)] px-2 py-1"
                    style={{
                      top: topForMinutes(seg.start),
                      height: Math.max(
                        MIN_PX_PER_SLOT - 2,
                        heightForMinutes(seg.end - seg.start),
                      ),
                    }}
                  >
                    <span
                      className={cn(
                        "leading-tight font-semibold text-[#191F28] dark:text-[#E8ECF2]",
                        desktopLayout ? "text-[12px]" : "text-[11px]",
                      )}
                    >
                      {seg.title}
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-[#191F28] dark:text-[#E8ECF2]">
                      {minutesToHm(seg.start)}–{minutesToHm(seg.end)}
                    </span>
                  </div>
                ))}
                {visibleFixed
                  .filter(
                    (f) =>
                      !dragPreview || f.taskId !== dragPreview.taskId,
                  )
                  .map((f) => renderFixed(f))}
                {visiblePlacements
                  .filter(
                    (p) =>
                      !dragPreview || p.taskId !== dragPreview.taskId,
                  )
                  .map((p) => renderBlock(p))}
                {visiblePasteSlot ? (
                  <div
                    className="pointer-events-none absolute z-40 rounded-md bg-[var(--totd-accent)]/20 shadow-sm outline-2 outline-dashed outline-[var(--totd-accent)]"
                    style={{
                      top: topForHm(visiblePasteSlot.startHm),
                      height: heightForBlocks(pasteMarkerBlocks),
                      ...laneBoxStyle(visiblePasteSlot.planLaneIndex, 2),
                    }}
                    aria-hidden
                  />
                ) : null}
                {activeArmedId && !pasteMode ? (
                  <div className="pointer-events-none absolute inset-x-2 top-2 z-40 rounded-lg bg-[var(--totd-accent)]/90 px-2 py-1 text-center text-[12px] font-semibold text-white shadow">
                    타임라인 칸을 클릭해 배치 · Esc 취소
                  </div>
                ) : null}
                {pasteMode && clipboard && !visiblePasteSlot ? (
                  <div className="pointer-events-none absolute inset-x-2 top-2 z-40 rounded-lg bg-[var(--totd-accent)]/90 px-2 py-1 text-center text-[12px] font-semibold text-white shadow">
                    붙일 칸을 탭하세요 · Ctrl+V (⌘V)로 붙여넣기
                  </div>
                ) : null}
                {pasteMode && clipboard && visiblePasteSlot ? (
                  <div className="pointer-events-none absolute inset-x-2 top-2 z-40 rounded-lg bg-[var(--totd-accent)]/90 px-2 py-1 text-center text-[12px] font-semibold text-white shadow">
                    Ctrl+V (⌘V)로 붙여넣기
                  </div>
                ) : null}
                {previewGhost
                  ? renderBlock(
                      {
                        taskId: previewGhost.taskId,
                        title: previewGhost.title,
                        blocks: previewGhost.blocks,
                        startHm: previewGhost.startHm,
                        endHm: planEndHmFrom(
                          previewGhost.startHm,
                          previewGhost.blocks,
                        ),
                        manual: true,
                      },
                      { preview: true },
                    )
                  : null}
                {!eveningMode ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      enterEveningTimeline();
                    }}
                    className="absolute left-1/2 z-30 flex size-10 -translate-x-1/2 touch-manipulation items-center justify-center rounded-full bg-white/95 text-[22px] leading-none shadow-sm active:scale-95"
                    style={{ top: topForHm(PLAN_EVENING_ENTRY_MARK) }}
                    aria-label="18시 이후 야근 타임라인 열기"
                  >
                    😑
                  </button>
                ) : null}
              </div>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}