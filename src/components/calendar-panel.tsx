"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createEvent,
  fetchCalendar,
  fetchDay,
  fetchEvents,
  removeEvent,
} from "@/lib/client-api";
import { formatKoreanDate, formatKstClock, todayKeyKst } from "@/lib/time";
import {
  busyLevel,
  EVENT_KIND_LABEL,
  isSubstituteEventKind,
  type BusyLevel,
  type CalendarDay,
  type CalendarEvent,
  type CalendarEventKind,
  type DayLog,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

const BUSY_STYLE: Record<BusyLevel, string> = {
  empty: "bg-[#F2F4F6] text-[#B0B8C1]",
  light: "bg-[#E8F3FF] text-[#3182F6]",
  normal: "bg-[#3182F6] text-white",
  busy: "bg-[#1B64DA] text-white",
};

const EVENT_KINDS: CalendarEventKind[] = [
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "half_day",
  "quarter_day",
  "other",
];

type Props = {
  setError: (message: string | null) => void;
};

export function CalendarPanel({ setError }: Props) {
  const [today, setToday] = useState<string | null>(null);
  const [cursor, setCursor] = useState<{ year: number; month: number } | null>(
    null,
  );
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<DayLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<CalendarEventKind>("annual_leave");
  const [title, setTitle] = useState("");
  const [sourceDay, setSourceDay] = useState("");
  const [busy, setBusy] = useState(false);
  const needsSource = isSubstituteEventKind(kind);

  useEffect(() => {
    const key = todayKeyKst();
    const [y, m] = key.split("-").map(Number);
    setToday(key);
    setSelected(key);
    setCursor({ year: y!, month: m! - 1 });
  }, []);

  const from = cursor
    ? `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-01`
    : null;
  const lastDay = cursor
    ? new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate()
    : 0;
  const to = cursor
    ? `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`
    : null;

  useEffect(() => {
    if (!from || !to) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([fetchCalendar(from, to), fetchEvents(from, to)])
      .then(([dayRows, eventRows]) => {
        if (cancelled) return;
        setDays(dayRows);
        setEvents(eventRows);
      })
      .catch((error) => {
        if (!cancelled) {
          setError(
            error instanceof Error ? error.message : "캘린더를 불러오지 못했어요.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, setError]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    fetchDay(selected)
      .then((log) => {
        if (!cancelled) setDetail(log);
      })
      .catch((error) => {
        if (!cancelled) {
          setError(
            error instanceof Error
              ? error.message
              : "하루 기록을 불러오지 못했어요.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selected, setError]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDay>();
    for (const day of days) map.set(day.date, day);
    return map;
  }, [days]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of events) {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    }
    return map;
  }, [events]);

  const cells = useMemo(() => {
    if (!cursor) return [] as (string | null)[];
    const firstWeekday = new Date(
      Date.UTC(cursor.year, cursor.month, 1),
    ).getUTCDay();
    const blanks = Array.from(
      { length: firstWeekday },
      () => null as string | null,
    );
    const dates = Array.from({ length: lastDay }, (_, i) => {
      const d = String(i + 1).padStart(2, "0");
      const m = String(cursor.month + 1).padStart(2, "0");
      return `${cursor.year}-${m}-${d}`;
    });
    return [...blanks, ...dates];
  }, [cursor, lastDay]);

  function shiftMonth(delta: number) {
    if (!cursor) return;
    const date = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    setCursor({ year: date.getUTCFullYear(), month: date.getUTCMonth() });
  }

  async function onAddEvent() {
    if (!selected) return;
    if (needsSource && !sourceDay) {
      setError("어느 날 근무의 대체휴무인지 날짜를 골라 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const event = await createEvent({
        date: selected,
        kind,
        title: title.trim() || EVENT_KIND_LABEL[kind],
        sourceDay: needsSource ? sourceDay : null,
      });
      setEvents((prev) => [...prev, event]);
      setTitle("");
      setSourceDay("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "일정 추가 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onDeleteEvent(id: string) {
    setBusy(true);
    setError(null);
    try {
      await removeEvent(id);
      setEvents((prev) => prev.filter((event) => event.id !== id));
    } catch (error) {
      setError(error instanceof Error ? error.message : "일정 삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  const selectedMeta = selected ? byDate.get(selected) : undefined;
  const selectedEvents = selected ? (eventsByDate.get(selected) ?? []) : [];

  if (!cursor || !today || !selected) {
    return (
      <div className="flex flex-1 items-center justify-center text-[13px] text-[#8B95A1]">
        불러올게요…
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-[#8B95A1] hover:bg-[#F2F4F6]"
          onClick={() => shiftMonth(-1)}
          aria-label="이전 달"
        >
          <ChevronLeft />
        </Button>
        <p className="text-[15px] font-bold text-[#191F28]">
          {cursor.year}년 {cursor.month + 1}월
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-[#8B95A1] hover:bg-[#F2F4F6]"
          onClick={() => shiftMonth(1)}
          aria-label="다음 달"
        >
          <ChevronRight />
        </Button>
      </div>

      <div className="px-4 pb-2">
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#8B95A1]">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((date, index) => {
            if (!date) return <div key={`blank-${index}`} className="aspect-square" />;
            const meta = byDate.get(date);
            const level = busyLevel(meta?.taskCount ?? 0);
            const hasEvent = (eventsByDate.get(date)?.length ?? 0) > 0;
            const isSelected = date === selected;
            const isToday = date === today;
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date)}
                className={cn(
                  "relative aspect-square rounded-xl text-[13px] font-semibold transition-transform active:scale-95",
                  BUSY_STYLE[level],
                  isSelected && "ring-2 ring-[#191F28] ring-offset-1",
                  isToday && !isSelected && "outline outline-1 outline-[#3182F6]",
                )}
              >
                {Number(date.slice(8))}
                {hasEvent ? (
                  <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-[#F04452]" />
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-[#8B95A1]">
          <span>색 = 할 일 바쁨 · 빨간 점 = 휴무/연차</span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-[#F2F4F6] px-5 py-4">
        {loading && !detail ? (
          <p className="text-[13px] text-[#8B95A1]">불러오는게요…</p>
        ) : (
          <div className="space-y-3">
            <div>
              <p className="text-[15px] font-bold text-[#191F28]">
                {formatKoreanDate(selected)}
              </p>
              <p className="mt-1 text-[12px] text-[#8B95A1]">
                할 일 {selectedMeta?.taskCount ?? detail?.tasks.length ?? 0}개 ·
                완료{" "}
                {selectedMeta?.doneCount ??
                  detail?.tasks.filter((t) => t.status === "done").length ??
                  0}
                개
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFF8F0] px-3.5 py-3">
              <p className="text-[12px] font-semibold text-[#F59E0B]">
                휴무 · 연차 · 대체휴무
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EVENT_KINDS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setKind(item);
                      if (!isSubstituteEventKind(item)) setSourceDay("");
                    }}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                      kind === item
                        ? "bg-[#191F28] text-white"
                        : "bg-white text-[#8B95A1]",
                    )}
                  >
                    {EVENT_KIND_LABEL[item]}
                  </button>
                ))}
              </div>
              {needsSource ? (
                <div className="mt-2 rounded-xl bg-white px-3 py-2.5">
                  <p className="text-[11px] font-semibold text-[#4E5968]">
                    어느 날 근무의 대체휴무인가요?
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#8B95A1]">
                    주말·휴일 근무일을 골라 주세요
                  </p>
                  <Input
                    type="date"
                    value={sourceDay}
                    onChange={(event) => setSourceDay(event.target.value)}
                    className="mt-2 h-9 rounded-xl border-0 bg-[#F2F4F6] text-[13px] shadow-none"
                  />
                </div>
              ) : null}
              <div className="mt-2 flex gap-2">
                <Input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="메모 (선택)"
                  className="h-9 flex-1 rounded-xl border-0 bg-white text-[13px] shadow-none"
                />
                <Button
                  type="button"
                  disabled={busy || (needsSource && !sourceDay)}
                  className="h-9 rounded-xl bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA] disabled:opacity-40"
                  onClick={() => void onAddEvent()}
                >
                  추가
                </Button>
              </div>
              {selectedEvents.length > 0 ? (
                <ul className="mt-2 space-y-1.5">
                  {selectedEvents.map((event) => (
                    <li
                      key={event.id}
                      className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-[13px]"
                    >
                      <span className="min-w-0 font-medium text-[#191F28]">
                        {EVENT_KIND_LABEL[event.kind]}
                        {event.title ? ` · ${event.title}` : ""}
                        {event.sourceDay ? (
                          <span className="mt-0.5 block text-[11px] font-normal text-[#8B95A1]">
                            {event.sourceDay} 근무 대체
                          </span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        className="shrink-0 text-[#B0B8C1] hover:text-[#F04452]"
                        onClick={() => void onDeleteEvent(event.id)}
                        aria-label="일정 삭제"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[12px] text-[#8B95A1]">
                  이 날 등록된 휴무/연차가 없어요.
                </p>
              )}
            </div>

            {detail?.clockInAt ? (
              <p className="text-[12px] text-[#8B95A1]">
                출근 {formatKstClock(detail.clockInAt)}
                {detail.clockOutAt
                  ? ` · 퇴근 ${formatKstClock(detail.clockOutAt)}`
                  : " · 아직 근무 중"}
              </p>
            ) : (
              <p className="text-[12px] text-[#8B95A1]">출근 기록이 없어요.</p>
            )}
            {detail?.clockOutSummary ? (
              <div className="rounded-2xl bg-[#F9FAFB] px-3.5 py-3 text-[13px] leading-5 text-[#4E5968]">
                {detail.clockOutSummary}
              </div>
            ) : null}
            {detail?.learned.trim() ? (
              <div className="rounded-2xl bg-[#F2F8FF] px-3.5 py-3">
                <p className="text-[12px] font-semibold text-[#3182F6]">배운 것</p>
                <p className="mt-1 text-[13px] leading-5 text-[#191F28]">
                  {detail.learned}
                </p>
              </div>
            ) : null}
            <ul className="space-y-1.5">
              {(detail?.tasks ?? []).map((task) => (
                <li
                  key={task.id}
                  className="rounded-xl bg-[#F9FAFB] px-3 py-2 text-[13px] text-[#191F28]"
                >
                  <span className="font-medium">{task.title}</span>
                  <span className="ml-2 text-[11px] text-[#8B95A1]">
                    {task.status === "done"
                      ? "완료"
                      : task.status === "doing"
                        ? "진행 중"
                        : "할 일"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
