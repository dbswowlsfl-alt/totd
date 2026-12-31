"use client";

import { CheckSquare } from "lucide-react";
import { busyLevel, type BusyLevel, type CalendarDay, type CalendarEvent, type CalendarEventKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { StampTool } from "@/components/calendar/calendar-side-panel";

export const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 캘린더 칸·목록 공통 색 토큰 (하드코딩 색 없이 활성 테마 변수만 사용) */
export const KIND_TONE: Record<CalendarEventKind, string> = {
  work_day: "bg-[var(--totd-good-soft)] text-[var(--totd-good-ink)]",
  work_night: "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]",
  work_night_out: "bg-[var(--totd-warm-soft)] text-[var(--totd-warm-ink)]",
  work_exam: "bg-[var(--totd-warm-soft-2)] text-[var(--totd-warm-ink)]",
  holiday: "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
  annual_leave: "bg-[var(--totd-warm-soft)] text-[var(--totd-warm-ink)]",
  substitute_holiday: "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]",
  substitute_half: "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]",
  substitute_quarter: "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]",
  half_day: "bg-[var(--totd-warm-soft-2)] text-[var(--totd-warm-ink)]",
  quarter_day: "bg-[var(--totd-warm-soft-2)] text-[var(--totd-warm-ink)]",
  other: "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
  personal: "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
};

export const KIND_SHORT: Record<CalendarEventKind, string> = {
  work_day: "일근",
  work_night: "야근",
  work_night_out: "야출",
  work_exam: "시험일",
  holiday: "휴무",
  annual_leave: "연차",
  substitute_holiday: "대휴",
  substitute_half: "대반",
  substitute_quarter: "대반반",
  half_day: "반차",
  quarter_day: "반반",
  other: "기타",
  personal: "개인",
};

const KIND_PRIORITY: CalendarEventKind[] = [
  "work_night_out",
  "work_exam",
  "work_night",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "annual_leave",
  "half_day",
  "quarter_day",
  "work_day",
  "other",
  "holiday",
  "personal",
];

const BUSY_DOT: Record<BusyLevel, string | null> = {
  empty: null,
  light: "bg-[var(--totd-accent-light)]",
  normal: "bg-[var(--totd-accent)]",
  busy: "bg-[var(--totd-blue-press)]",
};

export type CellTag = { key: string; kind: CalendarEventKind; label: string };

export function dayCellTags(events: CalendarEvent[]): CellTag[] {
  const visible = events.filter((e) => e.kind !== "personal");
  const kinds = [...new Set(visible.map((e) => e.kind))];
  return KIND_PRIORITY.filter((k) => kinds.includes(k))
    .slice(0, 2)
    .map((kind) => {
      if (kind === "other") {
        const memo = visible.find(
          (e) => e.kind === "other" && e.title.trim(),
        )?.title;
        const label = (memo ?? KIND_SHORT.other).trim();
        return { key: `other:${label}`, kind, label };
      }
      return { key: kind, kind, label: KIND_SHORT[kind] };
    });
}

type Props = {
  /** 0-based month */
  monthIndex: number;
  cells: (string | null)[];
  today: string;
  selected: string | null;
  byDate: Map<string, CalendarDay>;
  allEventsByDate: Map<string, CalendarEvent[]>;
  /** 월·금 추천 대체휴무일 */
  recommendedSet: Set<string>;
  /** 대체휴무 날짜 고르기 모드에서 추천하는 날 */
  suggestedSet: Set<string>;
  pickMode: boolean;
  bulkMode: boolean;
  bulkSelected: string[];
  stampTool: StampTool | null;
  busy: boolean;
  onDayPress: (date: string) => void;
};

/**
 * 월간 달력 격자 (PC 2단 왼쪽 ~65%).
 * - 글자 최소 11px · 4px 간격 스케일 · var(--totd-*) 토큰만 사용
 * - 추천 대체휴무(월·금 골든스팟)는 연한 강조 틴트 + "추천" 배지로 표시
 */
export function MonthCalendarGrid({
  monthIndex,
  cells,
  today,
  selected,
  byDate,
  allEventsByDate,
  recommendedSet,
  suggestedSet,
  pickMode,
  bulkMode,
  bulkSelected,
  stampTool,
  busy,
  onDayPress,
}: Props) {
  return (
    <div className="px-4 pb-2">
      <div className="grid grid-cols-7 pb-1.5 text-center text-[12px] font-semibold">
        {WEEKDAYS.map((day, idx) => (
          <div
            key={day}
            className={cn(
              "py-1",
              idx === 0
                ? "text-[var(--totd-danger-ink)]"
                : idx === 6
                  ? "text-[var(--totd-accent-ink)]"
                  : "text-[var(--totd-muted)]",
            )}
          >
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((date, index) => {
          if (!date)
            return (
              <div
                key={`blank-${index}`}
                className="min-h-[72px] rounded-xl lg:min-h-[96px]"
              />
            );
          const meta = byDate.get(date);
          const level = busyLevel(meta?.taskCount ?? 0);
          const tags = dayCellTags(allEventsByDate.get(date) ?? []);
          const isToday = date === today;
          const isSelected = date === selected;
          const inMonth = Number(date.slice(5, 7)) === monthIndex + 1;
          const isBulkPick = bulkMode && bulkSelected.includes(date);
          const isRecommended =
            !pickMode && recommendedSet.has(date) && inMonth;
          const isSuggested = pickMode && suggestedSet.has(date);
          const blocked = pickMode && (index % 7 === 0 || index % 7 === 6);
          const hasAny =
            tags.length > 0 || level !== "empty" || (meta?.dueOpenCount ?? 0) > 0;
          const busyDot = BUSY_DOT[level];
          const col = index % 7;
          const isSun = col === 0;
          const isSat = col === 6;
          const stamping = Boolean(stampTool);

          return (
            <button
              key={date}
              type="button"
              onClick={() => onDayPress(date)}
              disabled={busy && (pickMode || stamping)}
              aria-label={`${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일${
                isRecommended ? " · 추천 대체휴무" : ""
              }`}
              className={cn(
                "relative flex min-h-[72px] flex-col items-center gap-1 rounded-xl border border-transparent px-1 pt-1.5 pb-1 transition-colors lg:min-h-[96px]",
                "hover:bg-[var(--totd-hover)] active:scale-[0.98]",
                !inMonth && "opacity-40",
                isRecommended &&
                  "border-[var(--totd-good-border)] bg-[var(--totd-good-soft)] hover:bg-[var(--totd-good-soft-2)]",
                isSuggested &&
                  "border-[var(--totd-accent-border-strong)] bg-[var(--totd-accent-wash-2)]",
                isSelected &&
                  !isBulkPick &&
                  "border-[var(--totd-accent)] bg-[var(--totd-accent-wash)]",
                isBulkPick &&
                  "border-[var(--totd-accent-border-strong)] bg-[var(--totd-accent-wash-2)]",
                blocked && "opacity-30",
                stamping && "cursor-crosshair",
              )}
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-[13px] leading-none tabular-nums transition-colors lg:text-[14px]",
                  isBulkPick
                    ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                    : isSuggested
                      ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                      : isToday
                        ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                        : hasAny
                          ? cn(
                              "font-semibold",
                              isSun
                                ? "text-[var(--totd-danger-ink)]"
                                : isSat
                                  ? "text-[var(--totd-accent-ink)]"
                                  : "text-[var(--foreground)]",
                            )
                          : cn(
                              "font-medium",
                              isSun
                                ? "text-[var(--totd-danger-ink)]"
                                : isSat
                                  ? "text-[var(--totd-accent-ink)]"
                                  : "text-[var(--totd-muted)]",
                            ),
                )}
              >
                {Number(date.slice(8))}
              </span>

              {tags.length > 0 ? (
                <span className="flex w-full flex-col items-center gap-0.5">
                  {tags.map((tag) => (
                    <span
                      key={tag.key}
                      className={cn(
                        "w-full truncate rounded-md px-1 py-0.5 text-center text-[11px] font-semibold leading-tight tracking-tight",
                        KIND_TONE[tag.kind],
                      )}
                    >
                      {tag.label}
                    </span>
                  ))}
                </span>
              ) : null}

              <span className="mt-auto flex min-h-4 items-center justify-center gap-1">
                {isRecommended ? (
                  <span className="rounded-full bg-[var(--totd-good-soft-2)] px-1.5 text-[11px] font-semibold leading-4 text-[var(--totd-good-ink)]">
                    추천
                  </span>
                ) : null}
                {isBulkPick ? (
                  <CheckSquare className="size-3.5 text-[var(--totd-accent)]" />
                ) : null}
                {(meta?.dueOpenCount ?? 0) > 0 ? (
                  <span
                    className="size-1.5 rounded-full bg-[var(--totd-accent)]"
                    title={`마감 할 일 ${meta?.dueOpenCount}개`}
                  />
                ) : null}
                {tags.length === 0 &&
                busyDot &&
                (meta?.dueOpenCount ?? 0) === 0 ? (
                  <span className={cn("size-1.5 rounded-full", busyDot)} />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
      {recommendedSet.size > 0 && !pickMode ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] font-medium text-[var(--totd-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[var(--totd-good-border)]" />
            추천 = 월·금 대체휴무 골든스팟
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm border border-[var(--totd-accent-border-strong)]" />
            선택한 날
          </span>
        </p>
      ) : null}
    </div>
  );
}
