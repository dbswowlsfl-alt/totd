"use client";

import { useMemo } from "react";
import {
  examPrepCalendarGrid,
  formatExamPrepWindowSlashed,
  type ExamPrepDay,
} from "@/lib/exam-prep-dates";
import { formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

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

/** PC 시험일 탭: 준비 기간 전체를 달력으로 보고 날짜 선택 */
export function ExamPrepDateCalendar({
  occurrenceDate,
  viewDate,
  datesWithTasks,
  onPickDate,
  dropEnabled,
  dropHighlightDate,
  onDragHoverDate,
  onDropOnDate,
}: Props) {
  const today = todayKeyKst();
  const cells = useMemo(
    () => examPrepCalendarGrid(occurrenceDate),
    [occurrenceDate],
  );

  return (
    <div className="min-w-0">
      <p className="mb-2 text-[12px] font-semibold text-[var(--totd-accent)]">
        {formatExamPrepWindowSlashed(occurrenceDate)}
      </p>
      <p className="mb-2 text-[12px] text-[#6B7684]">
        시험일 {formatKoreanDateShort(occurrenceDate)}
      </p>
      <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-medium text-[#6B7684]">
        {WEEKDAYS.map((w, idx) => (
          <span
            key={w}
            className={cn(idx === 5 && "text-[var(--totd-accent)]", idx === 6 && "text-[#F04452]")}
          >
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, index) => (
          <DayCell
            key={day?.dateKey ?? `blank-${index}`}
            day={day}
            col={index % 7}
            today={today}
            active={day?.dateKey === viewDate}
            hasTasks={day != null && datesWithTasks.has(day.dateKey)}
            dropHot={Boolean(dropEnabled && day && dropHighlightDate === day.dateKey)}
            onPick={() => day && onPickDate(day.dateKey)}
            dropEnabled={dropEnabled}
            onDragHoverDate={onDragHoverDate}
            onDropOnDate={onDropOnDate}
          />
        ))}
      </div>
    </div>
  );
}

function DayCell({
  day,
  col,
  today,
  active,
  hasTasks,
  dropHot,
  onPick,
  dropEnabled,
  onDragHoverDate,
  onDropOnDate,
}: {
  day: ExamPrepDay | null;
  col: number;
  today: string;
  active: boolean;
  hasTasks: boolean;
  dropHot: boolean;
  onPick: () => void;
  dropEnabled?: boolean;
  onDragHoverDate?: (dateKey: string) => void;
  onDropOnDate?: (dateKey: string) => void;
}) {
  if (!day) {
    return <div className="h-10" />;
  }

  const isToday = day.dateKey === today;
  const isExam = day.daysBefore === 0;
  const isSat = col === 5;
  const isSun = col === 6;

  return (
    <button
      type="button"
      onClick={onPick}
      onDragOver={
        dropEnabled && onDropOnDate
          ? (e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              onDragHoverDate?.(day.dateKey);
            }
          : undefined
      }
      onDrop={
        dropEnabled && onDropOnDate
          ? (e) => {
              e.preventDefault();
              onDropOnDate(day.dateKey);
            }
          : undefined
      }
      className={cn(
        "relative flex h-10 flex-col items-center justify-center rounded-lg text-[12px] font-semibold tabular-nums transition-colors",
        active
          ? "bg-[var(--totd-accent)] text-white"
          : isExam
            ? "bg-[var(--totd-warm-soft)] text-[#191F28] hover:bg-[var(--totd-warm-soft-2)]"
            : "text-[#191F28] hover:bg-[var(--totd-gray-100)]",
        isSun && !active && "text-[#F04452]",
        isSat && !active && "text-[var(--totd-accent)]",
        dropHot && "outline-2 outline-solid outline-[var(--totd-accent)] outline-offset-1",
      )}
    >
      <span className={cn(isExam && !active && "-translate-y-1")}>
        {Number(day.dateKey.slice(8, 10))}
      </span>
      <span className="absolute bottom-1 flex h-3 items-center gap-1" aria-hidden>
        {active ? null : isToday || hasTasks ? (
          <span className="size-1 rounded-full bg-[var(--totd-accent)]" />
        ) : isExam ? (
          <span className="text-[11px] leading-none font-semibold text-[var(--totd-warm-ink)]">
            시험
          </span>
        ) : null}
      </span>
    </button>
  );
}