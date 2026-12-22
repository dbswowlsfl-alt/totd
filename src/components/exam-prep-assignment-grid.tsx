"use client";

import { useMemo } from "react";
import type { ExamTaskTemplateDto } from "@/lib/client-api";
import {
  examPrepCalendarGrid,
  formatExamPrepWindowSlashed,
  type ExamPrepDay,
} from "@/lib/exam-prep-dates";
import { formatDaysBeforeLabel } from "@/lib/exam-setup-template-utils";
import { formatKoreanDateShort } from "@/lib/time";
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
      <p className="mb-2 text-center text-[11px] font-semibold leading-relaxed text-[#6B7684]">
        배정 가능 {formatExamPrepWindowSlashed(occurrenceDate)} · 시험 주(월~일) 전·후 3주 (
        {cells.filter(Boolean).length}일)
      </p>
      <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[#8B95A1]">
        {DOW.map((d, i) => (
          <span
            key={d}
            className={cn(i === 5 && "text-[#3182F6]", i === 6 && "text-[#F04452]")}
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
      <p className="mt-2 text-[12px] text-[#8B95A1]">
        시험일 {formatKoreanDateShort(occurrenceDate)} · 같은 날 여러 업무 가능
        {selectedTpl.daysBeforeExam != null ? (
          <>
            {" "}
            ·{" "}
            <span className="font-semibold text-[#4E5968]">
              {formatDaysBeforeLabel(selectedTpl.daysBeforeExam)}
            </span>{" "}
            다시 누르면 배정 해제
          </>
        ) : (
          " · 칸을 눌러 이 업무 배정"
        )}
      </p>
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
        className={cn("rounded-lg bg-[#FAFAFA]", cellMinH)}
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
          ? "bg-[#3182F6] text-white ring-2 ring-[#3182F6]/30"
          : isExam
            ? "bg-[#FFF4E5] ring-1 ring-[#F59E0B]/50"
            : "bg-[#F9FAFB] ring-1 ring-[#F2F4F6] hover:bg-[#EDF5FF]",
      )}
    >
      <span
        className={cn(
          "font-bold tabular-nums",
          !selectedOnDay && isSun && "text-[#F04452]",
          !selectedOnDay && isSat && "text-[#3182F6]",
        )}
      >
        {slashedDay(day.dateKey)}
      </span>
      {selectedOnDay ? (
        <span className="text-[9px] font-bold">✓</span>
      ) : onDay.length > 0 ? (
        <span className="text-[9px] font-semibold text-[#3182F6]">
          {onDay.length}건
        </span>
      ) : isExam ? (
        <span className="text-[8px] font-bold text-[#F59E0B]">시험</span>
      ) : null}
    </button>
  );
}