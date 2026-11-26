"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  GripVertical,
  List,
  Plus,
  X,
} from "lucide-react";
import { ConflictAlertDialog } from "@/components/conflict-alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  fetchEvents,
  fetchTasksInRange,
  moveTaskDate,
  patchTask,
  postDay,
  reorderDayTasks,
} from "@/lib/client-api";
import { taskScheduleConflict } from "@/lib/conflicts";
import {
  FEATURE_AGENDA_MINI_LIST,
  FEATURE_CALENDAR_WEEK_VIEW,
  FEATURE_DIARY_MINI_LIST,
} from "@/lib/features";
import { shiftDateKey, weekKeysFor } from "@/lib/schedule";
import {
  loadShortcuts,
  matchShortcut,
  SHORTCUTS_EVENT,
  type InputShortcut,
} from "@/lib/shortcuts";
import { formatHm, todayKeyKst } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  type CalendarEvent,
  type DayLog,
  type Task,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

type SheetMode = "calendar" | "list";
type CalScope = "month" | "week";

function weekRangeLabel(weekDates: string[]): string {
  const first = weekDates[0];
  const last = weekDates[weekDates.length - 1];
  if (!first || !last) return "";
  return `${shortDate(first)} ~ ${shortDate(last)}`;
}

type Props = {
  open: boolean;
  onClose: () => void;
  peekDate: string;
  viewDate: string;
  onPeekDateChange: (date: string) => void;
  onTasksMutated: (nextDay?: DayLog) => void;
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

function weekdayOf(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return "";
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
}

function shortDate(dateKey: string): string {
  return `${Number(dateKey.slice(5, 7))}.${Number(dateKey.slice(8, 10))}`;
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

/** 업무가 속한 대표 날짜 (일시 > 마감일 > 생성일) */
function taskPrimaryDate(task: Task, fallback: string): string {
  return task.scheduledDate ?? task.dueDate ?? task.day ?? fallback;
}

function taskBelongsToDate(task: Task, date: string): boolean {
  if (task.scheduledDate === date) return true;
  if (task.dueDate === date) return true;
  if (!task.scheduledDate && !task.dueDate && task.day === date) return true;
  return false;
}

function taskSortCompare(a: Task, b: Task): number {
  const doneDiff = (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0);
  if (doneDiff !== 0) return doneDiff;
  const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (orderDiff !== 0) return orderDiff;
  const timeA = a.scheduledTime || a.time || "99:99";
  const timeB = b.scheduledTime || b.time || "99:99";
  if (timeA !== timeB) return timeA.localeCompare(timeB);
  return a.createdAt - b.createdAt;
}

/** 오늘 탭용 미니캘린더 시트 (달력/리스트 탭 + 드래그 날짜 이동·순서 변경) */
export function TodayDueSheet({
  open,
  onClose,
  peekDate,
  viewDate,
  onPeekDateChange,
  onTasksMutated,
  setError,
}: Props) {
  const [today] = useState(() => todayKeyKst());
  const [sheetMode, setSheetMode] = useState<SheetMode>("calendar");
  const [calScope, setCalScope] = useState<CalScope>("month");
  const [openOnly, setOpenOnly] = useState(false);
  const [listFilter, setListFilter] = useState<"all" | "scheduled" | "due">(
    "all",
  );
  const [overdueExpanded, setOverdueExpanded] = useState(false);
  const todayAnchorRef = useRef<HTMLDivElement | null>(null);
  const [cursor, setCursor] = useState(() => {
    const [y, m] = peekDate.split("-").map(Number);
    return { year: y!, month: m! - 1 };
  });
  const [tasks, setTasks] = useState<Task[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragTask, setDragTask] = useState<{
    id: string;
    fromDate: string;
  } | null>(null);
  const [dropDateHover, setDropDateHover] = useState<string | null>(null);
  const [dropTaskHover, setDropTaskHover] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickModeSched, setQuickModeSched] = useState(false);
  const [quickModeDue, setQuickModeDue] = useState(false);
  const [quickTime, setQuickTime] = useState("");
  const [shortcuts, setShortcuts] = useState<InputShortcut[]>([]);
  const [dismissedShortcutKey, setDismissedShortcutKey] = useState<
    string | null
  >(null);
  const [conflictAlert, setConflictAlert] = useState<string | null>(null);

  useEffect(() => {
    setShortcuts(loadShortcuts());
    const onUpdate = () => setShortcuts(loadShortcuts());
    window.addEventListener(SHORTCUTS_EVENT, onUpdate);
    return () => window.removeEventListener(SHORTCUTS_EVENT, onUpdate);
  }, []);

  const quickShortcutMatch = useMemo(() => {
    const matched = matchShortcut(quickTitle, shortcuts);
    if (!matched) return null;
    if (dismissedShortcutKey === `${matched.shortcut.id}:${quickTitle}`) {
      return null;
    }
    return matched;
  }, [quickTitle, shortcuts, dismissedShortcutKey]);

  function applyQuickShortcut() {
    if (!quickShortcutMatch) return;
    setQuickTitle(quickShortcutMatch.appliedValue);
    if (quickShortcutMatch.shortcut.defaultTime) {
      setQuickModeSched(true);
      setQuickTime(quickShortcutMatch.shortcut.defaultTime);
    }
    setDismissedShortcutKey(null);
  }

  async function handleQuickAdd() {
    const trimmed = quickTitle.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const targetSchedDate = quickModeSched ? peekDate : null;
      const targetSchedTime = quickModeSched ? quickTime : "";
      const targetDueDate = quickModeDue
        ? peekDate
        : !quickModeSched
          ? peekDate
          : null;
      const targetDueTime = quickModeDue ? quickTime : "";
      const nextDay = await postDay({
        action: "add_task",
        date: peekDate,
        title: trimmed,
        time: targetDueTime,
        category: "work",
        dueDate: targetDueDate,
        scheduledDate: targetSchedDate,
        scheduledTime: targetSchedTime,
      });
      if (targetSchedDate) {
        const msg = taskScheduleConflict(targetSchedDate, targetSchedTime, {
          dayEvents: events.filter((e) => e.date === targetSchedDate),
          existingTasks: tasks,
        });
        if (msg) setConflictAlert(msg);
      }
      setQuickTitle("");
      setQuickTime("");
      setQuickModeSched(false);
      setQuickModeDue(false);
      setQuickAddOpen(false);
      setDismissedShortcutKey(null);
      await reload();
      onTasksMutated(peekDate === viewDate ? nextDay : undefined);
      setToast(`${shortDate(peekDate)}(${weekdayOf(peekDate)})에 추가했어요`);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "할 일을 추가하지 못했어요.",
      );
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const [y, m] = peekDate.split("-").map(Number);
    if (y && m) setCursor({ year: y, month: m - 1 });
  }, [open, peekDate]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const weekDates = useMemo(() => weekKeysFor(peekDate), [peekDate]);

  const monthFrom = useMemo(() => {
    const m = String(cursor.month + 1).padStart(2, "0");
    return `${cursor.year}-${m}-01`;
  }, [cursor]);

  const monthTo = useMemo(() => {
    const last = new Date(
      Date.UTC(cursor.year, cursor.month + 1, 0),
    ).getUTCDate();
    const m = String(cursor.month + 1).padStart(2, "0");
    return `${cursor.year}-${m}-${String(last).padStart(2, "0")}`;
  }, [cursor]);

  const isWeekScope = FEATURE_CALENDAR_WEEK_VIEW && calScope === "week";

  const from = useMemo(() => {
    if (isWeekScope && weekDates[0] && weekDates[0] < monthFrom) {
      return weekDates[0];
    }
    return monthFrom;
  }, [isWeekScope, weekDates, monthFrom]);

  const to = useMemo(() => {
    const lastW = weekDates[weekDates.length - 1];
    if (isWeekScope && lastW && lastW > monthTo) {
      return lastW;
    }
    return monthTo;
  }, [isWeekScope, weekDates, monthTo]);

  function shiftPeriod(delta: number) {
    if (isWeekScope) {
      const next = shiftDateKey(peekDate, delta * 7);
      onPeekDateChange(next);
      const [y, m] = next.split("-").map(Number);
      if (y && m) setCursor({ year: y, month: m - 1 });
      return;
    }
    setCursor((c) => shiftCursor(c, delta));
  }

  function jumpToToday() {
    onPeekDateChange(today);
    const [y, m] = today.split("-").map(Number);
    if (y && m) setCursor({ year: y, month: m - 1 });
  }

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [taskRows, eventRows] = await Promise.all([
        fetchTasksInRange(from, to),
        fetchEvents(from, to),
      ]);
      setTasks(taskRows);
      setEvents(eventRows);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "미니캘린더를 불러오지 못했어요.",
      );
    } finally {
      setLoading(false);
    }
  }, [from, to, setError]);

  useEffect(() => {
    if (!open) return;
    void reload();
  }, [open, reload]);

  const monthDates = useMemo(() => {
    const last = new Date(
      Date.UTC(cursor.year, cursor.month + 1, 0),
    ).getUTCDate();
    const m = String(cursor.month + 1).padStart(2, "0");
    return Array.from(
      { length: last },
      (_, i) => `${cursor.year}-${m}-${String(i + 1).padStart(2, "0")}`,
    );
  }, [cursor]);

  const activeScopeDates = isWeekScope ? weekDates : monthDates;
  const scopeFrom = activeScopeDates[0] ?? from;
  const scopeTo = activeScopeDates[activeScopeDates.length - 1] ?? to;

  const cells = useMemo(() => {
    const firstWeekday = new Date(
      Date.UTC(cursor.year, cursor.month, 1),
    ).getUTCDay();
    const blanks = Array.from(
      { length: firstWeekday },
      () => null as string | null,
    );
    return [...blanks, ...monthDates];
  }, [cursor, monthDates]);

  const cellStats = useMemo(() => {
    const map = new Map<
      string,
      { sched: number; due: number; plain: number; events: number }
    >();
    const bump = (
      date: string,
      key: "sched" | "due" | "plain" | "events",
    ) => {
      const cur = map.get(date) ?? { sched: 0, due: 0, plain: 0, events: 0 };
      cur[key] += 1;
      map.set(date, cur);
    };
    for (const task of tasks) {
      if (task.status === "done") continue;
      if (task.scheduledDate) bump(task.scheduledDate, "sched");
      if (task.dueDate) bump(task.dueDate, "due");
      if (!task.scheduledDate && !task.dueDate && task.day) {
        bump(task.day, "plain");
      }
    }
    for (const ev of events) {
      bump(ev.date, "events");
    }
    return map;
  }, [tasks, events]);

  const peekTasks = useMemo(() => {
    return tasks
      .filter((task) => taskBelongsToDate(task, peekDate))
      .sort(taskSortCompare);
  }, [tasks, peekDate]);

  const overdueBeforePeek = useMemo(() => {
    return tasks
      .filter(
        (task) =>
          task.status !== "done" &&
          task.dueDate != null &&
          task.dueDate < peekDate &&
          !taskBelongsToDate(task, peekDate),
      )
      .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
  }, [tasks, peekDate]);

  const peekEvents = useMemo(() => {
    return events.filter((ev) => ev.date === peekDate);
  }, [events, peekDate]);

  const listGroups = useMemo(() => {
    const useFilters = FEATURE_DIARY_MINI_LIST || FEATURE_AGENDA_MINI_LIST;
    const filteredTasks = tasks.filter((t) => {
      if (openOnly && t.status === "done") return false;
      if (useFilters) {
        if (listFilter === "scheduled" && !t.scheduledDate) return false;
        if (listFilter === "due" && !t.dueDate) return false;
      }
      return true;
    });

    const overdue: Task[] = [];
    const tasksByDate = new Map<string, Task[]>();
    const eventsByDate = new Map<string, CalendarEvent[]>();

    const showEvents = !useFilters || listFilter === "all";
    if (showEvents) {
      for (const ev of events) {
        if (ev.date < scopeFrom || ev.date > scopeTo) continue;
        const list = eventsByDate.get(ev.date) ?? [];
        list.push(ev);
        eventsByDate.set(ev.date, list);
      }
    }

    for (const task of filteredTasks) {
      if (task.status !== "done" && task.dueDate && task.dueDate < scopeFrom) {
        overdue.push(task);
        continue;
      }
      const primary =
        useFilters && listFilter === "due" && task.dueDate
          ? task.dueDate
          : useFilters && listFilter === "scheduled" && task.scheduledDate
            ? task.scheduledDate
            : taskPrimaryDate(task, scopeFrom);
      if (primary < scopeFrom || primary > scopeTo) continue;
      const list = tasksByDate.get(primary) ?? [];
      list.push(task);
      tasksByDate.set(primary, list);
    }

    const dates = new Set<string>([
      ...tasksByDate.keys(),
      ...eventsByDate.keys(),
    ]);
    const grouped = [...dates]
      .sort((a, b) => a.localeCompare(b))
      .map((date) => ({
        date,
        tasks: (tasksByDate.get(date) ?? []).sort(taskSortCompare),
        events: eventsByDate.get(date) ?? [],
      }))
      .filter((g) => g.tasks.length > 0 || g.events.length > 0);

    const diaryRows = activeScopeDates.map((date) => ({
      date,
      tasks: (tasksByDate.get(date) ?? []).sort(taskSortCompare),
      events: eventsByDate.get(date) ?? [],
    }));

    return {
      overdue: overdue.sort((a, b) =>
        (a.dueDate ?? "").localeCompare(b.dueDate ?? ""),
      ),
      grouped,
      diaryRows,
    };
  }, [tasks, events, scopeFrom, scopeTo, activeScopeDates, openOnly, listFilter]);

  const agendaScrollAnchorDate = useMemo(() => {
    if (FEATURE_DIARY_MINI_LIST) {
      if (activeScopeDates.includes(today)) return today;
      if (activeScopeDates.includes(peekDate)) return peekDate;
      return activeScopeDates[0] ?? null;
    }
    if (listGroups.grouped.length === 0) return null;
    const found = listGroups.grouped.find((g) => g.date >= today);
    return found?.date ?? listGroups.grouped[listGroups.grouped.length - 1]?.date ?? null;
  }, [activeScopeDates, listGroups.grouped, today, peekDate]);

  useEffect(() => {
    if (
      (!FEATURE_DIARY_MINI_LIST && !FEATURE_AGENDA_MINI_LIST) ||
      !open ||
      sheetMode !== "list" ||
      loading ||
      !agendaScrollAnchorDate
    ) {
      return;
    }
    const id = window.requestAnimationFrame(() => {
      todayAnchorRef.current?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, sheetMode, loading, agendaScrollAnchorDate, calScope]);

  async function handleMoveToDate(taskId: string, fromDate: string, targetDate: string) {
    if (saving) return;
    if (fromDate === targetDate) {
      setDragTask(null);
      setDropDateHover(null);
      return;
    }
    setSaving(true);
    setDragTask(null);
    setDropDateHover(null);
    setDropTaskHover(null);
    try {
      const nextDay = await moveTaskDate(taskId, targetDate, {
        fromDate,
        viewDate,
      });
      await reload();
      onTasksMutated(nextDay);
      setToast(`${shortDate(targetDate)}(${weekdayOf(targetDate)})로 옮겼어요`);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "날짜를 옮기지 못했어요.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleReorderWithin(
    date: string,
    list: Task[],
    sourceId: string,
    targetId: string,
  ) {
    if (saving || sourceId === targetId) return;
    const ids = list.map((t) => t.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    if (!moved) return;
    next.splice(toIdx, 0, moved);
    setSaving(true);
    setDragTask(null);
    setDropTaskHover(null);
    try {
      const nextDay = await reorderDayTasks(viewDate || date, next);
      await reload();
      onTasksMutated(nextDay);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "순서를 바꾸지 못했어요.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleDone(task: Task) {
    if (saving) return;
    setSaving(true);
    try {
      const nextStatus = task.status === "done" ? "todo" : "done";
      const nextDay = await patchTask(task.id, nextStatus, viewDate);
      await reload();
      onTasksMutated(nextDay);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "상태를 바꾸지 못했어요.",
      );
    } finally {
      setSaving(false);
    }
  }

  function renderDraggableTaskRow(
    task: Task,
    contextDate: string,
    siblingList: Task[],
  ) {
    const checked = task.status === "done";
    const isDragging = dragTask?.id === task.id;
    const isDropTarget =
      dropTaskHover === task.id && dragTask != null && dragTask.id !== task.id;
    const overdue = Boolean(
      !checked && task.dueDate && task.dueDate < today,
    );
    return (
      <li
        key={`${contextDate}-${task.id}`}
        draggable={!saving}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", task.id);
          setDragTask({ id: task.id, fromDate: contextDate });
        }}
        onDragOver={(e) => {
          if (!dragTask || dragTask.id === task.id) return;
          e.preventDefault();
          e.stopPropagation();
          setDropTaskHover(task.id);
        }}
        onDragLeave={() => {
          if (dropTaskHover === task.id) setDropTaskHover(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!dragTask) return;
          if (dragTask.fromDate === contextDate) {
            void handleReorderWithin(
              contextDate,
              siblingList,
              dragTask.id,
              task.id,
            );
          } else {
            void handleMoveToDate(dragTask.id, dragTask.fromDate, contextDate);
          }
        }}
        onDragEnd={() => {
          setDragTask(null);
          setDropDateHover(null);
          setDropTaskHover(null);
        }}
        className={cn(
          "flex items-center gap-2 rounded-xl bg-white px-2.5 py-2 transition-all",
          isDragging && "opacity-45",
          isDropTarget && "ring-2 ring-[#3182F6]",
          overdue && "bg-[#FFF5F5]",
        )}
      >
        <span
          className="shrink-0 cursor-grab text-[#C4CAD2] active:cursor-grabbing"
          title="드래그해서 다른 날짜로 이동하거나 순서 변경"
          aria-hidden
        >
          <GripVertical className="size-3.5" />
        </span>
        <Checkbox
          checked={checked}
          disabled={saving}
          onCheckedChange={() => void handleToggleDone(task)}
          className="size-4 shrink-0 rounded-[5px] border-[#D1D6DB] data-checked:border-[#3182F6] data-checked:bg-[#3182F6]"
        />
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "truncate text-[13px] font-medium text-[#191F28]",
              checked && "text-[#8B95A1] line-through",
            )}
          >
            {task.title}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
            {task.scheduledDate ? (
              <span className="inline-flex items-center gap-0.5 rounded bg-[#F3EEFF] px-1.5 py-0.5 font-semibold tabular-nums text-[#6E44FF]">
                <Clock className="size-2.5" />
                {shortDate(task.scheduledDate)}
                {task.scheduledTime ? ` ${task.scheduledTime}` : " 일시"}
              </span>
            ) : null}
            {task.dueDate ? (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 font-semibold tabular-nums",
                  overdue
                    ? "bg-[#FFF1F1] text-[#F04452]"
                    : "bg-[#E8F3FF] text-[#1B64DA]",
                )}
              >
                {shortDate(task.dueDate)} 마감{task.time ? ` ${task.time}` : ""}
              </span>
            ) : null}
          </div>
        </div>
      </li>
    );
  }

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
        className="relative z-[1] mx-auto flex max-h-[min(88%,760px)] min-h-0 w-full max-w-[540px] flex-col overflow-hidden rounded-t-[24px] bg-white shadow-[0_-8px_28px_rgba(25,31,40,0.18)]"
        role="dialog"
        aria-modal="true"
        aria-label="미니 캘린더"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-2">
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-[#191F28]">미니 캘린더</p>
            <p className="mt-0.5 text-[11px] text-[#8B95A1]">
              {sheetMode === "list" && FEATURE_DIARY_MINI_LIST
                ? "다이어리처럼 날짜별 할 일을 한눈에 봐요"
                : "할 일을 드래그해 날짜·순서를 옮겨 보세요"}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-xl bg-[#F2F4F6] p-0.5">
              {(
                [
                  { id: "calendar", label: "달력", icon: CalendarDays },
                  { id: "list", label: "리스트", icon: List },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sheetMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSheetMode(tab.id)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1 text-[11px] font-bold transition-colors",
                      active
                        ? "bg-white text-[#191F28] shadow-xs"
                        : "text-[#8B95A1] hover:text-[#4E5968]",
                    )}
                  >
                    <Icon className="size-3" />
                    {tab.label}
                  </button>
                );
              })}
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
        </div>

        {toast ? (
          <div className="mx-4 mb-2 rounded-xl bg-[#E8F3FF] px-3 py-1.5 text-center text-[11px] font-bold text-[#1B64DA]">
            {toast}
          </div>
        ) : null}

        <div className="flex shrink-0 items-center justify-between gap-1.5 px-4 pb-2">
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7 text-[#8B95A1] hover:bg-[#F2F4F6]"
              onClick={() => shiftPeriod(-1)}
              aria-label={isWeekScope ? "이전 주" : "이전 달"}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <p className="px-1 text-[13px] font-bold tabular-nums text-[#191F28]">
              {isWeekScope
                ? weekRangeLabel(weekDates)
                : monthLabel(cursor.year, cursor.month)}
              {loading ? (
                <span className="ml-1.5 text-[11px] font-medium text-[#B0B8C1]">
                  불러오는 중
                </span>
              ) : null}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7 text-[#8B95A1] hover:bg-[#F2F4F6]"
              onClick={() => shiftPeriod(1)}
              aria-label={isWeekScope ? "다음 주" : "다음 달"}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            {!activeScopeDates.includes(today) ? (
              <button
                type="button"
                onClick={jumpToToday}
                className="rounded-lg bg-[#E8F3FF] px-2 py-1 text-[11px] font-bold text-[#1B64DA] hover:bg-[#D7E9FF]"
              >
                오늘
              </button>
            ) : null}
            {FEATURE_CALENDAR_WEEK_VIEW ? (
              <div className="inline-flex rounded-xl bg-[#F2F4F6] p-0.5">
                {(
                  [
                    { id: "month", label: "월" },
                    { id: "week", label: "주" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCalScope(opt.id)}
                    aria-pressed={calScope === opt.id}
                    className={cn(
                      "rounded-[9px] px-2.5 py-0.5 text-[11px] font-bold transition-colors",
                      calScope === opt.id
                        ? "bg-white text-[#191F28] shadow-xs"
                        : "text-[#8B95A1] hover:text-[#4E5968]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {sheetMode === "calendar" ? (
            <>
              {isWeekScope ? (
                <div className="grid grid-cols-7 gap-1">
                  {weekDates.map((date, idx) => {
                    const stat = cellStats.get(date);
                    const hasSched = (stat?.sched ?? 0) > 0;
                    const hasDue = (stat?.due ?? 0) > 0;
                    const hasPlain = (stat?.plain ?? 0) > 0;
                    const totalOpen =
                      (stat?.sched ?? 0) + (stat?.due ?? 0) + (stat?.plain ?? 0);
                    const hasMark = totalOpen > 0;
                    const isPeek = date === peekDate;
                    const isToday = date === today;
                    const isDropHover =
                      dropDateHover === date && dragTask != null;
                    const isSun = idx === 0;
                    const isSat = idx === 6;
                    return (
                      <button
                        key={`wk-${date}`}
                        type="button"
                        onClick={() => onPeekDateChange(date)}
                        onDragOver={(e) => {
                          if (!dragTask) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dropDateHover !== date) setDropDateHover(date);
                        }}
                        onDragLeave={() => {
                          if (dropDateHover === date) setDropDateHover(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (!dragTask) return;
                          void handleMoveToDate(
                            dragTask.id,
                            dragTask.fromDate,
                            date,
                          );
                        }}
                        className={cn(
                          "flex flex-col items-center rounded-2xl px-0.5 py-2 transition-all active:scale-95",
                          isDropHover
                            ? "scale-105 bg-[#3182F6] text-white ring-2 ring-[#3182F6]/40"
                            : isPeek
                              ? "bg-[#3182F6] text-white"
                              : hasMark
                                ? "bg-[#E8F3FF] text-[#1B64DA]"
                                : "bg-[#F7F8FA] text-[#4E5968]",
                          isToday &&
                            !isPeek &&
                            !isDropHover &&
                            "ring-1.5 ring-[#3182F6]",
                        )}
                      >
                        <span
                          className={cn(
                            "text-[10px] font-semibold",
                            isPeek || isDropHover
                              ? "text-white/80"
                              : isSun
                                ? "text-[#F04452]"
                                : isSat
                                  ? "text-[#3182F6]"
                                  : "text-[#8B95A1]",
                          )}
                        >
                          {WEEKDAYS[idx]}
                        </span>
                        <span className="mt-1 text-[14px] font-extrabold leading-none tabular-nums">
                          {Number(date.slice(8))}
                        </span>
                        <span className="mt-1.5 flex h-2 items-center gap-0.5">
                          {hasSched ? (
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                isPeek || isDropHover
                                  ? "bg-white"
                                  : "bg-[#6E44FF]",
                              )}
                            />
                          ) : null}
                          {hasDue ? (
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                isPeek || isDropHover
                                  ? "bg-white"
                                  : "bg-[#3182F6]",
                              )}
                            />
                          ) : null}
                          {!hasSched && !hasDue && hasPlain ? (
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                isPeek || isDropHover
                                  ? "bg-white"
                                  : "bg-[#8B95A1]",
                              )}
                            />
                          ) : null}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 text-[9px] font-bold tabular-nums",
                            isPeek || isDropHover
                              ? "text-white/85"
                              : hasMark
                                ? "text-[#1B64DA]"
                                : "text-transparent",
                          )}
                        >
                          {hasMark ? `${totalOpen}건` : "0"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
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
                        return (
                          <div
                            key={`blank-${index}`}
                            className="h-[clamp(36px,9.5vw,44px)]"
                          />
                        );
                      }
                      const stat = cellStats.get(date);
                      const hasSched = (stat?.sched ?? 0) > 0;
                      const hasDue = (stat?.due ?? 0) > 0;
                      const hasPlain = (stat?.plain ?? 0) > 0;
                      const hasMark = hasSched || hasDue || hasPlain;
                      const isPeek = date === peekDate;
                      const isToday = date === today;
                      const isDropHover =
                        dropDateHover === date && dragTask != null;
                      return (
                        <button
                          key={date}
                          type="button"
                          onClick={() => onPeekDateChange(date)}
                          onDragOver={(e) => {
                            if (!dragTask) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            if (dropDateHover !== date) setDropDateHover(date);
                          }}
                          onDragLeave={() => {
                            if (dropDateHover === date) setDropDateHover(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (!dragTask) return;
                            void handleMoveToDate(
                              dragTask.id,
                              dragTask.fromDate,
                              date,
                            );
                          }}
                          className={cn(
                            "relative flex h-[clamp(36px,9.5vw,44px)] flex-col items-center justify-center rounded-xl text-[12px] font-semibold transition-all active:scale-95",
                            isDropHover
                              ? "scale-105 bg-[#3182F6] text-white ring-2 ring-[#3182F6]/40"
                              : isPeek
                                ? "bg-[#3182F6] text-white"
                                : hasMark
                                  ? "bg-[#E8F3FF] text-[#1B64DA]"
                                  : "bg-[#F7F8FA] text-[#4E5968]",
                            isToday &&
                              !isPeek &&
                              !isDropHover &&
                              "ring-1 ring-[#3182F6]",
                          )}
                        >
                          <span className="leading-none">
                            {Number(date.slice(8))}
                          </span>
                          {hasMark ? (
                            <span
                              className="mt-1 flex items-center gap-0.5"
                              aria-hidden
                            >
                              {hasSched ? (
                                <span
                                  className={cn(
                                    "size-1 rounded-full",
                                    isPeek || isDropHover
                                      ? "bg-white"
                                      : "bg-[#6E44FF]",
                                  )}
                                />
                              ) : null}
                              {hasDue ? (
                                <span
                                  className={cn(
                                    "size-1 rounded-full",
                                    isPeek || isDropHover
                                      ? "bg-white"
                                      : "bg-[#3182F6]",
                                  )}
                                />
                              ) : null}
                              {!hasSched && !hasDue && hasPlain ? (
                                <span
                                  className={cn(
                                    "size-1 rounded-full",
                                    isPeek || isDropHover
                                      ? "bg-white"
                                      : "bg-[#8B95A1]",
                                  )}
                                />
                              ) : null}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="mt-2 flex items-center justify-end gap-2.5 text-[10px] text-[#8B95A1]">
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-[#6E44FF]" /> 일시
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-[#3182F6]" /> 마감
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-[#8B95A1]" /> 할 일
                </span>
              </div>

              <div className="mt-2.5 space-y-3 rounded-2xl bg-[#F7F8FA] px-3 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-bold text-[#191F28]">
                    {shortDate(peekDate)} ({weekdayOf(peekDate)})
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-medium text-[#8B95A1]">
                      드래그로 날짜 이동
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickAddOpen((v) => !v)}
                      aria-expanded={quickAddOpen}
                      className={cn(
                        "inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors",
                        quickAddOpen
                          ? "bg-[#191F28] text-white"
                          : "bg-[#E8F3FF] text-[#1B64DA] hover:bg-[#D7E9FF]",
                      )}
                    >
                      <Plus className="size-3" />
                      추가
                    </button>
                  </div>
                </div>

                {quickAddOpen ? (
                  <form
                    className="space-y-1.5 rounded-xl bg-white p-2 ring-1 ring-[#3182F6]/20"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (quickShortcutMatch) {
                        applyQuickShortcut();
                        return;
                      }
                      void handleQuickAdd();
                    }}
                  >
                    {quickShortcutMatch ? (
                      <button
                        type="button"
                        onClick={applyQuickShortcut}
                        className="flex w-full items-center gap-1.5 rounded-lg bg-[#EBF4FF] px-2 py-1 text-left text-[11px]"
                      >
                        <span className="rounded bg-white px-1 py-0.5 text-[9px] font-bold text-[#3182F6]">
                          단축어
                        </span>
                        <span className="truncate font-semibold text-[#191F28]">
                          {quickShortcutMatch.shortcut.replacement}
                        </span>
                        <span className="ml-auto text-[10px] font-semibold text-[#3182F6]">
                          Enter
                        </span>
                      </button>
                    ) : null}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (quickModeSched) {
                            setQuickModeSched(false);
                            if (!quickModeDue) setQuickTime("");
                          } else {
                            setQuickModeSched(true);
                          }
                        }}
                        aria-pressed={quickModeSched}
                        title="일시(회의·교육) 토글"
                        className={cn(
                          "grid size-8 shrink-0 place-items-center rounded-lg transition-colors",
                          quickModeSched
                            ? "bg-[#6E44FF] text-white"
                            : "bg-[#F2F4F6] text-[#8B95A1]",
                        )}
                      >
                        <Clock className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (quickModeDue) {
                            setQuickModeDue(false);
                            if (!quickModeSched) setQuickTime("");
                          } else {
                            setQuickModeDue(true);
                          }
                        }}
                        aria-pressed={quickModeDue}
                        title="마감일 토글"
                        className={cn(
                          "grid size-8 shrink-0 place-items-center rounded-lg transition-colors",
                          quickModeDue
                            ? "bg-[#3182F6] text-white"
                            : "bg-[#F2F4F6] text-[#8B95A1]",
                        )}
                      >
                        <Flag className="size-3.5" />
                      </button>
                      <Input
                        autoFocus
                        value={quickTitle}
                        onChange={(e) => {
                          setQuickTitle(e.target.value);
                          setDismissedShortcutKey(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Tab" && quickShortcutMatch) {
                            e.preventDefault();
                            applyQuickShortcut();
                          }
                        }}
                        placeholder={`${shortDate(peekDate)} 업무 입력`}
                        className="h-8 min-w-0 flex-1 rounded-lg border-0 bg-[#F2F4F6] px-2.5 text-[12px] shadow-none"
                      />
                      <Button
                        type="submit"
                        size="icon-xs"
                        disabled={saving}
                        className="size-8 shrink-0 rounded-lg bg-[#3182F6] text-white hover:bg-[#1B64DA]"
                        aria-label="등록"
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                    {quickModeSched || quickModeDue ? (
                      <div className="flex items-center gap-1.5 px-0.5 text-[11px]">
                        <span className="font-semibold text-[#6B7684]">
                          {quickModeSched && quickModeDue
                            ? "일시·마감 시각"
                            : quickModeSched
                              ? "일시 시각"
                              : "마감 시각"}
                        </span>
                        <Input
                          type="time"
                          value={quickTime}
                          onChange={(e) => setQuickTime(e.target.value)}
                          step={60}
                          className="h-7 w-[6.5rem] rounded-lg border-0 bg-[#F2F4F6] px-2 text-[11px] tabular-nums shadow-none"
                        />
                      </div>
                    ) : null}
                  </form>
                ) : null}

                <div>
                  <p className="text-[10px] font-bold tracking-wide text-[#8B95A1]">
                    이날 할 일 · 일시 · 마감 ({peekTasks.length})
                  </p>
                  {peekTasks.length === 0 ? (
                    <p className="mt-1.5 rounded-xl bg-white px-3 py-2.5 text-[12px] text-[#B0B8C1]">
                      등록된 업무가 없어요
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {peekTasks.map((task) =>
                        renderDraggableTaskRow(task, peekDate, peekTasks),
                      )}
                    </ul>
                  )}
                </div>

                {overdueBeforePeek.length > 0 ? (
                  <div>
                    <p className="text-[10px] font-bold tracking-wide text-[#F04452]">
                      이전 미완료 마감 ({overdueBeforePeek.length})
                    </p>
                    <ul className="mt-1.5 space-y-1.5">
                      {overdueBeforePeek.map((task) =>
                        renderDraggableTaskRow(
                          task,
                          task.dueDate ?? peekDate,
                          overdueBeforePeek,
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}

                <div>
                  <p className="text-[10px] font-bold tracking-wide text-[#8B95A1]">
                    이날 근무 · 일정
                  </p>
                  {peekEvents.length === 0 ? (
                    <p className="mt-1 text-[12px] text-[#B0B8C1]">일정 없어요</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1">
                      {peekEvents.map((event) => (
                        <li
                          key={event.id}
                          className="truncate rounded-xl bg-white px-3 py-2 text-[12px] font-medium text-[#191F28]"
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
            </>
          ) : FEATURE_DIARY_MINI_LIST ? (
            /* 다이어리 스타일 리스트: 왼쪽 날짜 쭉 나열 + 오른쪽 할 일·일정 블럭 (드래그 이동 제거) */
            <div className="space-y-2.5">
              {/* 1줄 빠른 필터 바 */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[#F2F4F6] p-0.5">
                  {(
                    [
                      { id: "all", label: "전체" },
                      { id: "scheduled", label: "일시" },
                      { id: "due", label: "마감" },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setListFilter(chip.id)}
                      className={cn(
                        "rounded-[9px] px-2.5 py-1 text-[11px] font-bold transition-colors",
                        listFilter === chip.id
                          ? "bg-white text-[#191F28] shadow-xs"
                          : "text-[#8B95A1] hover:text-[#4E5968]",
                      )}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setOpenOnly((v) => !v)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    openOnly
                      ? "bg-[#E8F3FF] text-[#1B64DA]"
                      : "bg-[#F2F4F6] text-[#6B7684]",
                  )}
                >
                  {openOnly ? "미완료만" : "완료 포함"}
                </button>
              </div>

              {/* 지난 마감 1줄 접이식 배너 (드래그 없음) */}
              {listGroups.overdue.length > 0 ? (
                <div className="rounded-xl bg-[#FFF5F5] px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setOverdueExpanded((v) => !v)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="text-[11px] font-bold text-[#F04452]">
                      지난 미완료 마감 {listGroups.overdue.length}건
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 text-[#F04452] transition-transform",
                        overdueExpanded && "rotate-180",
                      )}
                    />
                  </button>
                  {overdueExpanded ? (
                    <div className="mt-2 space-y-1.5">
                      {listGroups.overdue.map((task) => {
                        const checked = task.status === "done";
                        return (
                          <div
                            key={`ov-${task.id}`}
                            className="flex items-center gap-2 rounded-xl border border-[#FFD9DD] bg-white px-2.5 py-2"
                          >
                            <Checkbox
                              checked={checked}
                              disabled={saving}
                              onCheckedChange={() =>
                                void handleToggleDone(task)
                              }
                              className="size-4 shrink-0 rounded-[5px] border-[#D1D6DB] data-checked:border-[#3182F6] data-checked:bg-[#3182F6]"
                            />
                            <span
                              className={cn(
                                "min-w-0 flex-1 truncate text-[12.5px] font-medium text-[#191F28]",
                                checked && "text-[#8B95A1] line-through",
                              )}
                            >
                              {task.title}
                            </span>
                            {task.dueDate ? (
                              <span className="shrink-0 rounded-md bg-[#FFF1F1] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#F04452]">
                                {shortDate(task.dueDate)} 마감
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* 다이어리 본문: 왼편 날짜 쭉 나열 + 오른편 할 일 블럭 */}
              <div className="overflow-hidden rounded-2xl border border-[#EEF0F3] bg-white divide-y divide-[#F2F4F6]">
                {listGroups.diaryRows.map((row) => {
                  const isToday = row.date === today;
                  const isAnchor = row.date === agendaScrollAnchorDate;
                  const dayNum = Number(row.date.slice(8));
                  const monthNum = Number(row.date.slice(5, 7));
                  const wLabel = weekdayOf(row.date);
                  const isSun = wLabel === "일";
                  const isSat = wLabel === "토";
                  const hasAny = row.tasks.length > 0 || row.events.length > 0;
                  const showMonthTag =
                    isWeekScope &&
                    (dayNum === 1 || row.date === listGroups.diaryRows[0]?.date);

                  return (
                    <div
                      key={`diary-${row.date}`}
                      ref={isAnchor ? todayAnchorRef : undefined}
                      className={cn(
                        "flex items-stretch transition-colors",
                        isToday && "bg-[#F7FAFF]",
                      )}
                    >
                      {/* 왼편 날짜 레일 */}
                      <button
                        type="button"
                        onClick={() => {
                          onPeekDateChange(row.date);
                          setSheetMode("calendar");
                        }}
                        title="달력에서 이날 보기"
                        className={cn(
                          "flex w-12 shrink-0 flex-col items-center justify-start border-r border-[#F2F4F6] py-2 text-center transition-colors hover:bg-[#F7F8FA]",
                          isToday && "border-r-[#DCEBFF]",
                        )}
                      >
                        {showMonthTag ? (
                          <span className="mb-0.5 text-[9px] font-bold text-[#8B95A1]">
                            {monthNum}월
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "grid size-6 place-items-center rounded-full text-[12px] font-extrabold tabular-nums",
                            isToday
                              ? "bg-[#3182F6] text-white"
                              : !hasAny
                                ? isSun
                                  ? "text-[#F04452]/65"
                                  : isSat
                                    ? "text-[#3182F6]/65"
                                    : "text-[#8B95A1]"
                                : isSun
                                  ? "text-[#F04452]"
                                  : isSat
                                    ? "text-[#3182F6]"
                                    : "text-[#191F28]",
                          )}
                        >
                          {dayNum}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 text-[9.5px] font-semibold",
                            isToday
                              ? "text-[#3182F6]"
                              : isSun
                                ? "text-[#F04452]/70"
                                : isSat
                                  ? "text-[#3182F6]/70"
                                  : "text-[#B0B8C1]",
                          )}
                        >
                          {isToday ? "오늘" : wLabel}
                        </span>
                      </button>

                      {/* 오른편 할 일·일정 블럭 영역 */}
                      <div className="min-w-0 flex-1 px-2.5 py-2">
                        {!hasAny ? (
                          <div className="flex min-h-[28px] items-center justify-between gap-2">
                            <div className="h-px flex-1 border-b border-dashed border-[#EEF0F3]" />
                            <button
                              type="button"
                              onClick={() => {
                                onPeekDateChange(row.date);
                                setSheetMode("calendar");
                                setQuickAddOpen(true);
                              }}
                              aria-label={`${shortDate(row.date)} 할 일 추가`}
                              className="grid size-5 shrink-0 place-items-center rounded-md text-[#C4CAD2] transition-colors hover:bg-[#F2F4F6] hover:text-[#4E5968]"
                            >
                              <Plus className="size-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {row.tasks.map((task) => {
                              const checked = task.status === "done";
                              const overdue = Boolean(
                                !checked && task.dueDate && task.dueDate < today,
                              );
                              const schedAtDate =
                                task.scheduledDate === row.date;
                              const dueAtDate = task.dueDate === row.date;
                              const blockTone = checked
                                ? "border-[#EFEFF2] bg-[#FAFAFB] opacity-65"
                                : overdue
                                  ? "border-[#FFD9DD] bg-[#FFF5F5]"
                                  : schedAtDate
                                    ? "border-[#E6DCFF] bg-[#F7F4FF]"
                                    : dueAtDate
                                      ? "border-[#D6E8FF] bg-[#F2F8FF]"
                                      : "border-[#ECEFF3] bg-[#F7F8FA]";
                              return (
                                <div
                                  key={`diary-t-${row.date}-${task.id}`}
                                  className={cn(
                                    "flex items-start gap-2 rounded-xl border px-2.5 py-2 transition-colors",
                                    blockTone,
                                  )}
                                >
                                  <Checkbox
                                    checked={checked}
                                    disabled={saving}
                                    onCheckedChange={() =>
                                      void handleToggleDone(task)
                                    }
                                    className="mt-0.5 size-4 shrink-0 rounded-[5px] border-[#D1D6DB] bg-white data-checked:border-[#3182F6] data-checked:bg-[#3182F6]"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={cn(
                                        "break-words text-[12.5px] font-medium leading-snug text-[#191F28]",
                                        checked &&
                                          "text-[#8B95A1] line-through",
                                      )}
                                    >
                                      {task.title}
                                    </p>
                                    {schedAtDate || dueAtDate ? (
                                      <div className="mt-1 flex flex-wrap items-center gap-1">
                                        {schedAtDate ? (
                                          <span className="inline-flex items-center gap-0.5 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#6E44FF]">
                                            <Clock className="size-2.5" />
                                            {task.scheduledTime || "일시"}
                                          </span>
                                        ) : null}
                                        {dueAtDate ? (
                                          <span
                                            className={cn(
                                              "rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                                              overdue
                                                ? "text-[#F04452]"
                                                : "text-[#1B64DA]",
                                            )}
                                          >
                                            {task.time
                                              ? `~${task.time} 마감`
                                              : "마감"}
                                          </span>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            })}

                            {row.events.map((ev) => (
                              <div
                                key={`diary-ev-${ev.id}`}
                                className="flex items-center gap-1.5 rounded-lg bg-[#EFF2F6] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#4E5968]"
                              >
                                <span className="size-1.5 shrink-0 rounded-full bg-[#3182F6]" />
                                {ev.startTime ? (
                                  <span className="shrink-0 tabular-nums text-[#8B95A1]">
                                    {formatHm(ev.startTime)}
                                  </span>
                                ) : null}
                                <span className="truncate">
                                  {eventLabel(ev)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : FEATURE_AGENDA_MINI_LIST ? (
            /* 안 A: 아젠다·타임라인형 + 빠른 필터(전체/일시/마감) */
            <div className="space-y-2.5">
              {/* 1줄 빠른 필터 바 */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[#F2F4F6] p-0.5">
                  {(
                    [
                      { id: "all", label: "전체" },
                      { id: "scheduled", label: "일시" },
                      { id: "due", label: "마감" },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setListFilter(chip.id)}
                      className={cn(
                        "rounded-[9px] px-2.5 py-1 text-[11px] font-bold transition-colors",
                        listFilter === chip.id
                          ? "bg-white text-[#191F28] shadow-xs"
                          : "text-[#8B95A1] hover:text-[#4E5968]",
                      )}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setOpenOnly((v) => !v)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    openOnly
                      ? "bg-[#E8F3FF] text-[#1B64DA]"
                      : "bg-[#F2F4F6] text-[#6B7684]",
                  )}
                >
                  {openOnly ? "미완료만" : "완료 포함"}
                </button>
              </div>

              {/* 드래그 중일 때만 나타나는 날짜 드롭 바 */}
              {dragTask ? (
                <div className="rounded-xl bg-[#EBF4FF] px-2.5 py-2">
                  <p className="mb-1 text-[10px] font-bold text-[#1B64DA]">
                    원하는 날짜에 놓으면 이동해요
                  </p>
                  <div className="flex gap-1 overflow-x-auto pb-0.5">
                    {monthDates.map((date) => {
                      const isHover = dropDateHover === date;
                      return (
                        <div
                          key={`drop-${date}`}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            if (dropDateHover !== date) setDropDateHover(date);
                          }}
                          onDragLeave={() => {
                            if (dropDateHover === date) setDropDateHover(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleMoveToDate(
                              dragTask.id,
                              dragTask.fromDate,
                              date,
                            );
                          }}
                          className={cn(
                            "flex shrink-0 flex-col items-center rounded-lg px-2 py-1 text-[10px] font-bold transition-all",
                            isHover
                              ? "scale-105 bg-[#3182F6] text-white"
                              : "bg-white text-[#4E5968]",
                          )}
                        >
                          <span className="text-[9px] opacity-70">
                            {weekdayOf(date)}
                          </span>
                          <span className="tabular-nums">
                            {Number(date.slice(8))}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* 지난 마감 1줄 접이식 배너 */}
              {listGroups.overdue.length > 0 ? (
                <div className="rounded-xl bg-[#FFF5F5] px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setOverdueExpanded((v) => !v)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="text-[11px] font-bold text-[#F04452]">
                      지난 미완료 마감 {listGroups.overdue.length}건
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 text-[#F04452] transition-transform",
                        overdueExpanded && "rotate-180",
                      )}
                    />
                  </button>
                  {overdueExpanded ? (
                    <ul className="mt-2 space-y-1">
                      {listGroups.overdue.map((task) =>
                        renderDraggableTaskRow(
                          task,
                          task.dueDate ?? from,
                          listGroups.overdue,
                        ),
                      )}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {/* 아젠다 타임라인 본문 */}
              {listGroups.grouped.length === 0 ? (
                <div className="rounded-2xl bg-[#F7F8FA] px-4 py-10 text-center">
                  <p className="text-[13px] font-semibold text-[#191F28]">
                    표시할 업무·일정이 없어요
                  </p>
                  <p className="mt-1 text-[11px] text-[#8B95A1]">
                    달력 탭에서 `+ 추가`로 바로 등록할 수 있어요.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#F2F4F6]">
                  {listGroups.grouped.map((group) => {
                    const isHover =
                      dropDateHover === group.date && dragTask != null;
                    const isToday = group.date === today;
                    const isAnchor = group.date === agendaScrollAnchorDate;
                    const dayNum = Number(group.date.slice(8));
                    const wLabel = weekdayOf(group.date);
                    const isSun = wLabel === "일";
                    const isSat = wLabel === "토";
                    return (
                      <div
                        key={`ag-${group.date}`}
                        ref={isAnchor ? todayAnchorRef : undefined}
                        onDragOver={(e) => {
                          if (!dragTask) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dropDateHover !== group.date) {
                            setDropDateHover(group.date);
                          }
                        }}
                        onDragLeave={() => {
                          if (dropDateHover === group.date) {
                            setDropDateHover(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (!dragTask) return;
                          void handleMoveToDate(
                            dragTask.id,
                            dragTask.fromDate,
                            group.date,
                          );
                        }}
                        className={cn(
                          "flex items-start gap-2.5 py-2.5 transition-colors",
                          isHover && "rounded-xl bg-[#EBF4FF] px-1.5",
                        )}
                      >
                        {/* 왼쪽 날짜 컬럼 */}
                        <button
                          type="button"
                          onClick={() => {
                            onPeekDateChange(group.date);
                            setSheetMode("calendar");
                          }}
                          title="달력에서 이날 보기"
                          className="flex w-10 shrink-0 flex-col items-center pt-0.5 text-center"
                        >
                          <span
                            className={cn(
                              "grid size-7 place-items-center rounded-full text-[13px] font-extrabold tabular-nums",
                              isToday
                                ? "bg-[#3182F6] text-white"
                                : isSun
                                  ? "text-[#F04452]"
                                  : isSat
                                    ? "text-[#3182F6]"
                                    : "text-[#191F28]",
                            )}
                          >
                            {dayNum}
                          </span>
                          <span
                            className={cn(
                              "mt-0.5 text-[10px] font-semibold",
                              isToday ? "text-[#3182F6]" : "text-[#8B95A1]",
                            )}
                          >
                            {isToday ? "오늘" : wLabel}
                          </span>
                        </button>

                        {/* 오른쪽 깔끔한 1줄 행 리스트 */}
                        <div className="min-w-0 flex-1 space-y-1">
                          {group.tasks.map((task) => {
                            const checked = task.status === "done";
                            const isDragging = dragTask?.id === task.id;
                            const isDropTarget =
                              dropTaskHover === task.id &&
                              dragTask != null &&
                              dragTask.id !== task.id;
                            const overdue = Boolean(
                              !checked && task.dueDate && task.dueDate < today,
                            );
                            const schedAtThisDate =
                              task.scheduledDate === group.date;
                            const dueAtThisDate = task.dueDate === group.date;
                            return (
                              <div
                                key={`ag-t-${group.date}-${task.id}`}
                                draggable={!saving}
                                onDragStart={(e) => {
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData("text/plain", task.id);
                                  setDragTask({
                                    id: task.id,
                                    fromDate: group.date,
                                  });
                                }}
                                onDragOver={(e) => {
                                  if (!dragTask || dragTask.id === task.id)
                                    return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setDropTaskHover(task.id);
                                }}
                                onDragLeave={() => {
                                  if (dropTaskHover === task.id)
                                    setDropTaskHover(null);
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (!dragTask) return;
                                  if (dragTask.fromDate === group.date) {
                                    void handleReorderWithin(
                                      group.date,
                                      group.tasks,
                                      dragTask.id,
                                      task.id,
                                    );
                                  } else {
                                    void handleMoveToDate(
                                      dragTask.id,
                                      dragTask.fromDate,
                                      group.date,
                                    );
                                  }
                                }}
                                onDragEnd={() => {
                                  setDragTask(null);
                                  setDropDateHover(null);
                                  setDropTaskHover(null);
                                }}
                                className={cn(
                                  "group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-[#F7F8FA]",
                                  isDragging && "opacity-45",
                                  isDropTarget && "ring-2 ring-[#3182F6]",
                                  overdue && "bg-[#FFF5F5]/80",
                                )}
                              >
                                <span
                                  className="shrink-0 cursor-grab text-[#D1D6DB] opacity-60 group-hover:opacity-100 active:cursor-grabbing"
                                  aria-hidden
                                >
                                  <GripVertical className="size-3" />
                                </span>
                                <Checkbox
                                  checked={checked}
                                  disabled={saving}
                                  onCheckedChange={() =>
                                    void handleToggleDone(task)
                                  }
                                  className="size-4 shrink-0 rounded-[5px] border-[#D1D6DB] data-checked:border-[#3182F6] data-checked:bg-[#3182F6]"
                                />
                                <span
                                  className={cn(
                                    "min-w-0 flex-1 truncate text-[13px] font-medium text-[#191F28]",
                                    checked && "text-[#8B95A1] line-through",
                                  )}
                                >
                                  {task.title}
                                </span>
                                <div className="flex shrink-0 items-center gap-1">
                                  {schedAtThisDate ? (
                                    <span className="rounded bg-[#F3EEFF] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#6E44FF]">
                                      {task.scheduledTime || "일시"}
                                    </span>
                                  ) : null}
                                  {dueAtThisDate ? (
                                    <span
                                      className={cn(
                                        "rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                                        overdue
                                          ? "bg-[#FFF1F1] text-[#F04452]"
                                          : "bg-[#E8F3FF] text-[#1B64DA]",
                                      )}
                                    >
                                      {task.time ? `~${task.time}` : "마감"}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}

                          {group.events.map((ev) => (
                            <div
                              key={`ag-ev-${ev.id}`}
                              className="flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium text-[#6B7684]"
                            >
                              <span className="size-1.5 shrink-0 rounded-full bg-[#3182F6]" />
                              {ev.startTime ? (
                                <span className="shrink-0 tabular-nums text-[#8B95A1]">
                                  {formatHm(ev.startTime)}
                                </span>
                              ) : null}
                              <span className="truncate">{eventLabel(ev)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* 리스트 뷰 상단: 어느 날짜로든 바로 드래그 드롭할 수 있는 날짜 띠 + 필터 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#8B95A1]">
                    {dragTask
                      ? "아래 날짜 칩이나 그룹에 놓으면 옮겨져요"
                      : "날짜 칩으로 드래그해 옮길 수 있어요"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenOnly((v) => !v)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                      openOnly
                        ? "bg-[#E8F3FF] text-[#1B64DA]"
                        : "bg-[#F2F4F6] text-[#6B7684]",
                    )}
                  >
                    {openOnly ? "미완료만" : "전체 보기"}
                  </button>
                </div>

                <div className="flex gap-1 overflow-x-auto pb-1">
                  {monthDates.map((date) => {
                    const isHover = dropDateHover === date && dragTask != null;
                    const isToday = date === today;
                    const stat = cellStats.get(date);
                    const hasItems =
                      (stat?.sched ?? 0) +
                        (stat?.due ?? 0) +
                        (stat?.plain ?? 0) >
                      0;
                    return (
                      <button
                        key={`strip-${date}`}
                        type="button"
                        onClick={() => onPeekDateChange(date)}
                        onDragOver={(e) => {
                          if (!dragTask) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dropDateHover !== date) setDropDateHover(date);
                        }}
                        onDragLeave={() => {
                          if (dropDateHover === date) setDropDateHover(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (!dragTask) return;
                          void handleMoveToDate(
                            dragTask.id,
                            dragTask.fromDate,
                            date,
                          );
                        }}
                        className={cn(
                          "flex shrink-0 flex-col items-center rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-all",
                          isHover
                            ? "scale-105 bg-[#3182F6] text-white ring-2 ring-[#3182F6]/40"
                            : isToday
                              ? "bg-[#E8F3FF] text-[#1B64DA]"
                              : hasItems
                                ? "bg-[#F2F4F6] text-[#191F28]"
                                : "bg-[#F9FAFB] text-[#8B95A1]",
                        )}
                      >
                        <span className="text-[9px] opacity-75">
                          {weekdayOf(date)}
                        </span>
                        <span className="tabular-nums">
                          {Number(date.slice(8))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {listGroups.overdue.length > 0 ? (
                <div className="rounded-2xl bg-[#FFF5F5] p-3">
                  <p className="mb-1.5 text-[11px] font-bold text-[#F04452]">
                    지난 미완료 마감 ({listGroups.overdue.length})
                  </p>
                  <ul className="space-y-1.5">
                    {listGroups.overdue.map((task) =>
                      renderDraggableTaskRow(
                        task,
                        task.dueDate ?? from,
                        listGroups.overdue,
                      ),
                    )}
                  </ul>
                </div>
              ) : null}

              {listGroups.grouped.length === 0 ? (
                <div className="rounded-2xl bg-[#F7F8FA] px-4 py-8 text-center">
                  <p className="text-[13px] font-semibold text-[#191F28]">
                    이번 달에 등록된 업무·일정이 없어요
                  </p>
                  <p className="mt-1 text-[11px] text-[#8B95A1]">
                    오늘 탭에서 일시나 마감일을 등록하면 여기에서 모아 볼 수 있어요.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {listGroups.grouped.map((group) => {
                    const isHover =
                      dropDateHover === group.date && dragTask != null;
                    const isToday = group.date === today;
                    return (
                      <div
                        key={`grp-${group.date}`}
                        onDragOver={(e) => {
                          if (!dragTask) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dropDateHover !== group.date) {
                            setDropDateHover(group.date);
                          }
                        }}
                        onDragLeave={() => {
                          if (dropDateHover === group.date) {
                            setDropDateHover(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (!dragTask) return;
                          void handleMoveToDate(
                            dragTask.id,
                            dragTask.fromDate,
                            group.date,
                          );
                        }}
                        className={cn(
                          "rounded-2xl bg-[#F7F8FA] p-3 transition-all",
                          isHover && "bg-[#E8F3FF] ring-2 ring-[#3182F6]",
                        )}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span
                            className={cn(
                              "text-[12px] font-bold tabular-nums",
                              isToday ? "text-[#3182F6]" : "text-[#191F28]",
                            )}
                          >
                            {shortDate(group.date)} ({weekdayOf(group.date)})
                            {isToday ? " · 오늘" : ""}
                          </span>
                          <span className="text-[10px] font-medium text-[#8B95A1]">
                            {group.tasks.length > 0
                              ? `업무 ${group.tasks.length}`
                              : ""}
                            {group.tasks.length > 0 && group.events.length > 0
                              ? " · "
                              : ""}
                            {group.events.length > 0
                              ? `일정 ${group.events.length}`
                              : ""}
                          </span>
                        </div>

                        {group.tasks.length > 0 ? (
                          <ul className="space-y-1.5">
                            {group.tasks.map((task) =>
                              renderDraggableTaskRow(
                                task,
                                group.date,
                                group.tasks,
                              ),
                            )}
                          </ul>
                        ) : null}

                        {group.events.length > 0 ? (
                          <ul
                            className={cn(
                              "space-y-1",
                              group.tasks.length > 0 && "mt-2",
                            )}
                          >
                            {group.events.map((ev) => (
                              <li
                                key={`ev-${ev.id}`}
                                className="flex items-center gap-1.5 rounded-xl bg-white/80 px-2.5 py-1.5 text-[11px] font-medium text-[#4E5968]"
                              >
                                <span className="size-1.5 shrink-0 rounded-full bg-[#3182F6]" />
                                {ev.startTime ? (
                                  <span className="shrink-0 tabular-nums text-[#8B95A1]">
                                    {formatHm(ev.startTime)}
                                  </span>
                                ) : null}
                                <span className="truncate">
                                  {eventLabel(ev)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <ConflictAlertDialog
        message={conflictAlert}
        onClose={() => setConflictAlert(null)}
      />
    </div>
  );
}
