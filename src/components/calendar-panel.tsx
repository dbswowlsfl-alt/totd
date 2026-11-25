"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createEvent,
  fetchCalendar,
  fetchDay,
  fetchEvents,
  fetchLeaveBalance,
  removeEvent,
  saveLeaveBalance,
} from "@/lib/client-api";
import { formatSubBuckets } from "@/lib/leave-balance";
import { WORK_FORM_LABEL } from "@/lib/schedule";
import {
  formatHm,
  formatKoreanDate,
  formatKstClock,
  todayKeyKst,
} from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  busyLevel,
  eventCategory,
  isSubstituteEventKind,
  type BusyLevel,
  type CalendarDay,
  type CalendarEvent,
  type CalendarEventCategory,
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

type FilterTab = "all" | "work" | "personal";
type ViewMode = "month" | "week";
type LayoutMode = "calendar" | "schedule";

const FILTERS: { id: FilterTab; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "work", label: "근무" },
  { id: "personal", label: "개인" },
];

const LAYOUTS: { id: LayoutMode; label: string; icon: typeof CalendarDays }[] =
  [
    { id: "calendar", label: "달력", icon: CalendarDays },
    { id: "schedule", label: "일정", icon: List },
  ];

const WORK_KINDS_SCHEDULE: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_night_out",
];

const WORK_KINDS_LEAVE: CalendarEventKind[] = [
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "half_day",
  "quarter_day",
  "other",
];

