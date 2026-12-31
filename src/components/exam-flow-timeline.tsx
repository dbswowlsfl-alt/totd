"use client";

import { useMemo, useState } from "react";
import { listExamPrepDates } from "@/lib/exam-prep-dates";
import { formatDaysBeforeLabel } from "@/lib/exam-setup-template-utils";
import { formatKoreanDateShort } from "@/lib/time";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  occurrenceDate: string;
  tasks: Task[];
  viewDate: string;
  onPickDate: (dateKey: string) => void;
  onOpenTodayTab: () => void;
};

function statusSummary(dayTasks: Task[]) {
  const total = dayTasks.length;
  const done = dayTasks.filter((t) => t.status === "done").length;
  const doing = dayTasks.filter((t) => t.status === "doing").length;
  return { total, done, doing, todo: total - done - doing };
}

export function ExamFlowTimeline({
  occurrenceDate,
  tasks,
  viewDate,
  onPickDate,
  onOpenTodayTab,
}: Props) {
  const days = listExamPrepDates(occurrenceDate);
  const titles = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) set.add(t.title);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
  }, [tasks]);
  const [filterTitle, setFilterTitle] = useState<string>("all");

  const filteredTasks = useMemo(
    () =>
      filterTitle === "all"
        ? tasks
        : tasks.filter((t) => t.title === filterTitle),
    [tasks, filterTitle],
  );

  return (
    <div className="px-3 pb-4">
      {titles.length > 1 ? (
        <div className="mb-3 flex gap-1 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterTitle("all")}
            className={cn(
              "shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold",
              filterTitle === "all"
                ? "bg-[#191F28] text-white"
                : "bg-[var(--totd-gray-100)] text-[#6B7684]",
            )}
          >
            전체
          </button>
          {titles.map((title) => (
            <button
              key={title}
              type="button"
              onClick={() => setFilterTitle(title)}
              className={cn(
                "max-w-[140px] shrink-0 truncate rounded-lg px-2.5 py-1 text-[11px] font-bold",
                filterTitle === title
                  ? "bg-[var(--totd-accent)] text-white"
                  : "bg-[var(--totd-gray-100)] text-[#4E5968]",
              )}
              title={title}
            >
              {title}
            </button>
          ))}
        </div>
      ) : null}

      <ul className="space-y-1">
        {days.map((d) => {
          const dayTasks = filteredTasks
            .filter((t) => t.day === d.dateKey)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const { total, done, doing, todo } = statusSummary(dayTasks);
          const active = d.dateKey === viewDate;
          const isExam = d.daysBefore === 0;
          return (
            <li key={d.dateKey}>
              <button
                type="button"
                onClick={() => {
                  onPickDate(d.dateKey);
                  onOpenTodayTab();
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                  active
                    ? "border-[var(--totd-accent-border-strong)] bg-[var(--totd-accent-wash)]"
                    : "border-[var(--totd-border)] bg-white hover:bg-[var(--totd-gray-50)]",
                )}
              >
                <div className="w-[52px] shrink-0">
                  <p className="text-[12px] font-bold text-[#191F28]">
                    {d.dateKey.slice(5).replace("-", "/")}
                  </p>
                  <p
                    className={cn(
                      "text-[10px] font-semibold",
                      isExam ? "text-[var(--totd-warm-ink)]" : "text-[#8B95A1]",
                    )}
                  >
                    {formatDaysBeforeLabel(d.daysBefore)}
                  </p>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-[var(--totd-gray-100)]">
                      {total === 0 ? null : (
                        <>
                          <span
                            className="bg-[#1D8560]"
                            style={{ width: `${(done / total) * 100}%` }}
                          />
                          <span
                            className="bg-[var(--totd-accent)]"
                            style={{ width: `${(doing / total) * 100}%` }}
                          />
                          <span
                            className="bg-[#D1D6DB]"
                            style={{ width: `${(todo / total) * 100}%` }}
                          />
                        </>
                      )}
                    </div>
                    <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#6B7684]">
                      {total === 0 ? "—" : `${done}/${total}`}
                    </span>
                  </div>
                  {dayTasks.length > 0 ? (
                    <p className="line-clamp-2 text-[11px] leading-snug text-[#8B95A1]">
                      {dayTasks
                        .map((t) =>
                          t.status === "done"
                            ? `✓ ${t.title}`
                            : t.status === "doing"
                              ? `◐ ${t.title}`
                              : t.title,
                        )
                        .join(" · ")}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#C4CAD2]">할 일 없음</p>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-center text-[11px] text-[#B0B8C1]">
        행을 누르면「오늘」탭으로 이동해요 ·{" "}
        {formatKoreanDateShort(occurrenceDate)} 시험
      </p>
    </div>
  );
}