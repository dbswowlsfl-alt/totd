"use client";

import { useMemo } from "react";
import type { ExamTaskTemplateDto } from "@/lib/client-api";
import {
  examPrepCalendarGrid,
  formatExamPrepWindowSlashed,
  type ExamPrepDay,
} from "@/lib/exam-prep-dates";
import { cn } from "@/lib/utils";

const DOW = ["월", "화", "수", "목", "금", "토", "일"] as const;

function slashedDay(dateKey: string): string {
  const m = Number(dateKey.slice(5, 7));
  const d = Number(dateKey.slice(8, 10));
  return `${m}/${d}`;
}

type Props = {
  occurrenceDate: string | null;
  selectedTpl: ExamTaskTemplateDto;
  templatesOnDay: (daysBefore: number) => ExamTaskTemplateDto[];
  onAssignDay: (daysBefore: number) => void;
  compact?: boolean;
};

/** 시험 전·당·후 3주(예: 12/14~1/3) 전체를 월~일 달력으로 표시 */
export function ExamPrepAssignmentGrid({
  occurrenceDate,
  selectedTpl,
  templatesOnDay,
  onAssignDay,
  compact = false,
}: Props) {
  const cells = useMemo(
    () => (occurrenceDate ? examPrepCalendarGrid(occurrenceDate) : []),
    [occurrenceDate],
  );

  if (!occurrenceDate) {
    return (
      <p className="py-6 text-center text-[13px] text-[#F04452]">
        시험 회차(시험일)를 먼저 정해 주세요.
      </p>
    );
  }

  const cellMinH = compact ? "min-h-[48px]" : "min-h-[52px]";

  return (
    <>
      <p className="mb-2 text-center text-[12px] font-bold text-[var(--totd-accent)]">
        {formatExamPrepWindowSlashed(occurrenceDate)}
      </p>
      <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[#8B95A1]">
        {DOW.map((d, i) => (
          <span
            key={d}
            className={cn(i === 5 && "text-[var(--totd-accent)]", i === 6 && "text-[#F04452]")}
          >
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, index) => (
          <PrepDayCell
            key={d?.dateKey ?? `blank-${index}`}
            day={d}
            col={index % 7}
            cellMinH={cellMinH}
            selectedTpl={selectedTpl}
            templatesOnDay={templatesOnDay}
            onAssignDay={onAssignDay}
          />
        ))}
      </div>
    </>
  );
}

function PrepDayCell({
  day,
  col,
  cellMinH,
  selectedTpl,
  templatesOnDay,
  onAssignDay,
}: {
  day: ExamPrepDay | null;
  col: number;
  cellMinH: string;
  selectedTpl: ExamTaskTemplateDto;
  templatesOnDay: (daysBefore: number) => ExamTaskTemplateDto[];
  onAssignDay: (daysBefore: number) => void;
}) {
  if (!day) {
    return (
      <div
        className={cn("rounded-lg bg-[var(--totd-card)]", cellMinH)}
        aria-hidden
      />
    );
  }

  const onDay = templatesOnDay(day.daysBefore);
  const selectedOnDay = selectedTpl.daysBeforeExam === day.daysBefore;
  const isExam = day.daysBefore === 0;
  const isSun = col === 6;
  const isSat = col === 5;

  return (
    <button
      type="button"
      onClick={() => onAssignDay(day.daysBefore)}
      className={cn(
        "flex flex-col items-center justify-center rounded-lg p-0.5 text-[11px]",
        cellMinH,
        selectedOnDay
          ? "bg-[var(--totd-accent)] text-white ring-2 ring-[var(--totd-accent)]/30"
          : isExam
            ? "bg-[var(--totd-warm-soft-2)] ring-1 ring-[#F59E0B]/50"
            : "bg-[var(--totd-gray-50)] ring-1 ring-[var(--totd-border)] hover:bg-[var(--totd-soft)]",
      )}
    >
      <span
        className={cn(
          "font-bold tabular-nums",
          !selectedOnDay && isSun && "text-[#F04452]",
          !selectedOnDay && isSat && "text-[var(--totd-accent)]",
        )}
      >
        {slashedDay(day.dateKey)}
      </span>
      {selectedOnDay ? (
        <span className="text-[9px] font-bold">✓</span>
      ) : onDay.length > 0 ? (
        <span className="text-[9px] font-semibold text-[var(--totd-accent)]">
          {onDay.length}건
        </span>
      ) : isExam ? (
        <span className="text-[8px] font-bold text-[#F59E0B]">시험</span>
      ) : null}
    </button>
  );
}