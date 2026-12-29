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
      <p className="mb-2 text-[12px] font-semibold text-[#3182F6]">
        {formatExamPrepWindowSlashed(occurrenceDate)}
      </p>
      <p className="mb-2 text-[12px] text-[#8B95A1]">
        시험일 {formatKoreanDateShort(occurrenceDate)}
      </p>
      <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-medium text-[#8B95A1]">
        {WEEKDAYS.map((w, idx) => (
          <span
            key={w}
            className={cn(idx === 5 && "text-[#3182F6]", idx === 6 && "text-[#F04452]")}
          >
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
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
    return <div className="h-9" />;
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
        "relative flex h-9 flex-col items-center justify-center rounded-lg text-[12px] font-semibold tabular-nums transition-colors",
        active
          ? "bg-[#3182F6] text-white"
          : isExam
            ? "bg-[#FFF8ED] text-[#191F28] hover:bg-[#FFF1D6]"
            : "text-[#191F28] hover:bg-[#F7F8FA]",
        isSun && !active && "text-[#F04452]",
        isSat && !active && "text-[#3182F6]",
        dropHot && "ring-2 ring-[#3182F6] ring-offset-1",
      )}
    >
      <span>{Number(day.dateKey.slice(8, 10))}</span>
      <span className="absolute bottom-0.5 flex h-1 items-center gap-0.5" aria-hidden>
        {isToday && !active ? (
          <span className="size-1 rounded-full bg-[#3182F6]" />
        ) : hasTasks && !active ? (
          <span className="size-1 rounded-full bg-[#3182F6]" />
        ) : active ? (
          <span className="text-[8px] font-bold">●</span>
        ) : isExam ? (
          <span className="text-[7px] font-bold text-[#F59E0B]">시험</span>
        ) : null}
      </span>
    </button>
  );
}