"use client";

import { useMemo } from "react";
import { X } from "lucide-react";
import type { ExamTaskTemplateDto } from "@/lib/client-api";
import {
  examPrepCalendarGrid,
  formatExamPrepWindowSlashed,
  type ExamPrepDay,
} from "@/lib/exam-prep-dates";
import { formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

function slashedDay(dateKey: string): string {
  const m = Number(dateKey.slice(5, 7));
  const d = Number(dateKey.slice(8, 10));
  return `${m}/${d}`;
}

type Props = {
  occurrenceDate: string;
  taskTitle: string;
  selectedDaysBefore: number | null;
  templatesOnDay: (daysBefore: number) => ExamTaskTemplateDto[];
  onPickDay: (daysBefore: number) => void;
  onClose: () => void;
};

/** 시험 준비 3주 · 모달 전체가 스크롤 없이 보이도록 3행 고정 */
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal
      aria-label="시험 준비 날짜 선택"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] rounded-t-[22px] bg-white shadow-[0_16px_48px_rgba(25,31,40,0.2)] ring-1 ring-black/[0.06] sm:rounded-[22px]"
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
              시험일 {formatKoreanDateShort(occurrenceDate)} · 전 주 월~다음 주 일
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

        <div className="px-3 pb-4 pt-2 sm:px-4">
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

          <div className="grid grid-cols-7 gap-0.5">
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

          <p className="mt-2 px-1 text-center text-[11px] leading-relaxed text-[#8B95A1]">
            날짜를 눌러 배정 · 같은 날 다시 누르면 해제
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
    return <div className="h-[42px]" aria-hidden />;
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
        "flex h-[42px] flex-col items-center justify-center rounded-lg transition-colors active:scale-95",
        selected
          ? "bg-[#3182F6]"
          : isExam
            ? "bg-[#FFF8ED] hover:bg-[#FFF1D6]"
            : "hover:bg-[#F7F8FA]",
      )}
    >
      <span
        className={cn(
          "text-[10px] leading-none font-bold tabular-nums",
          selected
            ? "text-white"
            : isToday
              ? "text-[#1B64DA]"
              : isSun
                ? "text-[#F04452]"
                : isSat
                  ? "text-[#3182F6]"
                  : "text-[#191F28]",
        )}
      >
        {slashedDay(day.dateKey)}
      </span>
      <span className="mt-0.5 flex h-[11px] items-center justify-center leading-none">
        {selected ? (
          <span className="text-[9px] font-bold text-white">✓</span>
        ) : hasOthers ? (
          <span className="text-[8px] font-semibold text-[#3182F6]">
            {assignedCount}건
          </span>
        ) : isExam ? (
          <span className="text-[7px] font-bold text-[#F59E0B]">시험</span>
        ) : null}
      </span>
    </button>
  );
}