"use client";

import { useCallback, useMemo, useState } from "react";
import { GripVertical } from "lucide-react";
import {
  ExamTaskRecordCurrentPill,
  ExamTaskRecordHistory,
  ExamTaskRecordRoot,
  ExamTaskRecordStatusAddon,
} from "@/components/exam-task-record";
import {
  ExamTaskLinkMemoPanels,
  ExamTaskLinkMemoRoot,
  ExamTaskLinkMemoToolbarIcons,
} from "@/components/exam-task-link-memo";
import { Checkbox } from "@/components/ui/checkbox";
import {
  TaskListRankBadge,
  taskListRankFocusClass,
  useTaskListRankKeyboard,
} from "@/components/task-list-rank";
import { updateTaskDetails, patchTask } from "@/lib/client-api";
import {
  FEATURE_EXAM_TASK_LINK_MEMO,
  FEATURE_TASK_LIST_RANK,
} from "@/lib/features";
import { compareTasksForList } from "@/lib/task-order";
import type { Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_CYCLE: TaskStatus[] = ["todo", "doing", "done"];
const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "대기",
  doing: "진행",
  done: "완료",
};

function nextStatus(status: TaskStatus): TaskStatus {
  const index = STATUS_CYCLE.indexOf(status);
  return STATUS_CYCLE[(index + 1) % STATUS_CYCLE.length]!;
}

type Chip = { id: string; name: string };

type Props = {
  tasks: Task[];
  viewDate: string;
  statusChips: Chip[];
  chipNameById: Map<string, string>;
  busy?: boolean;
  onRefresh: () => void | Promise<void>;
  onOpenSettings?: () => void;
  dragMoveEnabled?: boolean;
  onDragTask?: (taskId: string | null) => void;
  moveMode?: boolean;
  onMoveModeChange?: (on: boolean) => void;
  selectedMoveIds?: Set<string>;
  onToggleMoveSelect?: (taskId: string) => void;
  onMoveSelectionToDate?: (targetDate: string) => void;
  prepDateKeys?: string[];
  /** PC: 2열 그리드 */
  denseGrid?: boolean;
};

