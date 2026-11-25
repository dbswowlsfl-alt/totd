"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  fetchCalendar,
  fetchEvents,
  fetchUpcomingDueTasks,
} from "@/lib/client-api";
import { formatHm, todayKeyKst } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  type CalendarDay,
  type CalendarEvent,
  type Task,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

type Props = {
  open: boolean;
  onClose: () => void;
  peekDate: string;
  onPeekDateChange: (date: string) => void;
  setError: (message: string | null) => void;
};

function monthLabel(year: number, monthIndex: number): string {
  return `${year}년 ${monthIndex + 1}월`;
}

function shiftCursor(
  cursor: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  const date = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
}

function eventLabel(event: CalendarEvent): string {
  if (event.kind === "other") {
    const memo = event.title.trim();
    return memo && memo !== EVENT_KIND_LABEL.other ? memo : "기타";
  }
  if (event.title && event.title !== EVENT_KIND_LABEL[event.kind]) {
    return `${EVENT_KIND_LABEL[event.kind]} · ${event.title}`;
  }
  return EVENT_KIND_LABEL[event.kind];
}

/** 오늘 탭용 마감·일정 확인 시트 (날짜로 Today를 바꾸지 않음) */
export function TodayDueSheet({
  open,
  onClose,
  peekDate,
  onPeekDateChange,
  setError,
}: Props) {
  const [today] = useState(() => todayKeyKst());
  const [cursor, setCursor] = useState(() => {
    const [y, m] = peekDate.split("-").map(Number);
    return { year: y!, month: m! - 1 };
  });
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [dueTasks, setDueTasks] = useState<Task[]>([]);
  const [dayEvents, setDayEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const [y, m] = peekDate.split("-").map(Number);
    if (y && m) setCursor({ year: y, month: m - 1 });
  }, [open, peekDate]);

  const from = useMemo(() => {
    const m = String(cursor.month + 1).padStart(2, "0");
    return `${cursor.year}-${m}-01`;
  }, [cursor]);

  const to = useMemo(() => {
    const last = new Date(
      Date.UTC(cursor.year, cursor.month + 1, 0),
    ).getUTCDate();
    const m = String(cursor.month + 1).padStart(2, "0");
    return `${cursor.year}-${m}-${String(last).padStart(2, "0")}`;
  }, [cursor]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetchCalendar(from, to)
      .then((rows) => {
        if (!cancelled) setDays(rows);
      })
      .catch((error) => {
        if (!cancelled) {
          setError(
            error instanceof Error
              ? error.message
              : "마감 캘린더를 불러오지 못했어요.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, from, to, setError]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([fetchUpcomingDueTasks(), fetchEvents(peekDate, peekDate)])
      .then(([tasks, events]) => {
        if (cancelled) return;
        setDueTasks(
          tasks
            .filter(
              (task) =>
                task.dueDate &&
                task.dueDate <= peekDate &&
                task.status !== "done",
            )
            .sort((a, b) => {
              const due = (a.dueDate ?? "").localeCompare(b.dueDate ?? "");
              if (due !== 0) return due;
              return (a.time || "99:99").localeCompare(b.time || "99:99");
            }),
        );
        setDayEvents(events);
      })
      .catch(() => {
        if (!cancelled) {
          setDueTasks([]);
          setDayEvents([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, peekDate]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDay>();
    for (const day of days) map.set(day.date, day);
    return map;
  }, [days]);

  const cells = useMemo(() => {
    const firstWeekday = new Date(
      Date.UTC(cursor.year, cursor.month, 1),
    ).getUTCDay();
    const blanks = Array.from(
      { length: firstWeekday },
      () => null as string | null,
    );
    const last = new Date(
      Date.UTC(cursor.year, cursor.month + 1, 0),
    ).getUTCDate();
    const dates = Array.from({ length: last }, (_, i) => {
      const d = String(i + 1).padStart(2, "0");
      const m = String(cursor.month + 1).padStart(2, "0");
      return `${cursor.year}-${m}-${d}`;
    });
    return [...blanks, ...dates];
  }, [cursor]);

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-end bg-[#191F28]/35">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="닫기"
        onClick={onClose}
      />
      <div
        className="relative z-[1] flex max-h-[min(88%,640px)] min-h-0 w-full flex-col overflow-hidden rounded-t-[24px] bg-white shadow-[0_-8px_28px_rgba(25,31,40,0.18)]"
        role="dialog"
        aria-modal="true"
        aria-label="마감 · 일정 보기"
      >
        <div className="flex shrink-0 items-center justify-between px-4 pt-3 pb-2">
          <div>
            <p className="text-[15px] font-bold text-[#191F28]">마감 · 일정</p>
            <p className="mt-0.5 text-[11px] text-[#8B95A1]">
              날짜만 확인해요 · 오늘 화면은 그대로
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-[#8B95A1] hover:bg-[#F2F4F6]"
            onClick={onClose}
            aria-label="시트 닫기"
          >
            <X />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-[#8B95A1] hover:bg-[#F2F4F6]"
              onClick={() => setCursor((c) => shiftCursor(c, -1))}
              aria-label="이전 달"
            >
              <ChevronLeft />
            </Button>
            <p className="text-[13px] font-bold text-[#191F28]">
              {monthLabel(cursor.year, cursor.month)}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-[#8B95A1] hover:bg-[#F2F4F6]"
              onClick={() => setCursor((c) => shiftCursor(c, 1))}
              aria-label="다음 달"
            >
              <ChevronRight />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-[#8B95A1]">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-0.5">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((date, index) => {
              if (!date) {
                return <div key={`blank-${index}`} className="aspect-square" />;
              }
              const meta = byDate.get(date);
              const dueOpen = meta?.dueOpenCount ?? 0;
              const openCount = Math.max(
                0,
                (meta?.taskCount ?? 0) - (meta?.doneCount ?? 0),
              );
              const hasMark = dueOpen > 0 || openCount > 0;
              const isPeek = date === peekDate;
              const isToday = date === today;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onPeekDateChange(date)}
                  className={cn(
                    "relative flex aspect-square flex-col items-center justify-center rounded-xl text-[12px] font-semibold transition-transform active:scale-95",
                    isPeek
                      ? "bg-[#3182F6] text-white"
                      : hasMark
                        ? "bg-[#E8F3FF] text-[#1B64DA]"
                        : "bg-[#F7F8FA] text-[#4E5968]",
                    isToday && !isPeek && "ring-1 ring-[#3182F6]",
                  )}
                >
                  <span className="leading-none">{Number(date.slice(8))}</span>
                  {hasMark ? (
                    <span
                      className={cn(
                        "mt-0.5 size-1 rounded-full",
                        isPeek ? "bg-white" : "bg-[#3182F6]",
                      )}
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-3 space-y-3 rounded-2xl bg-[#F7F8FA] px-3.5 py-3">
            <p className="text-[11px] font-semibold text-[#8B95A1]">
              {peekDate.slice(5).replace("-", ".")} 기준
              {loading ? " · 불러오는 중" : null}
            </p>

            <div>
              <p className="text-[10px] font-bold tracking-wide text-[#8B95A1]">
                이날까지 할 일
              </p>
              {dueTasks.length === 0 ? (
                <p className="mt-1 text-[13px] text-[#B0B8C1]">
                  마감 업무 없어요
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {dueTasks.map((task) => {
                    const overdue = Boolean(
                      task.dueDate && task.dueDate < peekDate,
                    );
                    return (
                      <li
                        key={task.id}
                        className="flex items-baseline gap-2 text-[13px]"
                      >
                        <span
                          className={cn(
                            "shrink-0 font-bold tabular-nums",
                            overdue ? "text-[#F04452]" : "text-[#3182F6]",
                          )}
                        >
                          {task.dueDate === peekDate
                            ? task.time
                              ? `오늘 ${task.time}`
                              : "오늘"
                            : `${(task.dueDate ?? "").slice(5).replace("-", ".")}${
                                task.time ? ` ${task.time}` : ""
                              }`}
                        </span>
                        <span className="min-w-0 truncate font-medium text-[#191F28]">
                          {task.title}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div>
              <p className="text-[10px] font-bold tracking-wide text-[#8B95A1]">
                이날 일정
              </p>
              {dayEvents.length === 0 ? (
                <p className="mt-1 text-[13px] text-[#B0B8C1]">일정 없어요</p>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {dayEvents.map((event) => (
                    <li
                      key={event.id}
                      className="truncate text-[13px] font-medium text-[#191F28]"
                    >
                      {event.startTime ? (
                        <span className="mr-1.5 tabular-nums text-[#8B95A1]">
                          {formatHm(event.startTime)}
                        </span>
                      ) : null}
                      {eventLabel(event)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
