"use client";

import { useEffect } from "react";
import { cn } from "@/lib/utils";

export function TaskListRankBadge({
  rank,
  className,
}: {
  rank: number | null | undefined;
  className?: string;
}) {
  if (rank == null || rank < 1) return null;
  return (
    <span
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-[#191F28] px-1 text-[10px] leading-none font-extrabold text-white tabular-nums",
        className,
      )}
      title="우선순위"
    >
      {rank}
    </span>
  );
}

/** 포커스된 할 일에서 숫자 키(1–9)로 순위, 0·Backspace로 해제 */
export function useTaskListRankKeyboard(options: {
  enabled: boolean;
  focusedTaskId: string | null;
  onSetRank: (taskId: string, rank: number | null) => void | Promise<void>;
}) {
  const { enabled, focusedTaskId, onSetRank } = options;

  useEffect(() => {
    if (!enabled || !focusedTaskId) return;

    function onKeyDown(event: KeyboardEvent) {
      const taskId = focusedTaskId;
      if (!taskId) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        void onSetRank(taskId, Number(event.key));
        return;
      }
      if (event.key === "0" || event.key === "Backspace") {
        event.preventDefault();
        void onSetRank(taskId, null);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, focusedTaskId, onSetRank]);
}

export function taskListRankFocusClass(active: boolean): string {
  return cn(
    active && "ring-2 ring-[var(--totd-accent)]/30 ring-offset-1",
  );
}