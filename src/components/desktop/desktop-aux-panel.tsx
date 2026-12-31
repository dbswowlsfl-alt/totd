"use client";

import { useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 오늘 타임블록(TodayPlanBlocksPanel)을 포털로 받는 호스트 DOM 을 셸에 전달 */
type HostRef = (el: HTMLDivElement | null) => void;

type Props = {
  /** 타임블록 열 너비(px) — 드래그로 조절 */
  width: number;
  /** 할 일 영역의 왼쪽/오른쪽 중 어느 쪽에 놓였는지 (기본 오른쪽) */
  side?: "left" | "right";
  today: string | null;
  /** 오늘의 실제 근무형태 라벨 (예: 일근·출근 · 시험일). 없으면 "오늘 근무" */
  workHeaderLabel?: string;
  upcoming: Task[];
  onOpenMiniCal: () => void;
  onGoToDate: (date: string) => void;
  /** 지금 화면에 타임블록이 실제로 떠 있는지 (출근 전·휴무에는 안 뜸) */
  planBlocksReady: boolean;
  /** 타임블록을 띄울 수 없을 때 자리에 보여 줄 한 줄 */
  planBlocksEmptyText: string;
  /** 타임블록 호스트 DOM 콜백 — 셸이 TodayPanel 로 넘긴다 */
  onPlanBlocksHostChange: HostRef;
};

function shortDate(dateKey: string): string {
  return dateKey.slice(5).replace("-", ".");
}

function scheduledLabel(task: Task, today: string): string | null {
  if (!task.scheduledDate) return null;
  const datePart =
    task.scheduledDate === today ? "오늘" : shortDate(task.scheduledDate);
  if (task.scheduledTime) {
    const timeText = task.scheduledEndTime
      ? `${task.scheduledTime}~${task.scheduledEndTime}`
      : task.scheduledTime;
    return task.scheduledDate === today && task.scheduledEndTime
      ? timeText
      : `${datePart} ${timeText}`;
  }
  return `${datePart} 일시`;
}

function dueLabel(task: Task, today: string): string | null {
  if (!task.dueDate) return null;
  const datePart =
    task.dueDate === today ? "오늘 마감" : `${shortDate(task.dueDate)} 마감`;
  return task.time ? `${datePart} ${task.time}` : datePart;
}

/**
 * 오른쪽 보조 열 (1024px 이상): 오늘 타임블록(위, TodayPanel 이 포털) +
 * 접어 두는 다가오는 일정. (스티커 메모는 가운데 응원카드 옆으로 이동)
 */
export function DesktopAuxPanel({
  width,
  side = "right",
  today,
  workHeaderLabel,
  upcoming,
  onOpenMiniCal,
  onGoToDate,
  planBlocksReady,
  planBlocksEmptyText,
  onPlanBlocksHostChange,
}: Props) {
  const [upcomingOpen, setUpcomingOpen] = useState(true);
  const baseDay = today ?? "";
  const items = upcoming.filter((task) => task.status !== "done").slice(0, 4);

  return (
    <aside
      aria-label="보조 패널"
      style={{ width }}
      className={cn(
        "flex shrink-0 flex-col gap-3 overflow-y-auto overscroll-contain py-3",
        side === "left" ? "totd-side-in-left pr-0" : "totd-side-in-right pl-0",
      )}
    >
      {/* 오늘 타임블록 — TodayPanel 의 TodayPlanBlocksPanel 이 이 자리로 포털된다 */}
      <section
        aria-label="오늘 근무 타임블록"
        className="flex min-h-[260px] min-w-0 flex-1 flex-col"
      >
        {/* 타임블록이 떠 있을 땐 카드 안의 통합 헤더(실제 근무형태)가 제목을 대신한다 */}
        {!planBlocksReady ? (
          <div className="mx-3 flex shrink-0 items-center justify-between gap-2 pb-2">
            <h2 className="text-[13px] font-semibold break-keep text-[#191F28] dark:text-[#E8ECF2]">
              {workHeaderLabel ?? "오늘 근무"}
            </h2>
          </div>
        ) : null}
        <div
          ref={onPlanBlocksHostChange}
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col",
            planBlocksReady ? "flex" : "hidden",
          )}
        />
        {!planBlocksReady ? (
          <div className="mx-3 flex min-h-0 flex-1 items-center justify-center rounded-xl bg-white px-4 py-6 text-center dark:bg-[var(--card)]">
            <p className="text-[12px] font-medium break-keep text-[#8B95A1]">
              {planBlocksEmptyText}
            </p>
          </div>
        ) : null}
      </section>

      {/* 스티커 메모는 가운데 오늘 패널의 응원카드 옆으로 옮겼다 */}

      {/* 다가오는 일정 — 기본 접힘, 필요할 때 펼쳐서 공간 확보 */}
      <section
        aria-label="다가오는 일정"
        className="mx-3 shrink-0 rounded-[20px] bg-white p-3 dark:bg-[var(--card)]"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setUpcomingOpen((prev) => !prev)}
            aria-expanded={upcomingOpen}
            className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left transition-colors hover:bg-[var(--totd-gray-100)] dark:hover:bg-white/[0.06]"
          >
            <span className="text-[13px] font-semibold break-keep text-[#191F28] dark:text-[#E8ECF2]">
              다가오는 일정
            </span>
            <span className="rounded-md bg-[var(--totd-gray-100)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#8B95A1] dark:bg-white/[0.06]">
              {items.length}
            </span>
            {upcomingOpen ? (
              <ChevronUp className="size-4 shrink-0 text-[#8B95A1]" />
            ) : (
              <ChevronDown className="size-4 shrink-0 text-[#8B95A1]" />
            )}
          </button>
          {baseDay ? (
            <button
              type="button"
              onClick={onOpenMiniCal}
              title="미니달력 열기"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl px-2 text-[12px] font-semibold text-[var(--totd-accent)] transition-colors hover:bg-[var(--totd-soft)]"
            >
              <CalendarDays className="size-4" />
              미니달력
            </button>
          ) : null}
        </div>

        {upcomingOpen ? (
          items.length === 0 ? (
            <p className="mt-1 rounded-xl bg-[var(--totd-gray-50)] px-3 py-4 text-[12px] font-medium break-keep text-[#8B95A1] dark:bg-white/[0.04]">
              예정된 일시·마감이 없어요
            </p>
          ) : (
            <ul className="mt-1 flex flex-col gap-1">
              {items.map((task) => {
                const sched = scheduledLabel(task, baseDay);
                const due = dueLabel(task, baseDay);
                const showSched =
                  Boolean(sched) &&
                  (!task.dueDate ||
                    (task.scheduledDate != null &&
                      task.scheduledDate <= task.dueDate));
                const overdue = Boolean(
                  !showSched &&
                    task.dueDate &&
                    baseDay &&
                    task.dueDate < baseDay,
                );
                const primary = showSched ? sched : (due ?? "마감");
                const targetDate =
                  (showSched ? task.scheduledDate : task.dueDate) ||
                  task.day ||
                  baseDay;
                return (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (targetDate) onGoToDate(targetDate);
                      }}
                      title={task.title}
                      className="flex min-h-[40px] w-full items-center gap-3 rounded-xl bg-[var(--totd-gray-50)] px-3 py-2 text-left transition-colors hover:bg-[var(--totd-gray-100)] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                    >
                      <span
                        className={cn(
                          "shrink-0 text-[11px] font-semibold whitespace-nowrap tabular-nums",
                          overdue
                            ? "text-[var(--totd-blue-press)]"
                            : showSched
                              ? "text-[var(--totd-accent-ink)]"
                              : "text-[var(--totd-accent)]",
                        )}
                      >
                        {primary}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#191F28] dark:text-[#E8ECF2]">
                        {task.title}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}
      </section>
    </aside>
  );
}
