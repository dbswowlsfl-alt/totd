"use client";

import { listExamPrepDates } from "@/lib/exam-prep-dates";
import { cn } from "@/lib/utils";

type Props = {
  occurrenceDate: string;
  viewDate: string;
  datesWithTasks: Set<string>;
  onPickDate: (dateKey: string) => void;
  dropEnabled?: boolean;
  dropHighlightDate?: string | null;
  onDragHoverDate?: (dateKey: string) => void;
  onDropOnDate?: (dateKey: string) => void;
};

export function ExamPrepStrip({
  occurrenceDate,
  viewDate,
  datesWithTasks,
  onPickDate,
  dropEnabled,
  dropHighlightDate,
  onDragHoverDate,
  onDropOnDate,
}: Props) {
  const days = listExamPrepDates(occurrenceDate);

  return (
    <div className="flex items-end justify-between gap-0.5 px-1">
      {days.map((d) => {
        const active = d.dateKey === viewDate;
        const hasTasks = datesWithTasks.has(d.dateKey);
        const isExam = d.daysBefore === 0;
        const isAfterExam = d.daysBefore < 0;
        const dropHot = dropEnabled && dropHighlightDate === d.dateKey;
        return (
          <button
            key={d.dateKey}
            type="button"
            onClick={() => onPickDate(d.dateKey)}
            onDragOver={
              dropEnabled && onDropOnDate
                ? (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    onDragHoverDate?.(d.dateKey);
                  }
                : undefined
            }
            onDrop={
              dropEnabled && onDropOnDate
                ? (e) => {
                    e.preventDefault();
                    onDropOnDate(d.dateKey);
                  }
                : undefined
            }
            title={d.dateKey}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md py-1 transition-colors",
              active && "bg-[var(--totd-soft)]",
              dropHot && "ring-2 ring-[var(--totd-accent)] ring-offset-1",
            )}
          >
            <span
              className={cn(
                "block h-2 w-full max-w-[14px] rounded-full",
                isExam
                  ? "bg-[#F59E0B]"
                  : isAfterExam
                    ? hasTasks
                      ? "bg-[#A855F7]"
                      : "bg-[var(--totd-accent-soft)]"
                    : hasTasks
                      ? "bg-[var(--totd-accent)]"
                      : "bg-[var(--totd-border)]",
                active && "ring-2 ring-[var(--totd-accent)]/40 ring-offset-1",
              )}
            />
            <span className="text-[9px] font-semibold tabular-nums text-[#B0B8C1]">
              {d.dateKey.slice(8, 10)}
            </span>
          </button>
        );
      })}
    </div>
  );
}