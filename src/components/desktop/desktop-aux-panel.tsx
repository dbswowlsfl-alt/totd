"use client";

import { CalendarDays } from "lucide-react";
import { StickyNotePad } from "@/components/sticky-note-pad";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type PromotePayload = {
  title: string;
  startTime: string;
  endTime: string;
};

type Props = {
  today: string | null;
  stickyOpen: boolean;
  stickyText: string;
  onStickyClose: () => void;
  onStickyTextChange: (next: string) => void;
  onPromoteToTask: (payload: PromotePayload) => Promise<boolean>;
  upcoming: Task[];
  onOpenMiniCal: () => void;
  onGoToDate: (date: string) => void;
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

/** 오른쪽 보조 패널: 스티커 메모 + 다가오는 일정/미니달력 바로가기 (1024px 이상에서만 표시) */
export function DesktopAuxPanel({
  today,
  stickyOpen,
  stickyText,
  onStickyClose,
  onStickyTextChange,
  onPromoteToTask,
  upcoming,
  onOpenMiniCal,
  onGoToDate,
}: Props) {
  const baseDay = today ?? "";
  const items = upcoming.filter((task) => task.status !== "done").slice(0, 8);

  return (
    <aside
      aria-label="보조 패널"
      className="hidden w-[320px] shrink-0 flex-col gap-3 overflow-y-auto p-3 pl-0 lg:flex"
    >
      {stickyOpen ? (
        <div className="shrink-0">
          <StickyNotePad
            open={stickyOpen}
            variant="beside"
            onClose={onStickyClose}
            value={stickyText}
            onValueChange={onStickyTextChange}
            onPromoteToTask={onPromoteToTask}
          />
        </div>
      ) : null}

      <section
        aria-label="다가오는 일정"
        className="shrink-0 rounded-[20px] bg-white p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold break-keep text-[#191F28]">
            다가오는 일정
          </h2>
          {baseDay ? (
            <button
              type="button"
              onClick={onOpenMiniCal}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl px-2 text-[12px] font-semibold text-[#3182F6] transition-colors hover:bg-[#EBF4FF]"
            >
              <CalendarDays className="size-4" />
              미니달력
            </button>
          ) : null}
        </div>

        {items.length === 0 ? (
          <p className="mt-1 rounded-xl bg-[#F7F8FA] px-3 py-4 text-[12px] font-medium break-keep text-[#8B95A1]">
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
                !showSched && task.dueDate && baseDay && task.dueDate < baseDay,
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
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-xl bg-[#F7F8FA] px-3 py-2 text-left transition-colors hover:bg-[#F2F4F6]"
                  >
                    <span
                      className={cn(
                        "shrink-0 text-[11px] font-semibold whitespace-nowrap tabular-nums",
                        overdue
                          ? "text-[#1B64DA]"
                          : showSched
                            ? "text-[#6E44FF]"
                            : "text-[#3182F6]",
                      )}
                    >
                      {primary}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#191F28]">
                      {task.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}
