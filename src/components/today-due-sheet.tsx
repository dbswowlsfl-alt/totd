"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  GripVertical,
  List,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { ConflictAlertDialog } from "@/components/conflict-alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchEvents,
  fetchTasksInRange,
  moveTaskDate,
  patchTask,
  postDay,
  reorderDayTasks,
  updateTaskDetails,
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
  type TaskPriority,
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

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
};

function formatTaskSchedTime(task: Task): string {
  if (!task.scheduledTime) return "";
  return task.scheduledEndTime
    ? `${task.scheduledTime}~${task.scheduledEndTime}`
    : task.scheduledTime;
}

function taskSortCompare(a: Task, b: Task): number {
  const doneDiff = (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0);
  if (doneDiff !== 0) return doneDiff;
  if (a.status !== "done") {
    const pinnedDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinnedDiff !== 0) return pinnedDiff;
    const prioDiff =
      PRIORITY_RANK[a.priority ?? "normal"] -
      PRIORITY_RANK[b.priority ?? "normal"];
    if (prioDiff !== 0) return prioDiff;
  }
  const timeA = a.scheduledTime || a.time || "99:99";
  const timeB = b.scheduledTime || b.time || "99:99";
  if (timeA !== timeB) return timeA.localeCompare(timeB);
  const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (orderDiff !== 0) return orderDiff;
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
  const [quickEndTime, setQuickEndTime] = useState("");
  const [shortcuts, setShortcuts] = useState<InputShortcut[]>([]);
  const [dismissedShortcutKey, setDismissedShortcutKey] = useState<
    string | null
  >(null);
  const [conflictAlert, setConflictAlert] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editScheduledDate, setEditScheduledDate] = useState("");
  const [editScheduledTime, setEditScheduledTime] = useState("");
  const [editScheduledEndTime, setEditScheduledEndTime] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editDueTime, setEditDueTime] = useState("");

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
      const targetSchedEndTime =
        quickModeSched && quickTime ? quickEndTime : "";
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
        scheduledEndTime: targetSchedEndTime,
      });
      if (targetSchedDate) {
        const msg = taskScheduleConflict(targetSchedDate, targetSchedTime, {
          scheduledEndTime: targetSchedEndTime,
          dayEvents: events.filter((e) => e.date === targetSchedDate),
          existingTasks: tasks,
        });
        if (msg) setConflictAlert(msg);
      }
      setQuickTitle("");
      setQuickTime("");
      setQuickEndTime("");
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

  function startEditTask(task: Task) {
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditScheduledDate(task.scheduledDate ?? "");
    setEditScheduledTime(task.scheduledTime ?? "");
    setEditScheduledEndTime(task.scheduledEndTime ?? "");
    setEditDueDate(task.dueDate ?? "");
    setEditDueTime(task.time ?? "");
  }

  function cancelEditTask() {
    setEditingTaskId(null);
    setEditTitle("");
    setEditScheduledDate("");
    setEditScheduledTime("");
    setEditScheduledEndTime("");
    setEditDueDate("");
    setEditDueTime("");
  }

  async function saveEditTask(task: Task) {
    const trimmed = editTitle.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const nextDay = await updateTaskDetails(
        task.id,
        {
          title: trimmed,
          scheduledDate: editScheduledDate || null,
          scheduledTime: editScheduledDate ? editScheduledTime : "",
          scheduledEndTime:
            editScheduledDate && editScheduledTime ? editScheduledEndTime : "",
          dueDate: editDueDate || null,
          time: editDueDate ? editDueTime : "",
        },
        viewDate || peekDate,
      );
      if (editScheduledDate) {
        const msg = taskScheduleConflict(editScheduledDate, editScheduledTime, {
          scheduledEndTime: editScheduledEndTime,
          ignoreTaskId: task.id,
          dayEvents: events.filter((e) => e.date === editScheduledDate),
          existingTasks: tasks,
        });
        if (msg) setConflictAlert(msg);
      }
      cancelEditTask();
      await reload();
      onTasksMutated(nextDay);
      setToast("할 일을 수정했어요");
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "할 일을 수정하지 못했어요.",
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
    const isEditing = editingTaskId === task.id;
    const isDragging = dragTask?.id === task.id;
    const isDropTarget =
      dropTaskHover === task.id && dragTask != null && dragTask.id !== task.id;
    const overdue = Boolean(
      !checked && task.dueDate && task.dueDate < today,
    );
    const hasSched = Boolean(task.scheduledDate);
    const hasDue = Boolean(task.dueDate);
    const rowTone = checked
      ? "bg-[var(--totd-gray-100)]/85 text-[var(--totd-muted)] hover:bg-[var(--totd-gray-100)] dark:bg-white/[0.04]"
      : overdue
        ? "bg-[var(--totd-soft)] hover:bg-[var(--totd-accent-soft)] dark:bg-[var(--totd-accent)]/18"
        : hasSched
          ? "bg-[var(--totd-accent-soft)] hover:bg-[var(--totd-accent-soft)] dark:bg-[var(--totd-accent)]/16"
          : hasDue
            ? "bg-[var(--totd-soft)] hover:bg-[var(--totd-soft)] dark:bg-[var(--totd-accent)]/14"
            : "bg-[var(--totd-good-soft)] hover:bg-[var(--totd-good-soft-2)]";
    const accentDot = checked
      ? "bg-[var(--totd-gray-400)]"
      : overdue
        ? "bg-[var(--totd-accent)]"
        : hasSched
          ? "bg-[var(--totd-accent)]/80"
          : hasDue
            ? "bg-[var(--totd-accent)]"
            : "bg-[var(--totd-good-ink)]";

    if (isEditing) {
      return (
        <li
          key={`${contextDate}-${task.id}`}
          ref={(node) => {
            node?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}
          className="space-y-1 rounded-[8px] bg-[var(--totd-accent-wash-2)] px-2 py-2"
        >
          <div className="flex items-center gap-1">
            <Input
              autoFocus
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void saveEditTask(task);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  cancelEditTask();
                }
              }}
              className="h-7 min-w-0 flex-1 rounded-md border-0 bg-white px-2 text-[12px] font-medium shadow-none"
              aria-label="할 일 제목 수정"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveEditTask(task)}
              className="grid size-6 shrink-0 place-items-center rounded-md text-[var(--totd-accent)] hover:bg-white"
              aria-label="저장"
              title="저장"
            >
              <Check className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={cancelEditTask}
              className="grid size-6 shrink-0 place-items-center rounded-md text-[var(--totd-muted)] hover:bg-white"
              aria-label="취소"
              title="취소"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] font-semibold text-[var(--totd-accent-ink)]">일시</span>
            <Input
              type="date"
              value={editScheduledDate}
              onChange={(e) => {
                setEditScheduledDate(e.target.value);
                if (!e.target.value) {
                  setEditScheduledTime("");
                  setEditScheduledEndTime("");
                }
              }}
              className="h-6 w-[7.6rem] rounded-md border-0 bg-white px-1 text-[11px] tabular-nums shadow-none"
            />
            <Input
              type="time"
              value={editScheduledTime}
              disabled={!editScheduledDate}
              onChange={(e) => setEditScheduledTime(e.target.value)}
              step={60}
              className="h-6 w-[5.2rem] rounded-md border-0 bg-white px-1 text-[11px] tabular-nums shadow-none disabled:opacity-45"
            />
            <span className="text-[11px] text-[var(--totd-accent-ink)]">~</span>
            <Input
              type="time"
              value={editScheduledEndTime}
              disabled={!editScheduledTime}
              onChange={(e) => setEditScheduledEndTime(e.target.value)}
              step={60}
              className="h-6 w-[5.2rem] rounded-md border-0 bg-white px-1 text-[11px] tabular-nums shadow-none disabled:opacity-45"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] font-semibold text-[var(--totd-blue-press)]">마감</span>
            <Input
              type="date"
              value={editDueDate}
              onChange={(e) => {
                setEditDueDate(e.target.value);
                if (!e.target.value) setEditDueTime("");
              }}
              className="h-6 w-[7.6rem] rounded-md border-0 bg-white px-1 text-[11px] tabular-nums shadow-none"
            />
            <Input
              type="time"
              value={editDueTime}
              disabled={!editDueDate}
              onChange={(e) => setEditDueTime(e.target.value)}
              step={60}
              className="h-6 w-[5.2rem] rounded-md border-0 bg-white px-1 text-[11px] tabular-nums shadow-none disabled:opacity-45"
            />
          </div>
        </li>
      );
    }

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
          "flex items-center gap-2 rounded-[6px] px-2 py-2 transition-all",
          rowTone,
          isDragging && "opacity-45",
          isDropTarget && "ring-2 ring-[var(--totd-accent)]",
        )}
      >
        <span
          className="shrink-0 cursor-grab text-[var(--totd-muted)] active:cursor-grabbing"
          title="드래그해서 다른 날짜로 이동하거나 순서 변경"
          aria-hidden
        >
          <GripVertical className="size-3" />
        </span>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleToggleDone(task)}
          aria-pressed={checked}
          title={checked ? "클릭해서 미완료로 변경" : "클릭해서 완료 처리"}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span
            className={cn("h-3 w-[3px] shrink-0 rounded-full", accentDot)}
            aria-hidden
          />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-[12px] font-medium leading-tight",
              checked
                ? "text-[var(--totd-muted)] line-through decoration-[var(--totd-gray-400)]"
                : "text-[var(--foreground)]",
            )}
          >
            {task.title}
          </span>
          {task.scheduledDate || task.dueDate ? (
            <span className="flex shrink-0 items-center gap-1 text-[11px]">
              {task.scheduledDate ? (
                <span className="inline-flex items-center gap-1 rounded-[4px] bg-white/75 px-2 py-1 font-semibold tabular-nums text-[var(--totd-accent-ink)] dark:bg-black/20">
                  <Clock className="size-2.5" />
                  {task.scheduledDate === contextDate
                    ? formatTaskSchedTime(task) || "일시"
                    : `${shortDate(task.scheduledDate)}${formatTaskSchedTime(task) ? ` ${formatTaskSchedTime(task)}` : ""}`}
                </span>
              ) : null}
              {task.dueDate ? (
                <span
                  className={cn(
                    "rounded-[4px] px-2 py-1 tabular-nums",
                    checked
                      ? "bg-black/[0.04] font-medium text-[var(--totd-muted)]"
                      : overdue
                        ? "bg-[var(--totd-accent)]/[0.12] font-semibold text-[var(--totd-accent-ink)] dark:bg-[var(--totd-accent)]/20 dark:text-[var(--totd-accent-light)]"
                        : "bg-white/80 font-medium text-[var(--totd-accent-ink)] dark:bg-black/20 dark:text-[var(--totd-accent-light)]",
                  )}
                >
                  {task.dueDate === contextDate && !overdue
                    ? task.time
                      ? `~${task.time}`
                      : "마감"
                    : `${shortDate(task.dueDate)} 마감${task.time ? ` ${task.time}` : ""}`}
                </span>
              ) : null}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => startEditTask(task)}
          className="grid size-5 shrink-0 place-items-center rounded-[5px] text-[var(--totd-muted)] hover:bg-white/80 hover:text-[var(--totd-accent)]"
          aria-label="할 일 수정"
          title="수정"
        >
          <Pencil className="size-3" />
        </button>
      </li>
    );
  }

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/40 p-3">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="닫기"
        onClick={onClose}
      />
      <div
        className="relative z-[1] flex max-h-[min(88%,680px)] min-h-0 w-full max-w-[520px] flex-col overflow-hidden rounded-[24px] bg-white shadow-[0_16px_48px_rgba(25,31,40,0.22)]"
        role="dialog"
        aria-modal="true"
        aria-label="미니 캘린더"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-2">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-[var(--foreground)]">미니 캘린더</p>
            <p className="mt-1 text-[11px] text-[var(--totd-muted)]">
              {sheetMode === "list" && FEATURE_DIARY_MINI_LIST
                ? "연필로 수정 · 클릭으로 완료 · 날짜 탭하면 그 날로 이동"
                : "연필로 수정 · 클릭 완료 · 드래그로 날짜·순서 이동"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-[var(--totd-gray-100)] p-1">
              {(
                [
                  { id: "calendar", label: "달력형", icon: CalendarDays },
                  { id: "list", label: "리스트형", icon: List },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sheetMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSheetMode(tab.id)}
                    aria-label={tab.label}
                    aria-pressed={active}
                    title={tab.label}
                    className={cn(
                      "grid size-7 place-items-center rounded-[9px] transition-colors",
                      active
                        ? "bg-white text-[var(--foreground)] shadow-xs"
                        : "text-[var(--totd-muted)] hover:text-[var(--totd-gray-700)]",
                    )}
                  >
                    <Icon className="size-3.5" />
                  </button>
                );
              })}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-[var(--totd-muted)] hover:bg-[var(--totd-gray-100)]"
              onClick={onClose}
              aria-label="시트 닫기"
            >
              <X />
            </Button>
          </div>
        </div>

        {toast ? (
          <div className="mx-4 mb-2 rounded-xl bg-[var(--totd-soft)] px-3 py-2 text-center text-[11px] font-semibold text-[var(--totd-blue-press)]">
            {toast}
          </div>
        ) : null}

        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7 text-[var(--totd-muted)] hover:bg-[var(--totd-gray-100)]"
              onClick={() => shiftPeriod(-1)}
              aria-label={isWeekScope ? "이전 주" : "이전 달"}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <p className="px-1 text-[13px] font-semibold tabular-nums text-[var(--foreground)]">
              {isWeekScope
                ? weekRangeLabel(weekDates)
                : monthLabel(cursor.year, cursor.month)}
              {loading ? (
                <span className="ml-2 text-[11px] font-medium text-[var(--totd-muted)]">
                  불러오는 중
                </span>
              ) : null}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7 text-[var(--totd-muted)] hover:bg-[var(--totd-gray-100)]"
              onClick={() => shiftPeriod(1)}
              aria-label={isWeekScope ? "다음 주" : "다음 달"}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="flex items-center gap-2">
            {!activeScopeDates.includes(today) ? (
              <button
                type="button"
                onClick={jumpToToday}
                className="rounded-lg bg-[var(--totd-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--totd-blue-press)] hover:bg-[var(--totd-accent-soft)]"
              >
                오늘
              </button>
            ) : null}
            {FEATURE_CALENDAR_WEEK_VIEW ? (
              <div className="inline-flex rounded-xl bg-[var(--totd-gray-100)] p-1">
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
                      "rounded-[9px] px-3 py-1 text-[11px] font-semibold transition-colors",
                      calScope === opt.id
                        ? "bg-white text-[var(--foreground)] shadow-xs"
                        : "text-[var(--totd-muted)] hover:text-[var(--totd-gray-700)]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {sheetMode === "calendar" ? (
            <>
              {isWeekScope ? (
                <div className="grid grid-cols-7 shadow-[inset_0_-1px_0_var(--totd-gray-200)] pb-2">
                  {weekDates.map((date, idx) => {
                    const stat = cellStats.get(date);
                    const hasSched = (stat?.sched ?? 0) > 0;
                    const hasDue = (stat?.due ?? 0) > 0;
                    const hasPlain = (stat?.plain ?? 0) > 0;
                    const hasMark = hasSched || hasDue || hasPlain;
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
                          "group flex flex-col items-center rounded-xl py-1 transition-colors active:scale-95",
                          isDropHover
                            ? "bg-[var(--totd-accent-soft)]"
                            : "hover:bg-[var(--totd-gray-50)]",
                        )}
                      >
                        <span
                          className={cn(
                            "text-[11px] font-semibold leading-none",
                            isSun
                              ? "text-[var(--totd-danger-ink)]"
                              : isSat
                                ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                : "text-[var(--totd-muted)]",
                          )}
                        >
                          {WEEKDAYS[idx]}
                        </span>
                        <span
                          className={cn(
                            "mt-1 grid size-[26px] place-items-center rounded-full text-[12.5px] leading-none tabular-nums transition-colors",
                            isDropHover || isPeek
                              ? "bg-[var(--totd-accent)] font-semibold text-white"
                              : isToday
                                ? "bg-[var(--totd-soft)] font-semibold text-[var(--totd-blue-press)]"
                                : hasMark
                                  ? cn(
                                      "font-semibold",
                                      isSun
                                        ? "text-[var(--totd-danger-ink)]"
                                        : isSat
                                          ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                          : "text-[var(--foreground)]",
                                    )
                                  : cn(
                                      "font-medium",
                                      isSun
                                        ? "text-[var(--totd-danger-ink)]"
                                        : isSat
                                          ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                          : "text-[var(--totd-gray-700)]",
                                    ),
                          )}
                        >
                          {Number(date.slice(8))}
                        </span>
                        <span
                          className="mt-1 flex h-[4px] items-center justify-center gap-1"
                          aria-hidden
                        >
                          {hasSched ? (
                            <span className="size-[3.5px] rounded-full bg-[var(--totd-accent)]" />
                          ) : null}
                          {hasDue ? (
                            <span className="size-[3.5px] rounded-full bg-[var(--totd-accent)]" />
                          ) : null}
                          {!hasSched && !hasDue && hasPlain ? (
                            <span className="size-[3.5px] rounded-full bg-[var(--totd-muted)]" />
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="shadow-[inset_0_-1px_0_var(--totd-gray-200)] pb-2">
                  <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold">
                    {WEEKDAYS.map((day, idx) => (
                      <div
                        key={day}
                        className={cn(
                          idx === 0
                            ? "text-[var(--totd-danger-ink)]"
                            : idx === 6
                              ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                              : "text-[var(--totd-muted)]",
                        )}
                      >
                        {day}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-y-0.5">
                    {cells.map((date, index) => {
                      if (!date) {
                        return (
                          <div
                            key={`blank-${index}`}
                            className="h-[30px]"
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
                      const col = index % 7;
                      const isSun = col === 0;
                      const isSat = col === 6;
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
                            "relative flex h-[30px] flex-col items-center justify-center rounded-lg transition-colors active:scale-95",
                            isDropHover
                              ? "bg-[var(--totd-accent-soft)]"
                              : "hover:bg-[var(--totd-gray-50)]",
                          )}
                        >
                          <span
                            className={cn(
                              "grid size-[22px] place-items-center rounded-full text-[12px] leading-none tabular-nums transition-colors",
                              isDropHover || isPeek
                                ? "bg-[var(--totd-accent)] font-semibold text-white"
                                : isToday
                                  ? "bg-[var(--totd-soft)] font-semibold text-[var(--totd-blue-press)]"
                                  : hasMark
                                    ? cn(
                                        "font-semibold",
                                        isSun
                                          ? "text-[var(--totd-danger-ink)]"
                                          : isSat
                                            ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                            : "text-[var(--foreground)]",
                                      )
                                    : cn(
                                        "font-medium",
                                        isSun
                                          ? "text-[var(--totd-danger-ink)]"
                                          : isSat
                                            ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                            : "text-[var(--totd-gray-700)]",
                                      ),
                            )}
                          >
                            {Number(date.slice(8))}
                          </span>
                          <span
                            className="mt-1 flex h-[4px] items-center justify-center gap-1"
                            aria-hidden
                          >
                            {hasSched ? (
                              <span className="size-[3.5px] rounded-full bg-[var(--totd-accent)]" />
                            ) : null}
                            {hasDue ? (
                              <span className="size-[3.5px] rounded-full bg-[var(--totd-accent)]" />
                            ) : null}
                            {!hasSched && !hasDue && hasPlain ? (
                              <span className="size-[3.5px] rounded-full bg-[var(--totd-muted)]" />
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-2 flex items-center justify-end gap-3 text-[11px] text-[var(--totd-muted)]">
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-[var(--totd-accent)]" /> 일시
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-[var(--totd-accent)]" /> 마감
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-[var(--totd-muted)]" /> 할 일
                </span>
              </div>

              <div className="mt-2 space-y-2 rounded-2xl bg-[var(--totd-gray-50)] px-3 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-semibold text-[var(--foreground)]">
                    {shortDate(peekDate)} ({weekdayOf(peekDate)})
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-[var(--totd-muted)]">
                      드래그로 날짜 이동
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickAddOpen((v) => !v)}
                      aria-expanded={quickAddOpen}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors",
                        quickAddOpen
                          ? "bg-[var(--foreground)] text-[var(--background)]"
                          : "bg-[var(--totd-soft)] text-[var(--totd-blue-press)] hover:bg-[var(--totd-accent-soft)]",
                      )}
                    >
                      <Plus className="size-3" />
                      추가
                    </button>
                  </div>
                </div>

                {quickAddOpen ? (
                  <form
                    className="space-y-2 rounded-xl bg-white p-2"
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
                        className="flex w-full items-center gap-2 rounded-lg bg-[var(--totd-soft)] px-2 py-1 text-left text-[11px]"
                      >
                        <span className="rounded bg-white px-1 py-1 text-[11px] font-semibold text-[var(--totd-accent)]">
                          단축어
                        </span>
                        <span className="truncate font-semibold text-[var(--foreground)]">
                          {quickShortcutMatch.shortcut.replacement}
                        </span>
                        <span className="ml-auto text-[11px] font-semibold text-[var(--totd-accent)]">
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
                            ? "bg-[var(--totd-accent)] text-white"
                            : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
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
                            ? "bg-[var(--totd-accent)] text-white"
                            : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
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
                        className="h-8 min-w-0 flex-1 rounded-lg border-0 bg-[var(--totd-gray-100)] px-3 text-[12px] shadow-none"
                      />
                      <Button
                        type="submit"
                        size="icon-xs"
                        disabled={saving}
                        className="size-8 shrink-0 rounded-lg bg-[var(--totd-accent)] text-white hover:bg-[var(--totd-blue-press)]"
                        aria-label="등록"
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                    {quickModeSched || quickModeDue ? (
                      <div className="flex flex-wrap items-center gap-2 px-1 text-[11px]">
                        <span className="font-semibold text-[var(--totd-muted)]">
                          {quickModeSched && quickModeDue
                            ? "일시·마감 시각"
                            : quickModeSched
                              ? "일시 시각"
                              : "마감 시각"}
                        </span>
                        <Input
                          type="time"
                          value={quickTime}
                          onChange={(e) => {
                            setQuickTime(e.target.value);
                            if (!e.target.value) setQuickEndTime("");
                          }}
                          step={60}
                          className="h-7 w-[6.2rem] rounded-lg border-0 bg-[var(--totd-gray-100)] px-2 text-[11px] tabular-nums shadow-none"
                        />
                        {quickModeSched ? (
                          <>
                            <span className="font-semibold text-[var(--totd-accent-ink)]">~</span>
                            <Input
                              type="time"
                              value={quickEndTime}
                              disabled={!quickTime}
                              onChange={(e) => setQuickEndTime(e.target.value)}
                              step={60}
                              className="h-7 w-[6.2rem] rounded-lg border-0 bg-[var(--totd-gray-100)] px-2 text-[11px] tabular-nums shadow-none disabled:opacity-45"
                              aria-label="일정 종료 시각 (선택)"
                            />
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </form>
                ) : null}

                <div>
                  <p className="text-[11px] font-semibold tracking-wide text-[var(--totd-muted)]">
                    이날 할 일 · 일시 · 마감 ({peekTasks.length})
                  </p>
                  {peekTasks.length === 0 ? (
                    <p className="mt-1 rounded-lg bg-white/80 px-3 py-2 text-[11px] text-[var(--totd-muted)]">
                      등록된 업무가 없어요
                    </p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {peekTasks.map((task) =>
                        renderDraggableTaskRow(task, peekDate, peekTasks),
                      )}
                    </ul>
                  )}
                </div>

                {overdueBeforePeek.length > 0 ? (
                  <div>
                    <p className="text-[11px] font-semibold tracking-wide text-[var(--totd-blue-press)]">
                      이전 미완료 마감 ({overdueBeforePeek.length})
                    </p>
                    <ul className="mt-1 space-y-1">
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
                  <p className="text-[11px] font-semibold tracking-wide text-[var(--totd-muted)]">
                    이날 근무 · 일정
                  </p>
                  {peekEvents.length === 0 ? (
                    <p className="mt-1 text-[11px] text-[var(--totd-muted)]">일정 없어요</p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {peekEvents.map((event) => (
                        <li
                          key={event.id}
                          className="truncate rounded-lg bg-white px-3 py-2 text-[11.5px] font-medium text-[var(--foreground)]"
                        >
                          {event.startTime ? (
                            <span className="mr-2 tabular-nums text-[var(--totd-muted)]">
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
            <div className="space-y-3">
              {/* 1줄 빠른 필터 바 */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[var(--totd-gray-100)] p-1">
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
                        "rounded-[9px] px-3 py-1 text-[11px] font-semibold transition-colors",
                        listFilter === chip.id
                          ? "bg-white text-[var(--foreground)] shadow-xs"
                          : "text-[var(--totd-muted)] hover:text-[var(--totd-gray-700)]",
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
                    "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                    openOnly
                      ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
                      : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
                  )}
                >
                  {openOnly ? "미완료만" : "완료 포함"}
                </button>
              </div>

              {/* 지난 마감 1줄 접이식 배너 (드래그 없음) */}
              {listGroups.overdue.length > 0 ? (
                <div className="rounded-xl bg-[var(--totd-accent-wash-2)] px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setOverdueExpanded((v) => !v)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="text-[11px] font-semibold text-[var(--totd-blue-press)]">
                      지난 미완료 마감 {listGroups.overdue.length}건
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 text-[var(--totd-blue-press)] transition-transform",
                        overdueExpanded && "rotate-180",
                      )}
                    />
                  </button>
                  {overdueExpanded ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {listGroups.overdue.map((task) => {
                        const checked = task.status === "done";
                        return (
                          <button
                            key={`ov-${task.id}`}
                            type="button"
                            disabled={saving}
                            onClick={() => void handleToggleDone(task)}
                            aria-pressed={checked}
                            title={
                              checked
                                ? "클릭해서 미완료로 변경"
                                : "클릭해서 완료 처리"
                            }
                            className={cn(
                              "inline-flex max-w-full items-center gap-1 rounded-[5px] px-2 py-[3px] text-left text-[11.5px] leading-[16px] font-medium transition-colors active:scale-[0.98]",
                              checked
                                ? "bg-[var(--totd-gray-100)] text-[var(--totd-muted)] line-through decoration-[var(--totd-gray-400)] hover:bg-[var(--totd-gray-100)] dark:bg-white/[0.05]"
                                : "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)] dark:bg-[var(--totd-accent)]/22 dark:text-[var(--totd-accent-light)]",
                            )}
                          >
                            <span className="truncate">{task.title}</span>
                            {task.dueDate ? (
                              <span className="shrink-0 text-[11px] leading-none font-semibold tabular-nums opacity-75">
                                {shortDate(task.dueDate)} 마감
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* 다이어리 본문: 왼편 얇은 날짜 레일 + 오른편 슬림 할 일·일정 바 */}
              <div className="flex flex-col gap-px overflow-hidden rounded-2xl bg-[var(--totd-gray-100)]">
                {listGroups.diaryRows.map((row) => {
                  const isToday = row.date === today;
                  const isAnchor = row.date === agendaScrollAnchorDate;
                  const dayNum = Number(row.date.slice(8));
                  const wLabel = weekdayOf(row.date);
                  const isSun = wLabel === "일";
                  const isSat = wLabel === "토";
                  const hasAny = row.tasks.length > 0 || row.events.length > 0;

                  return (
                    <div
                      key={`diary-${row.date}`}
                      ref={isAnchor ? todayAnchorRef : undefined}
                      className={cn(
                        "flex items-stretch bg-[var(--card)] transition-colors",
                        isToday && "bg-[var(--totd-accent-wash)]",
                      )}
                    >
                      {/* 왼편 슬림 가로형 날짜 레일 */}
                      <button
                        type="button"
                        onClick={() => {
                          onPeekDateChange(row.date);
                          setSheetMode("calendar");
                        }}
                        title="달력에서 이날 보기"
                        className={cn(
                          "flex w-[50px] shrink-0 items-center justify-center gap-1 shadow-[inset_-1px_0_0_var(--totd-gray-200)] px-2 py-2 transition-colors hover:bg-[var(--totd-gray-50)]",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-[20px] place-items-center rounded-full text-[11.5px] leading-none font-semibold tabular-nums",
                            isToday
                              ? "bg-[var(--totd-accent)] text-white"
                              : !hasAny
                                ? isSun
                                  ? "text-[var(--totd-danger-ink)]"
                                  : isSat
                                    ? "text-[var(--totd-accent)]/75 dark:text-[var(--totd-accent-light)]/75"
                                    : "text-[var(--totd-muted)]"
                                : isSun
                                  ? "text-[var(--totd-danger-ink)]"
                                  : isSat
                                    ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                    : "text-[var(--foreground)]",
                          )}
                        >
                          {dayNum}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] font-semibold leading-none",
                            isToday
                              ? "text-[var(--totd-accent)]"
                              : isSun
                                ? "text-[var(--totd-danger-ink)]"
                                : isSat
                                  ? "text-[var(--totd-accent)]/75 dark:text-[var(--totd-accent-light)]/75"
                                  : "text-[var(--totd-muted)]",
                          )}
                        >
                          {wLabel}
                        </span>
                      </button>

                      {/* 오른편 슬림 할 일·일정 바 영역 */}
                      <div className="flex min-w-0 flex-1 flex-col justify-center px-2 py-1">
                        {!hasAny ? (
                          <div className="flex min-h-[20px] items-center justify-between gap-2">
                            <div className="h-px flex-1 bg-[var(--totd-gray-200)]" />
                            <button
                              type="button"
                              onClick={() => {
                                onPeekDateChange(row.date);
                                setSheetMode("calendar");
                                setQuickAddOpen(true);
                              }}
                              aria-label={`${shortDate(row.date)} 할 일 추가`}
                              className="grid size-4 shrink-0 place-items-center rounded text-[var(--totd-gray-400)] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-gray-700)]"
                            >
                              <Plus className="size-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1">
                            {row.tasks.map((task) => {
                              const checked = task.status === "done";
                              const overdue = Boolean(
                                !checked && task.dueDate && task.dueDate < today,
                              );
                              const schedAtDate =
                                task.scheduledDate === row.date;
                              const dueAtDate = task.dueDate === row.date;
                              const chipTone = checked
                                ? "bg-[var(--totd-gray-100)] text-[var(--totd-muted)] line-through decoration-[var(--totd-gray-400)] hover:bg-[var(--totd-gray-100)] dark:bg-white/[0.05]"
                                : overdue
                                  ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)] dark:bg-[var(--totd-accent)]/24 dark:text-[var(--totd-accent-light)]"
                                  : schedAtDate
                                    ? "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)] dark:bg-[var(--totd-accent)]/22 dark:text-[var(--totd-accent-light)]"
                                    : dueAtDate
                                      ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)] dark:bg-[var(--totd-accent)]/18 dark:text-[var(--totd-accent-light)]"
                                      : "bg-[var(--totd-good-soft)] text-[var(--totd-good-ink)] hover:bg-[var(--totd-good-soft-2)]";
                              const metaText = schedAtDate
                                ? formatTaskSchedTime(task) || "일시"
                                : dueAtDate
                                  ? task.time
                                    ? `~${task.time}`
                                    : "마감"
                                  : null;
                              return (
                                <button
                                  key={`diary-t-${row.date}-${task.id}`}
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleToggleDone(task)}
                                  aria-pressed={checked}
                                  title={
                                    checked
                                      ? "클릭해서 미완료로 변경"
                                      : "클릭해서 완료 처리"
                                  }
                                  className={cn(
                                    "inline-flex max-w-full items-center gap-1 rounded-[5px] px-2 py-[3px] text-left text-[11.5px] leading-[16px] font-medium transition-colors active:scale-[0.98]",
                                    chipTone,
                                  )}
                                >
                                  <span className="truncate">{task.title}</span>
                                  {metaText ? (
                                    <span
                                      className={cn(
                                        "shrink-0 text-[11px] leading-none font-semibold tabular-nums",
                                        checked ? "opacity-55" : "opacity-75",
                                      )}
                                    >
                                      {metaText}
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}

                            {row.events.map((ev) => (
                              <span
                                key={`diary-ev-${ev.id}`}
                                className="inline-flex max-w-full items-center gap-1 rounded-[5px] bg-[var(--totd-gray-100)] px-2 py-[3px] text-[11px] leading-[16px] font-medium text-[var(--totd-gray-700)] dark:bg-white/[0.07]"
                              >
                                <span className="size-1.5 shrink-0 rounded-full bg-[var(--totd-accent)]/80" />
                                {ev.startTime ? (
                                  <span className="shrink-0 text-[11px] tabular-nums opacity-75">
                                    {formatHm(ev.startTime)}
                                  </span>
                                ) : null}
                                <span className="truncate">
                                  {eventLabel(ev)}
                                </span>
                              </span>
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
            <div className="space-y-3">
              {/* 1줄 빠른 필터 바 */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[var(--totd-gray-100)] p-1">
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
                        "rounded-[9px] px-3 py-1 text-[11px] font-semibold transition-colors",
                        listFilter === chip.id
                          ? "bg-white text-[var(--foreground)] shadow-xs"
                          : "text-[var(--totd-muted)] hover:text-[var(--totd-gray-700)]",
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
                    "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                    openOnly
                      ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
                      : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
                  )}
                >
                  {openOnly ? "미완료만" : "완료 포함"}
                </button>
              </div>

              {/* 드래그 중일 때만 나타나는 날짜 드롭 바 */}
              {dragTask ? (
                <div className="rounded-xl bg-[var(--totd-soft)] px-3 py-2">
                  <p className="mb-1 text-[11px] font-semibold text-[var(--totd-blue-press)]">
                    원하는 날짜에 놓으면 이동해요
                  </p>
                  <div className="flex gap-1 overflow-x-auto pb-1">
                    {monthDates.map((date) => {
                      const isHover = dropDateHover === date;
                      const wLabel = weekdayOf(date);
                      const isSun = wLabel === "일";
                      const isSat = wLabel === "토";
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
                            "flex shrink-0 flex-col items-center rounded-lg px-2 py-1 text-[11px] font-semibold transition-all",
                            isHover
                              ? "scale-105 bg-[var(--totd-accent)] text-white"
                              : "bg-white text-[var(--totd-gray-700)]",
                          )}
                        >
                          <span
                            className={cn(
                              "text-[11px]",
                              isHover
                                ? "opacity-75"
                                : isSun
                                  ? "text-[var(--totd-danger-ink)]"
                                  : isSat
                                    ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                    : "opacity-70",
                            )}
                          >
                            {wLabel}
                          </span>
                          <span
                            className={cn(
                              "tabular-nums",
                              !isHover &&
                                (isSun
                                  ? "text-[var(--totd-danger-ink)]"
                                  : isSat
                                    ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                    : undefined),
                            )}
                          >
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
                <div className="rounded-xl bg-[var(--totd-danger-soft)] px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setOverdueExpanded((v) => !v)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="text-[11px] font-semibold text-[var(--totd-danger-ink)]">
                      지난 미완료 마감 {listGroups.overdue.length}건
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 text-[var(--totd-danger-ink)] transition-transform",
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
                <div className="rounded-2xl bg-[var(--totd-gray-50)] px-4 py-10 text-center">
                  <p className="text-[13px] font-semibold text-[var(--foreground)]">
                    표시할 업무·일정이 없어요
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--totd-muted)]">
                    달력 탭에서 `+ 추가`로 바로 등록할 수 있어요.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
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
                          "flex items-start gap-3 py-3 transition-colors",
                          isHover && "rounded-xl bg-[var(--totd-soft)] px-2",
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
                          className="flex w-10 shrink-0 flex-col items-center pt-1 text-center"
                        >
                          <span
                            className={cn(
                              "grid size-7 place-items-center rounded-full text-[13px] font-semibold tabular-nums",
                              isToday
                                ? "bg-[var(--totd-accent)] text-white"
                                : isSun
                                  ? "text-[var(--totd-danger-ink)]"
                                  : isSat
                                    ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                    : "text-[var(--foreground)]",
                            )}
                          >
                            {dayNum}
                          </span>
                          <span
                            className={cn(
                              "mt-1 text-[11px] font-semibold",
                              isToday ? "text-[var(--totd-accent)]" : "text-[var(--totd-muted)]",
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
                                  "group flex items-center gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-[var(--totd-gray-50)]",
                                  isDragging && "opacity-45",
                                  isDropTarget && "ring-2 ring-[var(--totd-accent)]",
                                  overdue && "bg-[var(--totd-danger-soft)]",
                                )}
                              >
                                <span
                                  className="shrink-0 cursor-grab text-[var(--totd-gray-400)] opacity-60 group-hover:opacity-100 active:cursor-grabbing"
                                  aria-hidden
                                >
                                  <GripVertical className="size-3" />
                                </span>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleToggleDone(task)}
                                  aria-pressed={checked}
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                >
                                  <span
                                    className={cn(
                                      "min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--foreground)]",
                                      checked && "text-[var(--totd-muted)] line-through",
                                    )}
                                  >
                                    {task.title}
                                  </span>
                                </button>
                                <div className="flex shrink-0 items-center gap-1">
                                  {schedAtThisDate ? (
                                    <span className="rounded bg-[var(--totd-accent-soft)] px-2 py-1 text-[11px] font-semibold tabular-nums text-[var(--totd-accent-ink)]">
                                      {formatTaskSchedTime(task) || "일시"}
                                    </span>
                                  ) : null}
                                  {dueAtThisDate ? (
                                    <span
                                      className={cn(
                                        "rounded px-2 py-1 text-[11px] font-semibold tabular-nums",
                                        overdue
                                          ? "bg-[var(--totd-danger-soft)] text-[var(--totd-danger-ink)]"
                                          : "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]",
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
                              className="flex items-center gap-2 px-2 py-1 text-[11px] font-medium text-[var(--totd-muted)]"
                            >
                              <span className="size-1.5 shrink-0 rounded-full bg-[var(--totd-accent)]" />
                              {ev.startTime ? (
                                <span className="shrink-0 tabular-nums text-[var(--totd-muted)]">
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
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--totd-muted)]">
                    {dragTask
                      ? "아래 날짜 칩이나 그룹에 놓으면 옮겨져요"
                      : "날짜 칩으로 드래그해 옮길 수 있어요"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenOnly((v) => !v)}
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                      openOnly
                        ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
                        : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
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
                    const wLabel = weekdayOf(date);
                    const isSun = wLabel === "일";
                    const isSat = wLabel === "토";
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
                          "flex shrink-0 flex-col items-center rounded-xl px-2 py-2 text-[11px] font-semibold transition-all",
                          isHover
                            ? "scale-105 bg-[var(--totd-accent)] text-white ring-2 ring-[var(--totd-accent)]/40"
                            : isToday
                              ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
                              : hasItems
                                ? "bg-[var(--totd-gray-100)] text-[var(--foreground)]"
                                : "bg-[var(--totd-gray-50)] text-[var(--totd-muted)]",
                        )}
                      >
                        <span
                          className={cn(
                            "text-[11px]",
                            isHover || isToday
                              ? "opacity-75"
                              : isSun
                                ? "text-[var(--totd-danger-ink)]"
                                : isSat
                                  ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                  : "opacity-75",
                          )}
                        >
                          {wLabel}
                        </span>
                        <span
                          className={cn(
                            "tabular-nums",
                            !isHover &&
                              !isToday &&
                              (isSun
                                ? "text-[var(--totd-danger-ink)]"
                                : isSat
                                  ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                  : undefined),
                          )}
                        >
                          {Number(date.slice(8))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {listGroups.overdue.length > 0 ? (
                <div className="rounded-2xl bg-[var(--totd-danger-soft)] p-3">
                  <p className="mb-2 text-[11px] font-semibold text-[var(--totd-danger-ink)]">
                    지난 미완료 마감 ({listGroups.overdue.length})
                  </p>
                  <ul className="space-y-2">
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
                <div className="rounded-2xl bg-[var(--totd-gray-50)] px-4 py-8 text-center">
                  <p className="text-[13px] font-semibold text-[var(--foreground)]">
                    이번 달에 등록된 업무·일정이 없어요
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--totd-muted)]">
                    오늘 탭에서 일시나 마감일을 등록하면 여기에서 모아 볼 수 있어요.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {listGroups.grouped.map((group) => {
                    const isHover =
                      dropDateHover === group.date && dragTask != null;
                    const isToday = group.date === today;
                    const wLabel = weekdayOf(group.date);
                    const isSun = wLabel === "일";
                    const isSat = wLabel === "토";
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
                          "rounded-2xl bg-[var(--totd-gray-50)] p-3 transition-all",
                          isHover && "bg-[var(--totd-soft)] ring-2 ring-[var(--totd-accent)]",
                        )}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span
                            className={cn(
                              "text-[12px] font-semibold tabular-nums",
                              isToday
                                ? "text-[var(--totd-accent)]"
                                : isSun
                                  ? "text-[var(--totd-danger-ink)]"
                                  : isSat
                                    ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                    : "text-[var(--foreground)]",
                            )}
                          >
                            {shortDate(group.date)} ({wLabel})
                            {isToday ? " · 오늘" : ""}
                          </span>
                          <span className="text-[11px] font-medium text-[var(--totd-muted)]">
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
                          <ul className="space-y-2">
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
                                className="flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-[11px] font-medium text-[var(--totd-gray-700)]"
                              >
                                <span className="size-1.5 shrink-0 rounded-full bg-[var(--totd-accent)]" />
                                {ev.startTime ? (
                                  <span className="shrink-0 tabular-nums text-[var(--totd-muted)]">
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
