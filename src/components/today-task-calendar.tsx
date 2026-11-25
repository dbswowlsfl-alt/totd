"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchCalendar, fetchDay } from "@/lib/client-api";
import { todayKeyKst } from "@/lib/time";
import type { CalendarDay, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

type Props = {
  selectedDate: string;
  onSelectDate: (date: string) => void;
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

export function TodayTaskCalendar({
  selectedDate,
  onSelectDate,
  setError,
}: Props) {
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState(selectedDate);
  const [cursor, setCursor] = useState(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    return { year: y!, month: m! - 1 };
  });
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [previewTasks, setPreviewTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setToday(todayKeyKst());
  }, []);

  useEffect(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    if (!y || !m) return;
    setCursor({ year: y, month: m - 1 });
  }, [selectedDate]);

  const from = useMemo(() => {
    const m = String(cursor.month + 1).padStart(2, "0");
    return `${cursor.year}-${m}-01`;
  }, [cursor]);

  const to = useMemo(() => {
    const last = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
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
    fetchDay(selectedDate)
      .then((log) => {
        if (cancelled) return;
        setPreviewTasks(
          log.tasks.filter(
            (task) =>
              task.status !== "done" &&
              (task.category ?? "work") === "work",
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setPreviewTasks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedDate]);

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
    const last = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
    const dates = Array.from({ length: last }, (_, i) => {
      const d = String(i + 1).padStart(2, "0");
      const m = String(cursor.month + 1).padStart(2, "0");
      return `${cursor.year}-${m}-${d}`;
    });
    return [...blanks, ...dates];
  }, [cursor]);

  const openDueOnSelected = byDate.get(selectedDate)?.dueOpenCount ?? 0;
  const openTasksOnSelected =
    byDate.get(selectedDate)?.taskCount != null
      ? Math.max(
          0,
          (byDate.get(selectedDate)?.taskCount ?? 0) -
            (byDate.get(selectedDate)?.doneCount ?? 0),
        )
      : previewTasks.length;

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
              ? "날짜를 골라 그날 업무를 확인해요"
              : "접혀 있어요 · 열어 마감·할 일 확인"}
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
              const isSelected = date === selectedDate;
              const isToday = date === today;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onSelectDate(date)}
                  className={cn(
                    "relative flex aspect-square flex-col items-center justify-center rounded-xl text-[12px] font-semibold transition-transform active:scale-95",
                    isSelected
                      ? "bg-[#3182F6] text-white"
                      : hasMark
                        ? "bg-[#E8F3FF] text-[#1B64DA]"
                        : "bg-white text-[#4E5968]",
                    isToday && !isSelected && "ring-1 ring-[#3182F6]",
                  )}
                >
                  <span className="leading-none">{Number(date.slice(8))}</span>
                  {hasMark ? (
                    <span
                      className={cn(
                        "mt-0.5 size-1 rounded-full",
                        isSelected ? "bg-white" : "bg-[#3182F6]",
                      )}
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 rounded-xl bg-white px-3 py-2.5">
            <p className="text-[11px] font-semibold text-[#8B95A1]">
              {selectedDate.slice(5).replace("-", ".")} 업무
              {loading ? " · 불러오는 중" : null}
            </p>
            {previewTasks.length === 0 ? (
              <p className="mt-1 text-[12px] text-[#B0B8C1]">
                {openDueOnSelected > 0 || openTasksOnSelected > 0
                  ? `미완료 ${Math.max(openDueOnSelected, openTasksOnSelected)}개`
                  : "이 날 남은 업무 없어요"}
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {previewTasks.slice(0, 4).map((task) => (
                  <li
                    key={task.id}
                    className="truncate text-[12px] font-medium text-[#191F28]"
                  >
                    {task.title}
                    {task.dueDate ? (
                      <span className="ml-1.5 text-[10px] font-semibold text-[#8B95A1]">
                        {task.dueDate === selectedDate
                          ? "오늘 마감"
                          : `${task.dueDate.slice(5).replace("-", ".")} 마감`}
                      </span>
                    ) : null}
                  </li>
                ))}
                {previewTasks.length > 4 ? (
                  <li className="text-[11px] text-[#8B95A1]">
                    +{previewTasks.length - 4}개 더
                  </li>
                ) : null}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