export function ExamDailyTaskList({
  tasks,
  viewDate,
  statusChips,
  chipNameById,
  busy,
  onRefresh,
  onOpenSettings,
  dragMoveEnabled,
  onDragTask,
  moveMode,
  onMoveModeChange,
  selectedMoveIds,
  onToggleMoveSelect,
  denseGrid = false,
}: Props) {
  const [localDragId, setLocalDragId] = useState<string | null>(null);
  const [rankFocusTaskId, setRankFocusTaskId] = useState<string | null>(null);

  const orderedTasks = useMemo(() => {
    const list = [...tasks];
    if (FEATURE_TASK_LIST_RANK) {
      list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return compareTasksForList(a, b, viewDate);
      });
    }
    return list;
  }, [tasks, viewDate]);

  const applyListRank = useCallback(
    async (taskId: string, rank: number | null) => {
      if (busy || moveMode) return;
      await updateTaskDetails(taskId, { listRank: rank }, viewDate);
      await onRefresh();
    },
    [busy, moveMode, onRefresh, viewDate],
  );

  useTaskListRankKeyboard({
    enabled: FEATURE_TASK_LIST_RANK && !busy && !moveMode,
    focusedTaskId: rankFocusTaskId,
    onSetRank: applyListRank,
  });

  if (tasks.length === 0) {
    return (
      <div className="mx-2 rounded-2xl bg-[var(--totd-gray-50)] px-4 py-8 text-center">
        <p className="text-[14px] font-semibold text-[#191F28]">
          이 날짜에 시험 할 일이 없어요
        </p>
        <p className="mt-1 text-[12px] text-[#8B95A1]">
          {onOpenSettings ? (
            <>
              <button
                type="button"
                className="font-semibold text-[var(--totd-accent)] underline underline-offset-2"
                onClick={onOpenSettings}
              >
                설정
              </button>
              에서 요일을 배정한 뒤 「할 일 가져오기」를 눌러 주세요.
            </>
          ) : (
            "설정에서 요일을 배정한 뒤 할 일을 가져와 주세요."
          )}
        </p>
      </div>
    );
  }

  const hasStatusExtra = (task: Task) =>
    (task.examStatusLog?.length ?? 0) > 0 || statusChips.length > 0;

  const showMoveChrome = dragMoveEnabled && onMoveModeChange;

  return (
    <div>
      {showMoveChrome ? (
        <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
          <button
            type="button"
            onClick={() => onMoveModeChange(!moveMode)}
            className={cn(
              "rounded-lg px-2.5 py-1 text-[11px] font-bold",
              moveMode
                ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]"
                : "bg-[var(--totd-gray-100)] text-[#6B7684]",
            )}
          >
            {moveMode ? "옮기기 취소" : "한번에 옮기기"}
          </button>
          {moveMode ? (
            <span className="text-[11px] font-semibold text-[#8B95A1]">
              선택 {selectedMoveIds?.size ?? 0} · 위 날짜줄에 놓기
            </span>
          ) : (
            <span className="text-[11px] text-[#B0B8C1]">
              핸들 드래그 → 날짜줄
            </span>
          )}
        </div>
      ) : null}

      <ul
        className={cn(
          denseGrid ? "grid grid-cols-2 gap-2" : "space-y-2",
        )}
      >
        {orderedTasks.map((task) => {
          const checked = task.status === "done";
          const selected = Boolean(moveMode && selectedMoveIds?.has(task.id));
          const dragging =
            dragMoveEnabled &&
            (localDragId === task.id || false);
          return (
            <li
              key={task.id}
              tabIndex={FEATURE_TASK_LIST_RANK && !moveMode ? 0 : undefined}
              onClick={() => {
                if (FEATURE_TASK_LIST_RANK && !busy && !moveMode) {
                  setRankFocusTaskId(task.id);
                }
              }}
              className={cn(
                "rounded-xl border px-2.5 py-2 transition-colors",
                FEATURE_TASK_LIST_RANK &&
                  taskListRankFocusClass(rankFocusTaskId === task.id),
                task.status === "doing"
                  ? "border-[var(--totd-accent-border)] bg-[var(--totd-accent-wash)]"
                  : task.status === "done"
                    ? "border-transparent bg-[var(--totd-gray-50)]"
                    : "border-[var(--totd-border)] bg-white",
                selected && "ring-2 ring-[var(--totd-accent)]/35",
                dragging && "opacity-55",
              )}
            >
              <div className="flex items-center gap-1.5">
                {moveMode && onToggleMoveSelect ? (
                  <Checkbox
                    checked={selected}
                    disabled={busy}
                    onCheckedChange={() => onToggleMoveSelect(task.id)}
                    className="size-[16px] shrink-0 rounded-[5px]"
                    aria-label="이동 선택"
                  />
                ) : null}
                {dragMoveEnabled && !moveMode ? (
                  <span
                    draggable
                    onDragStart={(e) => {
                      setLocalDragId(task.id);
                      onDragTask?.(task.id);
                      e.dataTransfer.setData("text/task-id", task.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setLocalDragId(null);
                      onDragTask?.(null);
                    }}
                    className="grid size-7 shrink-0 cursor-grab place-items-center text-[#C4CAD2] active:cursor-grabbing"
                    aria-label="드래그해서 다른 날짜로"
                  >
                    <GripVertical className="size-4" />
                  </span>
                ) : null}
                <Checkbox
                  checked={checked}
                  disabled={busy || moveMode}
                  onCheckedChange={() =>
                    void patchTask(
                      task.id,
                      checked ? "todo" : "done",
                      viewDate,
                    ).then(onRefresh)
                  }
                  className="size-[16px] shrink-0 rounded-[5px] border-[#D1D6DB] bg-white data-checked:border-[var(--totd-accent)] data-checked:bg-[var(--totd-accent)]"
                />
                <div className="min-w-0 flex-1">
                  <ExamTaskLinkMemoRoot
                    task={task}
                    viewDate={viewDate}
                    disabled={busy || moveMode}
                    onRefresh={onRefresh}
                  >
                  {hasStatusExtra(task) ? (
                    <ExamTaskRecordRoot
                      task={task}
                      statusChips={statusChips}
                      chipNameById={chipNameById}
                      disabled={busy || moveMode}
                      onUpdated={onRefresh}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          disabled={busy || moveMode}
                          onClick={() =>
                            void patchTask(
                              task.id,
                              nextStatus(task.status),
                              viewDate,
                            ).then(onRefresh)
                          }
                          className="min-w-0 flex-1 text-left"
                        >
                          <p
                            className={cn(
                              "line-clamp-2 text-[14px] leading-snug font-medium text-[#191F28]",
                              checked && "text-[#8B95A1] line-through",
                            )}
                          >
                            {task.title}
                          </p>
                        </button>
                        <div className="inline-flex shrink-0 items-center rounded-[6px] bg-[var(--totd-gray-100)] p-px">
                          {STATUS_CYCLE.map((status) => {
                            const active = task.status === status;
                            return (
                              <button
                                key={status}
                                type="button"
                                disabled={busy || moveMode}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void patchTask(task.id, status, viewDate).then(
                                    onRefresh,
                                  );
                                }}
                                className={cn(
                                  "inline-flex h-[18px] min-w-[26px] items-center justify-center rounded-[4px] px-1 text-[10px] leading-none font-semibold",
                                  active
                                    ? status === "done"
                                      ? "bg-[#E8F6F0] text-[#1D8560]"
                                      : status === "doing"
                                        ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)]"
                                        : "bg-white text-[#333D4B] shadow-sm"
                                    : "text-[#9AA3AE]",
                                )}
                              >
                                {STATUS_LABEL[status]}
                              </button>
                            );
                          })}
                          <ExamTaskRecordStatusAddon />
                          {FEATURE_EXAM_TASK_LINK_MEMO ? (
                            <ExamTaskLinkMemoToolbarIcons />
                          ) : null}
                          {FEATURE_TASK_LIST_RANK ? (
                            <TaskListRankBadge rank={task.listRank} />
                          ) : null}
                        </div>
                      </div>
                      {FEATURE_EXAM_TASK_LINK_MEMO ? (
                        <ExamTaskLinkMemoPanels />
                      ) : null}
                      <ExamTaskRecordCurrentPill />
                      <ExamTaskRecordHistory />
                    </ExamTaskRecordRoot>
                  ) : (
                    <>
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        disabled={busy || moveMode}
                        onClick={() =>
                          void patchTask(
                            task.id,
                            nextStatus(task.status),
                            viewDate,
                          ).then(onRefresh)
                        }
                        className="min-w-0 flex-1 text-left"
                      >
                        <p
                          className={cn(
                            "line-clamp-2 text-[14px] leading-snug font-medium text-[#191F28]",
                            checked && "text-[#8B95A1] line-through",
                          )}
                        >
                          {task.title}
                        </p>
                      </button>
                      <div className="inline-flex shrink-0 items-center gap-px rounded-[6px] bg-[var(--totd-gray-100)] p-px">
                        {STATUS_CYCLE.map((status) => {
                          const active = task.status === status;
                          return (
                            <button
                              key={status}
                              type="button"
                              disabled={busy || moveMode}
                              onClick={(e) => {
                                e.stopPropagation();
                                void patchTask(task.id, status, viewDate).then(
                                  onRefresh,
                                );
                              }}
                              className={cn(
                                "inline-flex h-[18px] min-w-[26px] items-center justify-center rounded-[4px] px-1 text-[10px] leading-none font-semibold",
                                active
                                  ? status === "done"
                                    ? "bg-[#E8F6F0] text-[#1D8560]"
                                    : status === "doing"
                                      ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)]"
                                      : "bg-white text-[#333D4B] shadow-sm"
                                  : "text-[#9AA3AE]",
                              )}
                            >
                              {STATUS_LABEL[status]}
                            </button>
                          );
                        })}
                        {FEATURE_EXAM_TASK_LINK_MEMO ? (
                          <ExamTaskLinkMemoToolbarIcons />
                        ) : null}
                        {FEATURE_TASK_LIST_RANK ? (
                          <TaskListRankBadge rank={task.listRank} />
                        ) : null}
                      </div>
                    </div>
                    {FEATURE_EXAM_TASK_LINK_MEMO ? (
                      <ExamTaskLinkMemoPanels />
                    ) : null}
                    </>
                  )}
                  </ExamTaskLinkMemoRoot>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}