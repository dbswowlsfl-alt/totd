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

type Props = {
  occurrenceDate: string;
  taskTitle: string;
  selectedDaysBefore: number | null;
  templatesOnDay: (daysBefore: number) => ExamTaskTemplateDto[];
  onPickDay: (daysBefore: number) => void;
  onClose: () => void;
};

/** 오늘 탭 미니달력 스타일 · 시험 전후 3주(월~일) · 화면 중앙 */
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
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal
      aria-label="시험 준비 날짜 선택"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[340px] overflow-hidden rounded-[22px] bg-white shadow-[0_16px_48px_rgba(25,31,40,0.2)] ring-1 ring-black/[0.06]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[var(--totd-border)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-[#191F28]">날짜 배정</p>
            <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold text-[#4E5968]">
              {taskTitle}
            </p>
            <p className="mt-1 text-[12px] font-bold text-[var(--totd-accent)]">
              {formatExamPrepWindowSlashed(occurrenceDate)}
            </p>
            <p className="text-[11px] font-medium text-[#8B95A1]">
              시험일 {formatKoreanDateShort(occurrenceDate)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#8B95A1] hover:bg-[var(--totd-gray-100)]"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="px-3 py-3 sm:px-4">
          <div className="grid grid-cols-7 pb-1 text-center text-[10px] font-semibold text-[#8B95A1]">
            {WEEKDAYS.map((w, idx) => (
              <span
                key={w}
                className={cn(
                  idx === 5 && "text-[var(--totd-accent)]",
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
                onPick={() => {
                  if (!day) return;
                  onPickDay(day.daysBefore);
                  onClose();
                }}
              />
            ))}
          </div>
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
    return <div className="h-[44px] sm:h-[46px]" />;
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
        "relative flex h-[44px] flex-col items-center justify-center rounded-xl transition-colors active:scale-95 sm:h-[46px]",
        selected
          ? "bg-[var(--totd-accent)]"
          : isExam
            ? "bg-[var(--totd-warm-soft)] hover:bg-[var(--totd-warm-soft-2)]"
            : "hover:bg-[var(--totd-gray-50)]",
      )}
    >
      <span
        className={cn(
          "grid size-[24px] place-items-center rounded-full text-[12px] leading-none font-bold tabular-nums sm:size-[26px] sm:text-[12.5px]",
          selected
            ? "bg-white text-[var(--totd-accent)]"
            : isToday
              ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
              : isSun
                ? "text-[#F04452]"
                : isSat
                  ? "text-[var(--totd-accent)]"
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
          <span className="size-[3.5px] rounded-full bg-[var(--totd-accent)]" />
        ) : isExam ? (
          <span className="text-[8px] font-bold text-[#F59E0B]">시험</span>
        ) : null}
      </span>
    </button>
  );
}