function weekKeysFor(dateKey: string): string[] {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!));
  const start = new Date(utc);
  start.setUTCDate(utc.getUTCDate() - utc.getUTCDay());
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(start);
    x.setUTCDate(start.getUTCDate() + i);
    return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
  });
}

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
  const [view, setView] = useState<ViewMode>("month");
  const [layout, setLayout] = useState<LayoutMode>("calendar");
  const [detail, setDetail] = useState<DayLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [compose, setCompose] = useState<CalendarEventCategory>("work");
  const [kind, setKind] = useState<CalendarEventKind>("work_day");
  const [title, setTitle] = useState("");
  const [startTime, setStartTime] = useState("");
  const [sourceDay, setSourceDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCarry, setShowCarry] = useState(false);
  const [annualStart, setAnnualStart] = useState("0");
  const [subFull, setSubFull] = useState("0");
  const [subHalf, setSubHalf] = useState("0");
  const [subQuarter, setSubQuarter] = useState("0");
  const [balance, setBalance] = useState<{
    remaining: {
      annual: number;
      sub: { full: number; half: number; quarter: number };
    };
    earned: { full: number; half: number; quarter: number };
    warnings: string[];
  } | null>(null);

  const activeCompose: CalendarEventCategory =
    filter === "personal"
      ? "personal"
      : filter === "work"
        ? "work"
        : compose;

  const needsSource = isSubstituteEventKind(kind);

  useEffect(() => {
    const key = todayKeyKst();
    const [y, m] = key.split("-").map(Number);
    setToday(key);
    setSelected(key);
    setCursor({ year: y!, month: m! - 1 });
  }, []);

  function selectFilter(next: FilterTab) {
    setFilter(next);
    if (next === "personal") {
      setCompose("personal");
      setKind("personal");
    } else if (next === "work") {
      setCompose("work");
      setKind((prev) =>
        eventCategory(prev) === "personal" ? "work_day" : prev,
      );
    }
  }

  function openWeek(date: string) {
    setSelected(date);
    setView("week");
    const [y, m] = date.split("-").map(Number);
    setCursor({ year: y!, month: m! - 1 });
  }

  function zoomOut() {
    setView("month");
    setTitle("");
    setStartTime("");
    setSourceDay("");
  }

  const from = cursor
    ? `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-01`
    : null;
  const lastDay = cursor
    ? new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate()
    : 0;
  const to = cursor
    ? `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`
    : null;

  async function reloadBalance(rangeFrom: string, rangeTo: string) {
    const data = await fetchLeaveBalance(rangeFrom, rangeTo);
    setAnnualStart(String(data.settings.annualBalance));
    setSubFull(String(data.settings.sub.full));
    setSubHalf(String(data.settings.sub.half));
    setSubQuarter(String(data.settings.sub.quarter));
    setBalance({
      remaining: data.report.remaining,
      earned: data.report.earned,
      warnings: data.report.warnings,
    });
  }

  useEffect(() => {
    if (!from || !to) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchCalendar(from, to),
      fetchEvents(from, to),
      fetchLeaveBalance(from, to),
    ])
      .then(([dayRows, eventRows, leave]) => {
        if (cancelled) return;
        setDays(dayRows);
        setEvents(eventRows);
        setAnnualStart(String(leave.settings.annualBalance));
        setSubFull(String(leave.settings.sub.full));
        setSubHalf(String(leave.settings.sub.half));
        setSubQuarter(String(leave.settings.sub.quarter));
        setBalance({
          remaining: leave.report.remaining,
          earned: leave.report.earned,
          warnings: leave.report.warnings,
        });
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
    if (!selected || view !== "week") return;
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
  }, [selected, view, setError]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDay>();
    for (const day of days) map.set(day.date, day);
    return map;
  }, [days]);

  const visibleEvents = useMemo(() => {
    if (filter === "all") return events;
    return events.filter((e) => eventCategory(e.kind) === filter);
  }, [events, filter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of visibleEvents) {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    }
    return map;
  }, [visibleEvents]);

  const allEventsByDate = useMemo(() => {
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

  const weekKeys = useMemo(
    () => (selected ? weekKeysFor(selected) : []),
    [selected],
  );

  const monthAgenda = useMemo(() => {
    if (!cursor) return [] as CalendarEvent[];
    const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`;
    return [...visibleEvents]
      .filter((e) => e.date.startsWith(monthPrefix))
      .sort((a, b) => {
        const byDate = a.date.localeCompare(b.date);
        if (byDate !== 0) return byDate;
        return (a.startTime || "").localeCompare(b.startTime || "");
      });
  }, [visibleEvents, cursor]);

  const agendaByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of monthAgenda) {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    }
    return [...map.entries()];
  }, [monthAgenda]);

  function shiftMonth(delta: number) {
    if (!cursor) return;
    const date = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    setCursor({ year: date.getUTCFullYear(), month: date.getUTCMonth() });
    setView("month");
  }

  async function onAddEvent() {
    if (!selected || !from || !to) return;
    if (activeCompose === "personal" && !title.trim()) {
      setError("개인 일정 제목을 적어 주세요.");
      return;
    }
    if (needsSource && !sourceDay) {
      setError("어느 날 근무의 대체휴무인지 날짜를 골라 주세요.");
      return;
    }
    const nextKind =
      activeCompose === "personal" ? ("personal" as const) : kind;
    setBusy(true);
    setError(null);
    try {
      const event = await createEvent({
        date: selected,
        kind: nextKind,
        title:
          title.trim() ||
          (nextKind === "personal" ? "개인 일정" : EVENT_KIND_LABEL[nextKind]),
        sourceDay: needsSource ? sourceDay : null,
        startTime: activeCompose === "personal" ? startTime : "",
      });
      setEvents((prev) => [...prev, event]);
      setTitle("");
      setStartTime("");
      setSourceDay("");
      await reloadBalance(from, to);
      // 입력 완료 → 달력으로 줌아웃
      setView("month");
    } catch (error) {
      setError(error instanceof Error ? error.message : "일정 추가 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onDeleteEvent(id: string) {
    if (!from || !to) return;
    setBusy(true);
    setError(null);
    try {
      await removeEvent(id);
      setEvents((prev) => prev.filter((event) => event.id !== id));
      await reloadBalance(from, to);
    } catch (error) {
      setError(error instanceof Error ? error.message : "일정 삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveCarry() {
    if (!from || !to) return;
    setBusy(true);
    setError(null);
    try {
      await saveLeaveBalance({
        annualBalance: Number(annualStart) || 0,
        sub: {
          full: Number(subFull) || 0,
          half: Number(subHalf) || 0,
          quarter: Number(subQuarter) || 0,
        },
      });
      await reloadBalance(from, to);
      setShowCarry(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : "잔여 저장 실패");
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
        {view === "week" ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 px-2 text-[12px] font-semibold text-[#4E5968] hover:bg-[#F2F4F6]"
            onClick={zoomOut}
          >
            <ChevronLeft className="size-4" />
            뒤로
          </Button>
        ) : (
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
        )}
        <p className="text-[15px] font-bold text-[#191F28]">
          {view === "week"
            ? formatKoreanDate(selected)
            : `${cursor.year}년 ${cursor.month + 1}월`}
        </p>
        {view === "week" ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-[#8B95A1] hover:bg-[#F2F4F6]"
            onClick={zoomOut}
            aria-label="목록으로"
          >
            <X />
          </Button>
        ) : (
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
        )}
      </div>

      {view === "month" ? (
        <div className="px-5 pb-2">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1">
            {LAYOUTS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLayout(tab.id)}
                  aria-pressed={layout === tab.id}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-[12px] font-bold transition-colors",
                    layout === tab.id
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#8B95A1]",
                  )}
                >
                  <Icon className="size-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="px-5 pb-2">
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#F2F4F6] p-1">
          {FILTERS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectFilter(tab.id)}
              aria-pressed={filter === tab.id}
              className={cn(
                "rounded-xl py-1.5 text-[12px] font-bold transition-colors",
                filter === tab.id
                  ? "bg-white text-[#191F28] shadow-sm"
                  : "text-[#8B95A1]",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filter !== "personal" && balance && view === "month" ? (
        <div className="mx-5 mb-2 flex items-center justify-between gap-2 rounded-2xl bg-[#F2F8FF] px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-[12px] font-bold text-[#191F28]">
              연차 {balance.remaining.annual} · 대체{" "}
              {formatSubBuckets(balance.remaining.sub)}
            </p>
            {balance.warnings[0] ? (
              <p className="truncate text-[10px] text-[#F04452]">
                {balance.warnings[0]}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setShowCarry((v) => !v)}
            className="shrink-0 text-[11px] font-semibold text-[#3182F6]"
          >
            {showCarry ? "닫기" : "기초"}
          </button>
        </div>
      ) : null}

      {view === "month" ? (
        <div
          key={`month-${layout}`}
          className="totd-zoom flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
          {layout === "calendar" ? (
            <div className="shrink-0 px-4 pb-2">
              <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-[#8B95A1]">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="py-0.5">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {cells.map((date, index) => {
                  if (!date)
                    return (
                      <div key={`blank-${index}`} className="aspect-square" />
                    );
                  const meta = byDate.get(date);
                  const level = busyLevel(meta?.taskCount ?? 0);
                  const dayEvents = allEventsByDate.get(date) ?? [];
                  const hasWork = dayEvents.some(
                    (e) => eventCategory(e.kind) === "work",
                  );
                  const hasPersonal = dayEvents.some(
                    (e) => eventCategory(e.kind) === "personal",
                  );
                  const showWork =
                    (filter === "all" || filter === "work") && hasWork;
                  const showPersonal =
                    (filter === "all" || filter === "personal") && hasPersonal;
                  const isToday = date === today;
                  const inMonth =
                    Number(date.slice(5, 7)) === cursor.month + 1;
                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={() => openWeek(date)}
                      className={cn(
                        "relative flex aspect-square flex-col items-center justify-center rounded-xl text-[13px] font-semibold transition-transform active:scale-95",
                        BUSY_STYLE[level],
                        isToday && "ring-2 ring-[#3182F6] ring-offset-1",
                        !inMonth && "opacity-40",
                      )}
                    >
                      {Number(date.slice(8))}
                      <span className="mt-0.5 flex gap-0.5">
                        {showWork ? (
                          <span className="size-1 rounded-full bg-[#3182F6]" />
                        ) : null}
                        {showPersonal ? (
                          <span className="size-1 rounded-full bg-[#8B95A1]" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div
            className={cn(
              "mx-4 mb-3 space-y-1",
              layout === "calendar" ? "mt-1" : "mt-0",
            )}
          >
            {layout === "schedule" ? (
              agendaByDate.length === 0 ? (
                <p className="px-1 py-8 text-center text-[12px] text-[#8B95A1]">
                  {filter === "personal"
                    ? "이번 달 개인 일정이 없어요."
                    : filter === "work"
                      ? "이번 달 근무 일정이 없어요."
                      : "이번 달 일정이 없어요."}
                </p>
              ) : (
                <div className="space-y-4">
                  {agendaByDate.map(([date, dayEvents]) => {
                    const weekday = WEEKDAYS[
                      new Date(
                        Date.UTC(
                          Number(date.slice(0, 4)),
                          Number(date.slice(5, 7)) - 1,
                          Number(date.slice(8)),
                        ),
                      ).getUTCDay()
                    ]!;
                    return (
                      <section key={date}>
                        <button
                          type="button"
                          onClick={() => openWeek(date)}
                          className="mb-1.5 flex w-full items-baseline gap-2 px-0.5 text-left"
                        >
                          <span
                            className={cn(
                              "text-[14px] font-bold",
                              date === today
                                ? "text-[#3182F6]"
                                : "text-[#191F28]",
                            )}
                          >
                            {Number(date.slice(5, 7))}.{date.slice(8)}
                          </span>
                          <span className="text-[12px] font-medium text-[#8B95A1]">
                            {weekday}
                          </span>
                          <span className="ml-auto text-[11px] font-semibold text-[#3182F6]">
                            추가
                          </span>
                        </button>
                        <ul className="space-y-1">
                          {dayEvents.map((event) => {
                            const cat = eventCategory(event.kind);
                            const label =
                              event.title &&
                              event.title !== EVENT_KIND_LABEL[event.kind]
                                ? `${EVENT_KIND_LABEL[event.kind]} · ${event.title}`
                                : EVENT_KIND_LABEL[event.kind];
                            return (
                              <li key={event.id}>
                                <button
                                  type="button"
                                  onClick={() => openWeek(event.date)}
                                  className={cn(
                                    "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left transition-transform active:scale-[0.99]",
                                    cat === "work"
                                      ? "bg-[#E8F3FF] text-[#1B64DA]"
                                      : "bg-[#F2F4F6] text-[#4E5968]",
                                  )}
                                >
                                  {event.startTime ? (
                                    <span className="w-11 shrink-0 text-[12px] font-bold tabular-nums opacity-80">
                                      {formatHm(event.startTime)}
                                    </span>
                                  ) : (
                                    <span className="w-11 shrink-0 text-[11px] font-semibold opacity-50">
                                      종일
                                    </span>
                                  )}
                                  <span className="min-w-0 truncate text-[13px] font-medium">
                                    {label}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              )
            ) : monthAgenda.length === 0 ? (
              <p className="px-1 py-2 text-center text-[12px] text-[#8B95A1]">
                {filter === "personal"
                  ? "이번 달 개인 일정이 없어요."
                  : filter === "work"
                    ? "이번 달 근무 일정이 없어요."
                    : "이번 달 일정이 없어요."}
              </p>
            ) : (
              monthAgenda.map((event) => {
                const cat = eventCategory(event.kind);
                const label =
                  event.title && event.title !== EVENT_KIND_LABEL[event.kind]
                    ? `${EVENT_KIND_LABEL[event.kind]} · ${event.title}`
                    : EVENT_KIND_LABEL[event.kind];
                const md = `${Number(event.date.slice(5, 7))}.${event.date.slice(8)}`;
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => openWeek(event.date)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-transform active:scale-[0.99]",
                      cat === "work"
                        ? "bg-[#E8F3FF] text-[#1B64DA]"
                        : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    <span className="shrink-0 text-[11px] font-bold tabular-nums">
                      {md}
                    </span>
                    {event.startTime ? (
                      <span className="shrink-0 text-[11px] font-semibold tabular-nums opacity-80">
                        {formatHm(event.startTime)}
                      </span>
                    ) : null}
                    <span className="min-w-0 truncate text-[12px] font-medium">
                      {label}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {showCarry && filter !== "personal" ? (
            <div className="mx-5 mb-4 rounded-2xl bg-[#F9FAFB] px-3.5 py-3">
              <p className="text-[12px] font-semibold text-[#4E5968]">
                이월 잔여 (기초)
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-[11px] text-[#8B95A1]">
                  연차
                  <Input
                    type="number"
                    step="0.25"
                    value={annualStart}
                    onChange={(e) => setAnnualStart(e.target.value)}
                    className="mt-1 h-9 rounded-xl border-0 bg-white text-[13px] shadow-none"
                  />
                </label>
                <label className="text-[11px] text-[#8B95A1]">
                  대체휴무
                  <Input
                    type="number"
                    step="1"
                    value={subFull}
                    onChange={(e) => setSubFull(e.target.value)}
                    className="mt-1 h-9 rounded-xl border-0 bg-white text-[13px] shadow-none"
                  />
                </label>
                <label className="text-[11px] text-[#8B95A1]">
                  대체반차
                  <Input
                    type="number"
                    step="1"
                    value={subHalf}
                    onChange={(e) => setSubHalf(e.target.value)}
                    className="mt-1 h-9 rounded-xl border-0 bg-white text-[13px] shadow-none"
                  />
                </label>
                <label className="text-[11px] text-[#8B95A1]">
                  대체반반차
                  <Input
                    type="number"
                    step="1"
                    value={subQuarter}
                    onChange={(e) => setSubQuarter(e.target.value)}
                    className="mt-1 h-9 rounded-xl border-0 bg-white text-[13px] shadow-none"
                  />
                </label>
              </div>
              <Button
                type="button"
                disabled={busy}
                className="mt-2 h-9 w-full rounded-xl bg-[#191F28] text-[12px] text-white hover:bg-[#333D4B]"
                onClick={() => void onSaveCarry()}
              >
                기초 잔여 저장
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div
          key="week"
          className="totd-zoom flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="shrink-0 px-3 pb-2">
            <div className="grid grid-cols-7 gap-1">
              {weekKeys.map((date, i) => {
                const dayEvents = allEventsByDate.get(date) ?? [];
                const hasWork = dayEvents.some(
                  (e) => eventCategory(e.kind) === "work",
                );
                const hasPersonal = dayEvents.some(
                  (e) => eventCategory(e.kind) === "personal",
                );
                const isSelected = date === selected;
                const isToday = date === today;
                const outsideMonth =
                  Number(date.slice(5, 7)) !== cursor.month + 1;
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setSelected(date)}
                    className={cn(
                      "flex flex-col items-center rounded-2xl px-0.5 py-2 transition-transform active:scale-95",
                      isSelected
                        ? "bg-[#191F28] text-white"
                        : "bg-[#F2F4F6] text-[#191F28]",
                      outsideMonth && !isSelected && "opacity-50",
                    )}
                  >
                    <span
                      className={cn(
                        "text-[10px] font-medium",
                        isSelected ? "text-white/70" : "text-[#8B95A1]",
                      )}
                    >
                      {WEEKDAYS[i]}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 text-[15px] font-bold",
                        isToday && !isSelected && "text-[#3182F6]",
                      )}
                    >
                      {Number(date.slice(8))}
                    </span>
                    <span className="mt-1 flex h-1.5 gap-0.5">
                      {hasWork && (filter === "all" || filter === "work") ? (
                        <span
                          className={cn(
                            "size-1 rounded-full",
                            isSelected ? "bg-white" : "bg-[#3182F6]",
                          )}
                        />
                      ) : null}
                      {hasPersonal &&
                      (filter === "all" || filter === "personal") ? (
                        <span
                          className={cn(
                            "size-1 rounded-full",
                            isSelected ? "bg-white/70" : "bg-[#8B95A1]",
                          )}
                        />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto border-t border-[#F2F4F6] px-5 py-3">
            {loading && !detail ? (
              <p className="text-[13px] text-[#8B95A1]">불러오는게요…</p>
            ) : (
              <div
                className={cn(
                  "rounded-2xl px-3.5 py-3",
                  activeCompose === "personal" ? "bg-[#F2F4F6]" : "bg-[#F2F8FF]",
                )}
              >
                <p className="text-[11px] text-[#8B95A1]">
                  {detail?.clockInAt
                    ? `${WORK_FORM_LABEL[detail.workForm] ?? "근무"} · 출근 ${formatKstClock(detail.clockInAt)}`
                    : `할 일 ${selectedMeta?.taskCount ?? detail?.tasks.length ?? 0}개`}
                </p>

                {filter === "all" ? (
                  <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-white/70 p-1">
                    {(
                      [
                        { id: "work", label: "근무" },
                        { id: "personal", label: "개인" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setCompose(tab.id);
                          setKind(
                            tab.id === "personal" ? "personal" : "work_day",
                          );
                        }}
                        className={cn(
                          "rounded-lg py-1.5 text-[11px] font-bold",
                          compose === tab.id
                            ? "bg-[#191F28] text-white"
                            : "text-[#8B95A1]",
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p
                    className={cn(
                      "mt-2 text-[12px] font-semibold",
                      activeCompose === "personal"
                        ? "text-[#4E5968]"
                        : "text-[#3182F6]",
                    )}
                  >
                    {activeCompose === "personal"
                      ? "개인 일정 추가"
                      : "근무 · 휴무 추가"}
                  </p>
                )}

                {activeCompose === "work" ? (
                  <>
                    <p className="mt-2 text-[11px] text-[#8B95A1]">근무형태</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {WORK_KINDS_SCHEDULE.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => {
                            setKind(item);
                            setSourceDay("");
                          }}
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                            kind === item
                              ? "bg-[#3182F6] text-white"
                              : "bg-white text-[#8B95A1]",
                          )}
                        >
                          {EVENT_KIND_LABEL[item]}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-[#8B95A1]">휴무 · 연차</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {WORK_KINDS_LEAVE.map((item) => (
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
                  </>
                ) : (
                  <>
                    <p className="mt-1 text-[11px] text-[#8B95A1]">
                      약속·개인 일정을 근무와 겹쳐 보세요
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Input
                        type="time"
                        value={startTime}
                        onChange={(event) => setStartTime(event.target.value)}
                        className="h-9 w-[108px] shrink-0 rounded-xl border-0 bg-white text-[13px] shadow-none"
                        aria-label="시작 시간"
                      />
                      <Input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="일정 제목"
                        className="h-9 flex-1 rounded-xl border-0 bg-white text-[13px] shadow-none"
                      />
                      <Button
                        type="button"
                        disabled={busy || !title.trim()}
                        className="h-9 rounded-xl bg-[#4E5968] px-3 text-[12px] text-white hover:bg-[#333D4B] disabled:opacity-40"
                        onClick={() => void onAddEvent()}
                      >
                        추가
                      </Button>
                    </div>
                  </>
                )}

                {selectedEvents.length > 0 ? (
                  <ul className="mt-3 space-y-1.5">
                    {selectedEvents.map((event) => {
                      const cat = eventCategory(event.kind);
                      return (
                        <li
                          key={event.id}
                          className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-[13px]"
                        >
                          <span className="min-w-0">
                            <span
                              className={cn(
                                "mr-1.5 inline-block size-1.5 rounded-full align-middle",
                                cat === "work"
                                  ? "bg-[#3182F6]"
                                  : "bg-[#8B95A1]",
                              )}
                            />
                            <span className="font-medium text-[#191F28]">
                              {event.startTime
                                ? `${formatHm(event.startTime)} `
                                : ""}
                              {EVENT_KIND_LABEL[event.kind]}
                              {event.title &&
                              event.title !== EVENT_KIND_LABEL[event.kind]
                                ? ` · ${event.title}`
                                : ""}
                            </span>
                            {event.sourceDay ? (
                              <span className="mt-0.5 block pl-3 text-[11px] text-[#8B95A1]">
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
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-3 text-[12px] text-[#8B95A1]">
                    {filter === "personal"
                      ? "이 날 개인 일정이 없어요."
                      : filter === "work"
                        ? "이 날 근무·휴무 일정이 없어요."
                        : "이 날 등록된 일정이 없어요."}
                  </p>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  className="mt-3 h-9 w-full rounded-xl text-[12px] font-semibold text-[#4E5968] hover:bg-white"
                  onClick={zoomOut}
                >
                  완료 · 돌아가기
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
