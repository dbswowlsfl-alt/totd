"use client";

import { useMemo } from "react";
import { X } from "lucide-react";
import type { ExamTaskTemplateDto } from "@/lib/client-api";
import {
  examPrepCalendarGrid,
  formatExamPrepWindowSlashed,
  listExamPrepDates,
  type ExamPrepDay,
} from "@/lib/exam-prep-dates";
import { formatDaysBeforeLabel } from "@/lib/exam-setup-template-utils";
import { formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

type Props = {
  occurrenceDate: string;
  taskTitle: string;
  selectedDaysBefore: number | null;
  templatesOnDay: (daysBefore: number) => ExamTaskTemplateDto[];
  onPickDay: (daysBefore: number) => void;
  onClose: () => void;
};

/** 오늘 탭 미니달력과 비슷한 셀 스타일 · 시험 주 전후 3주 */
export function ExamPrepMiniCalendar({
  occurrenceDate,
  taskTitle,
  selectedDaysBefore,
  templatesOnDay,
  onPickDay,
  onClose,
}: Props) {
  const today = todayKeyKst();
  const cells = useMemo(
    () => examPrepCalendarGrid(occurrenceDate),
    [occurrenceDate],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal
      aria-label="시험 준비 날짜 선택"
      onClick={onClose}
    >
      <div
        className="max-h-[min(85vh,560px)] w-full max-w-[340px] overflow-hidden rounded-[22px] bg-white shadow-[0_16px_48px_rgba(25,31,40,0.2)] ring-1 ring-black/[0.06]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#F2F4F6] px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-[#191F28]">날짜 배정</p>
            <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold text-[#4E5968]">
              {taskTitle}
            </p>
            <p className="mt-1 text-[12px] font-bold text-[#3182F6]">
              {formatExamPrepWindowSlashed(occurrenceDate)}
            </p>
            <p className="text-[11px] font-medium text-[#8B95A1]">
              시험일 {formatKoreanDateShort(occurrenceDate)} · 전 주 월~다음 주 일(3주)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#8B95A1] hover:bg-[#F2F4F6]"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-3 py-3 sm:px-4">
          <div className="grid grid-cols-7 pb-1 text-center text-[10px] font-semibold text-[#8B95A1]">
            {WEEKDAYS.map((w, idx) => (
              <span
                key={w}
                className={cn(
                  idx === 5 && "text-[#3182F6]",
                  idx === 6 && "text-[#F04452]",
                )}
              >
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-0.5">
            {cells.map((day, index) => (
              <PrepCell
                key={day?.dateKey ?? `blank-${index}`}
                day={day}
                col={index % 7}
                today={today}
                selected={
                  day != null && selectedDaysBefore === day.daysBefore
                }
                assignedCount={
                  day != null ? templatesOnDay(day.daysBefore).length : 0
                }
                onPick={() => day && onPickDay(day.daysBefore)}
              />
            ))}
          </div>

          <p className="mt-3 px-1 text-center text-[11px] leading-relaxed text-[#8B95A1]">
            날짜를 눌러 이 업무를 배정하세요. 같은 날짜를 다시 누르면 해제됩니다.
          </p>
        </div>
      </div>
    </div>
  );
}

function PrepCell({
  day,
  col,
  today,
  selected,
  assignedCount,
  onPick,
}: {
  day: ExamPrepDay | null;
  col: number;
  today: string;
  selected: boolean;
  assignedCount: number;
  onPick: () => void;
}) {
  if (!day) {
    return <div className="h-[46px] sm:h-[52px]" />;
  }

  const isToday = day.dateKey === today;
  const isExam = day.daysBefore === 0;
  const isSat = col === 5;
  const isSun = col === 6;
  const hasOthers = assignedCount > 0 && !selected;

  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        "relative flex h-[46px] flex-col items-center justify-center rounded-xl transition-colors active:scale-95 sm:h-[52px]",
        selected
          ? "bg-[#3182F6]"
          : isExam
            ? "bg-[#FFF8ED] hover:bg-[#FFF1D6]"
            : "hover:bg-[#F7F8FA]",
      )}
    >
      <span
        className={cn(
          "grid size-[26px] place-items-center rounded-full text-[12.5px] leading-none font-bold tabular-nums sm:size-[28px] sm:text-[13px]",
          selected
            ? "bg-white text-[#3182F6]"
            : isToday
              ? "bg-[#E8F3FF] text-[#1B64DA]"
              : isSun
                ? "text-[#F04452]"
                : isSat
                  ? "text-[#3182F6]"
                  : "text-[#191F28]",
        )}
      >
        {Number(day.dateKey.slice(8, 10))}
      </span>
      <span
        className="mt-0.5 flex h-[4px] items-center justify-center gap-0.5"
        aria-hidden
      >
        {selected ? (
          <span className="text-[9px] font-bold text-white">✓</span>
        ) : hasOthers ? (
          <span className="size-[3.5px] rounded-full bg-[#3182F6]" />
        ) : isExam ? (
          <span className="text-[8px] font-bold text-[#F59E0B]">시험</span>
        ) : null}
      </span>
    </button>
  );
}