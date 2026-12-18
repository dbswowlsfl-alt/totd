"use client";

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { GripVertical } from "lucide-react";
import {
  DEFAULT_PLAN_DAY_START,
  PLAN_SLOT_MINUTES,
  PLAN_TIMELINE_END,
  autoPlacePlanBlocks,
  blocksFromHeightPx,
  buildPlanObstacles,
  hmToMinutes,
  minutesToHm,
  planTimelineAxisLabels,
  resolvePlanStartMinutes,
  resolveSpanStartMinutes,
  snapYToStartHm,
  type PlanFixedSpan,
  type PlanPlacement,
} from "@/lib/plan-blocks";
import type { Task } from "@/lib/types";
import { compareTasksForList } from "@/lib/task-order";
import { cn } from "@/lib/utils";

const TIMELINE_START = DEFAULT_PLAN_DAY_START;
const MIN_PX_PER_SLOT = 13;
/** 타임라인 맨 위 여백 (반 칸) */
const TIMELINE_PAD_SLOTS = 0.5;

type Props = {
  tasks: Task[];
  viewDay: string;
  canEdit: boolean;
  onPlanChange: (
    taskId: string,
    patch: { planStartTime?: string | null; planBlocks?: number | null },
  ) => void | Promise<void>;
  onScheduleChange: (
    taskId: string,
    patch: { scheduledTime: string; scheduledEndTime: string },
  ) => void | Promise<void>;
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

export function TodayPlanBlocksPanel({
  tasks,
  viewDay,
  canEdit,
  onPlanChange,
  onScheduleChange,
}: Props) {
  const timelineWrapRef = useRef<HTMLDivElement>(null);
  const timelineLaneRef = useRef<HTMLDivElement>(null);
  const [pxPerSlot, setPxPerSlot] = useState(20);

  const { placements, fixed } = useMemo(
    () => autoPlacePlanBlocks(tasks, viewDay),
    [tasks, viewDay],
  );

  const placementById = useMemo(
    () => new Map(placements.map((p) => [p.taskId, p])),
    [placements],
  );

  const poolTasks = useMemo(() => {
    return tasks
      .filter((t) => t.status !== "done" && !t.planStartTime)
      .filter((t) => !isScheduledOnDay(t, viewDay))
      .sort((a, b) => compareTasksForList(a, b, viewDay));
  }, [tasks, viewDay]);

  const dayStart = hmToMinutes(TIMELINE_START);
  const dayEnd = hmToMinutes(PLAN_TIMELINE_END);
  const slotCount = (dayEnd - dayStart) / PLAN_SLOT_MINUTES;
  const padPx = TIMELINE_PAD_SLOTS * pxPerSlot;
  const laneHeight = padPx + slotCount * pxPerSlot;
  const ticks = planTimelineAxisLabels(TIMELINE_START, PLAN_TIMELINE_END);

  useLayoutEffect(() => {
    const el = timelineWrapRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.clientHeight;
      if (h < 40) return;
      const slotsWithPad = slotCount + TIMELINE_PAD_SLOTS;
      const next = Math.max(
        MIN_PX_PER_SLOT,
        Math.floor(h / Math.max(1, slotsWithPad)),
      );
      setPxPerSlot(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [slotCount]);

  const topForMinutes = useCallback(
    (minutes: number) =>
      padPx + ((minutes - dayStart) / PLAN_SLOT_MINUTES) * pxPerSlot,
    [dayStart, padPx, pxPerSlot],
  );

  const topForHm = useCallback(
    (hm: string) => topForMinutes(hmToMinutes(hm)),
    [topForMinutes],
  );

  const heightForBlocks = useCallback(
    (blocks: number) => blocks * pxPerSlot,
    [pxPerSlot],
  );

  const heightForMinutes = useCallback(
    (minutes: number) => (minutes / PLAN_SLOT_MINUTES) * pxPerSlot,
    [pxPerSlot],
  );

  const offsetYFromEvent = useCallback(
    (clientY: number) => {
      const lane = timelineLaneRef.current;
      if (!lane) return padPx;
      const rect = lane.getBoundingClientRect();
      return Math.max(0, Math.min(laneHeight, clientY - rect.top));
    },
    [laneHeight, padPx],
  );

  const commitDrop = useCallback(
    (taskId: string, offsetY: number) => {
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return;

      if (isScheduledOnDay(task, viewDay)) {
        const durationMin = scheduledDurationMin(task);
        const desired = hmToMinutes(
          snapYToStartHm(offsetY, TIMELINE_START, pxPerSlot, padPx),
        );
        const obstacles = buildPlanObstacles(fixed, placements, taskId);
        const resolved = resolveSpanStartMinutes(
          desired,
          durationMin,
          obstacles,
        );
        if (resolved == null) return;
        void onScheduleChange(taskId, {
          scheduledTime: minutesToHm(resolved),
          scheduledEndTime: minutesToHm(resolved + durationMin),
        });
        return;
      }

      const blocks =
        task.planBlocks && task.planBlocks > 0 ? Number(task.planBlocks) : 1;
      const durationMin = Math.round(blocks * PLAN_SLOT_MINUTES);
      const desired = hmToMinutes(
        snapYToStartHm(offsetY, TIMELINE_START, pxPerSlot, padPx),
      );
      const resolved = resolvePlanStartMinutes(
        desired,
        durationMin,
        fixed,
        placements,
        taskId,
      );
      if (resolved == null) return;
      void onPlanChange(taskId, {
        planBlocks: blocks,
        planStartTime: minutesToHm(resolved),
      });
    },
    [
      fixed,
      onPlanChange,
      onScheduleChange,
      padPx,
      placements,
      pxPerSlot,
      tasks,
      viewDay,
    ],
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
      const end = start + resizePreviewDurationMin;
      const obstacles = buildPlanObstacles(
        fixed,
        placements,
        resizeState.taskId,
      );
      if (!obstacles.some((o) => start < o.end && end > o.start)) {
        void onScheduleChange(resizeState.taskId, {
          scheduledTime: minutesToHm(start),
          scheduledEndTime: minutesToHm(end),
        });
      }
    }
    setResizeState(null);
    setResizePreviewBlocks(null);
    setResizePreviewDurationMin(null);
  }, [
    fixed,
    onPlanChange,
    onScheduleChange,
    placements,
    resizePreviewBlocks,
    resizePreviewDurationMin,
    resizeState,
  ]);

  const renderBlock = (p: PlanPlacement) => {
    const blocks =
      resizeState?.kind === "plan" &&
      resizeState.taskId === p.taskId &&
      resizePreviewBlocks != null
        ? resizePreviewBlocks
        : p.blocks;
    const half = blocks % 1 >= 0.5 && blocks < 1;
    const auto = !p.manual;

    return (
      <div
        key={p.taskId}
        draggable={canEdit && resizeState?.taskId !== p.taskId}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TASK_MIME, p.taskId);
          e.dataTransfer.effectAllowed = "move";
        }}
        className={cn(
          "group absolute right-0.5 left-0.5 flex flex-col overflow-hidden rounded-md border px-1.5 py-0.5 text-[10px] font-semibold text-[#1B3A66]",
          auto
            ? "border-dashed border-[#A8C9F5]/90 bg-[#EDF5FF]/95"
            : half && blocks < 1
              ? "border-dashed border-[#C5DCFF] bg-[#EDF5FF]"
              : "border-[#C5DCFF] bg-[#DCEBFF]",
        )}
        style={{
          top: topForHm(p.startHm),
          height: Math.max(MIN_PX_PER_SLOT - 2, heightForBlocks(blocks)),
        }}
      >
        <div className="flex min-h-0 items-start gap-0.5">
          <GripVertical className="mt-0.5 size-3 shrink-0 opacity-40" />
          {p.listRank != null && p.listRank > 0 ? (
            <span className="rounded bg-[#191F28] px-1 text-[8px] font-extrabold text-white tabular-nums">
              {p.listRank}
            </span>
          ) : null}
          <span className="line-clamp-2 min-w-0 flex-1 leading-tight">
            {p.title}
          </span>
        </div>
        {canEdit ? (
          <div
            role="separator"
            aria-label="길이 조절"
            className="absolute right-0 bottom-0 left-0 h-2 cursor-ns-resize bg-[#3182F6]/0 transition-colors group-hover:bg-[#3182F6]/15"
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

    return (
      <div
        key={f.taskId}
        draggable={canEdit && resizeState?.taskId !== f.taskId}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TASK_MIME, f.taskId);
          e.dataTransfer.effectAllowed = "move";
        }}
        className="group absolute right-0.5 left-0.5 flex flex-col overflow-hidden rounded-md border border-[#D4C4FF] bg-[#F3EEFF] px-1.5 py-0.5 text-[10px] font-semibold text-[#5B35D5]"
        style={{
          top: topForMinutes(f.start),
          height: Math.max(MIN_PX_PER_SLOT - 2, heightForMinutes(durationMin)),
        }}
      >
        <div className="flex min-h-0 items-start gap-0.5">
          <GripVertical className="mt-0.5 size-3 shrink-0 opacity-40" />
          <span className="line-clamp-2 min-w-0 flex-1 leading-tight">
            {f.title}
          </span>
        </div>
        {canEdit ? (
          <div
            role="separator"
            aria-label="일정 길이 조절"
            className="absolute right-0 bottom-0 left-0 h-2 cursor-ns-resize bg-[#6E44FF]/0 transition-colors group-hover:bg-[#6E44FF]/12"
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

  return (
    <div className="mx-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-[#F2F4F6] dark:bg-[#171a21] dark:ring-white/[0.08]">
      {empty ? (
        <div className="px-4 py-8 text-center">
          <p className="text-[14px] font-semibold text-[#191F28]">
            실행 블록이 없어요
          </p>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,38%)_minmax(0,1fr)] divide-x divide-[#F2F4F6]">
          <div
            className="flex min-h-0 flex-col bg-[#FAFBFC] dark:bg-[#14161c]"
            aria-label="배치 전 할 일"
          >
            <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-1.5 pt-2">
              {poolTasks.length === 0 ? (
                <li className="rounded-lg px-2 py-3 text-center text-[11px] text-[#B0B8C1]">
                  비어 있어요
                </li>
              ) : (
                poolTasks.map((task) => {
                  const onTimeline = placementById.has(task.id);
                  return (
                    <li key={task.id}>
                      <button
                        type="button"
                        draggable={canEdit}
                        disabled={!canEdit}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(DRAG_TASK_MIME, task.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        className={cn(
                          "flex w-full items-center gap-1 rounded-lg border border-transparent bg-white px-2 py-1.5 text-left text-[11px] font-medium text-[#191F28] shadow-sm ring-1 ring-[#ECEEF2] active:scale-[0.99] dark:bg-[#1c2029] dark:ring-white/10",
                          !canEdit && "opacity-60",
                          onTimeline && "opacity-70",
                        )}
                      >
                        <GripVertical className="size-3.5 shrink-0 text-[#B0B8C1]" />
                        <span className="min-w-0 flex-1 truncate">
                          {task.title}
                        </span>
                        {task.planBlocks && task.planBlocks > 0 ? (
                          <span className="shrink-0 rounded bg-[#E8F1FF] px-1 text-[9px] font-bold tabular-nums text-[#3182F6]">
                            {task.planBlocks}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
          <div
            ref={timelineWrapRef}
            className="flex min-h-0 min-w-0 flex-col overflow-hidden"
            aria-label="실행 타임라인"
          >
            <div
              className="grid min-h-0 flex-1 grid-cols-[34px_1fr]"
              onDragOver={(e) => {
                if (!canEdit) return;
                if (e.dataTransfer.types.includes(DRAG_TASK_MIME)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }
              }}
              onDrop={(e) => {
                if (!canEdit) return;
                const taskId = e.dataTransfer.getData(DRAG_TASK_MIME);
                if (!taskId) return;
                e.preventDefault();
                commitDrop(taskId, offsetYFromEvent(e.clientY));
              }}
            >
              <div
                className="relative border-r border-[#F2F4F6]"
                style={{ height: laneHeight }}
              >
                {ticks.map((t) => (
                  <span
                    key={t}
                    className="absolute right-0.5 text-[8px] font-semibold tabular-nums text-[#8B95A1]"
                    style={{ top: topForHm(t) }}
                  >
                    {t}
                  </span>
                ))}
              </div>
              <div
                ref={timelineLaneRef}
                className="relative min-w-0 bg-[repeating-linear-gradient(to_bottom,transparent,transparent_calc(var(--slot)-1px),#F2F4F6_var(--slot))]"
                style={
                  {
                    height: laneHeight,
                    "--slot": `${pxPerSlot}px`,
                    backgroundPositionY: `${padPx}px`,
                  } as CSSProperties
                }
              >
                {fixed.map((f) => renderFixed(f))}
                {placements.map((p) => renderBlock(p))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}