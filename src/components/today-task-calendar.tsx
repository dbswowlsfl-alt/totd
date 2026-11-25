"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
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
  selectedDate: string;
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

export function TodayTaskCalendar({ selectedDate, setError }: Props) {
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState(selectedDate);
  const [peekDate, setPeekDate] = useState(selectedDate);
  const [cursor, setCursor] = useState(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    return { year: y!, month: m! - 1 };
  });
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [dueTasks, setDueTasks] = useState<Task[]>([]);
  const [dayEvents, setDayEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setToday(todayKeyKst());
  }, []);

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
              : "업무 캘린더를 불러오지 못했어요.",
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
    Promise.all([
      fetchUpcomingDueTasks(),
      fetchEvents(peekDate, peekDate),
    ])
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

  return (
    <div className="mx-5 mb-2 overflow-hidden rounded-2xl bg-[#F7F8FA]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
        aria-expanded={open}
      >
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-[#191F28]">업무 캘린더</p>
          <p className="mt-0.5 text-[11px] text-[#8B95A1]">
            {open
              ? "날짜를 누르면 마감 할 일·일정을 보여줘요"
              : "접혀 있어요 · 열어 마감·일정 확인"}
          </p>
        </div>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-[#8B95A1] transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div className="border-t border-[#EEF0F3] px-3 pb-3 pt-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-[#8B95A1] hover:bg-white"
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
              className="text-[#8B95A1] hover:bg-white"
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
                  onClick={() => setPeekDate(date)}
                  className={cn(
                    "relative flex aspect-square flex-col items-center justify-center rounded-xl text-[12px] font-semibold transition-transform active:scale-95",
                    isPeek
                      ? "bg-[#3182F6] text-white"
                      : hasMark
                        ? "bg-[#E8F3FF] text-[#1B64DA]"
                        : "bg-white text-[#4E5968]",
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

          <div className="mt-2.5 max-h-[180px] space-y-2 overflow-y-auto overscroll-contain rounded-xl bg-white px-3 py-2.5">
            <p className="text-[11px] font-semibold text-[#8B95A1]">
              {peekDate.slice(5).replace("-", ".")} 기준
              {loading ? " · 불러오는 중" : null}
            </p>

            <div>
              <p className="text-[10px] font-bold tracking-wide text-[#8B95A1]">
                이날까지 할 일
              </p>
              {dueTasks.length === 0 ? (
                <p className="mt-1 text-[12px] text-[#B0B8C1]">
                  마감 업무 없어요
                </p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {dueTasks.map((task) => {
                    const overdue = Boolean(
                      task.dueDate && task.dueDate < peekDate,
                    );
                    return (
                      <li
                        key={task.id}
                        className="flex items-baseline gap-2 text-[12px]"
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
                <p className="mt-1 text-[12px] text-[#B0B8C1]">일정 없어요</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {dayEvents.map((event) => (
                    <li
                      key={event.id}
                      className="truncate text-[12px] font-medium text-[#191F28]"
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
      ) : null}
    </div>
  );
}
