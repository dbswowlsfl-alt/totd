"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  List,
  Trash2,
  X,
} from "lucide-react";
/* CheckSquare · List used as collapsed peek icons */
import { CopyFormButton } from "@/components/copy-form-button";
import {
  ScheduleImportCamButton,
  ScheduleImportConsent,
  ScheduleImportDraft,
  useScheduleImport,
} from "@/components/schedule-import";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createEvent,
  fetchCalendar,
  fetchDay,
  fetchEvents,
  fetchLeaveBalance,
  fetchTaskLabels,
  fetchTasksInRange,
  fetchUpcomingDueTasks,
  removeEvent,
  type TaskLabelDto,
} from "@/lib/client-api";
import {
  guardLeaveRules,
  personalConflictsWithWork,
} from "@/lib/conflicts";
import { FEATURE_CALENDAR_WEEK_VIEW } from "@/lib/features";
import {
  formatLeaveDays,
  formatSubBuckets,
  substituteEarnedForWork,
} from "@/lib/leave-balance";
import { leaveFormKindFromWorkForm } from "@/lib/leave-forms";
import { suggestSubstituteLeaveDays } from "@/lib/leave-suggest";
import {
  LEAVE_ROOT_OPTIONS,
  SUB_LEAVE_OPTIONS,
  WORK_FORM_LABEL,
  formatScheduleHint,
  isFullDayLeave,
  isWeekendKst,
  needsLeaveSlot,
  previousWorkFormFromEvents,
  shiftDateKey,
  shortWeekdayLabel,
  weekKeysFor,
  workChoicesForDay,
  workFormToEventKind,
  eventKindToWorkForm,
} from "@/lib/schedule";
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
  type LeaveSlot,
  type Task,
  type WorkForm,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const SLOT_LABEL: Record<LeaveSlot, string> = { am: "오전", pm: "오후" };

const BUSY_DOT: Record<BusyLevel, string | null> = {
  empty: null,
  light: "bg-[#90C2FF]",
  normal: "bg-[#3182F6]",
  busy: "bg-[#1B64DA]",
};

/** 캘린더 칸·하단 목록 공통 색 */
const KIND_TONE: Record<CalendarEventKind, string> = {
  work_day: "bg-[#E6F7F1] text-[#0B9B6B]",
  work_night: "bg-[#E8F3FF] text-[#1B64DA]",
  work_night_out: "bg-[#FFE4EF] text-[#E84B8A]",
  holiday: "bg-[#EEF0F3] text-[#6B7684]",
  annual_leave: "bg-[#FFF1E0] text-[#D97706]",
  substitute_holiday: "bg-[#E4F6FB] text-[#0B8FB8]",
  substitute_half: "bg-[#E4F6FB] text-[#0B8FB8]",
  substitute_quarter: "bg-[#E4F6FB] text-[#0B8FB8]",
  half_day: "bg-[#FEF3C7] text-[#B45309]",
  quarter_day: "bg-[#FEF3C7] text-[#B45309]",
  other: "bg-[#F0EBE3] text-[#78716C]",
  personal: "bg-[#F2F4F6] text-[#4E5968]",
};

const KIND_SHORT: Record<CalendarEventKind, string> = {
  work_day: "일근",
  work_night: "야근",
  work_night_out: "야출",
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

function agendaRowClass(kind: CalendarEventKind): string {
  return KIND_TONE[kind];
}

type CellTag = { key: string; kind: CalendarEventKind; label: string };

function dayCellTags(
  events: CalendarEvent[],
  showWork: boolean,
  showPersonal: boolean,
): CellTag[] {
  const visible = events.filter((e) => {
    const cat = eventCategory(e.kind);
    if (cat === "personal") return showPersonal;
    return showWork;
  });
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

function calendarEventLabel(event: CalendarEvent): string {
  if (event.kind === "other") {
    const memo = event.title.trim();
    return memo && memo !== EVENT_KIND_LABEL.other ? memo : "기타";
  }
  if (event.title && event.title !== EVENT_KIND_LABEL[event.kind]) {
    return `${EVENT_KIND_LABEL[event.kind]} · ${event.title}`;
  }
  return EVENT_KIND_LABEL[event.kind];
}

type ViewMode = "month" | "week";
type LayoutMode = "calendar" | "schedule";
type LeaveStep = "root" | "sub" | "slot";
type WorkComposeMode = "work" | "leave";
type ComposeChip = "work" | "leave";
type BulkWorkKind = "day" | "night" | "other";

function bulkFormForDate(dateKey: string, kind: BulkWorkKind): WorkForm {
  if (kind === "night") return "night_remote";
  if (kind === "other") return "other";
  return isWeekendKst(dateKey) ? "day_remote" : "day_office";
}

const LEAVE_STEP_ORDER: Record<LeaveStep, number> = {
  root: 0,
  sub: 1,
  slot: 2,
};

const LEAVE_MOTION =
  "duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]";

function leavePaneClass(step: LeaveStep, current: LeaveStep) {
  const active = step === current;
  const delta = LEAVE_STEP_ORDER[step] - LEAVE_STEP_ORDER[current];
  return cn(
    // Tailwind v4 animates `translate` separately from `transform`.
    "absolute inset-x-0 top-0 w-full transition-[opacity,translate]",
    LEAVE_MOTION,
    active
      ? "z-[1] translate-x-0 opacity-100"
      : cn(
          "pointer-events-none z-0 opacity-0",
          delta < 0 ? "-translate-x-3" : "translate-x-3",
        ),
  );
}

const LAYOUTS: { id: LayoutMode; label: string; icon: typeof CalendarDays }[] =
  [
    { id: "calendar", label: "달력", icon: CalendarDays },
    { id: "schedule", label: "타임라인", icon: List },
  ];

function eventLabel(event: CalendarEvent): string {
  const base = calendarEventLabel(event);
  if (event.leaveSlot) return `${base} · ${SLOT_LABEL[event.leaveSlot]}`;
  return base;
}

function shortMd(dateKey: string): string {
  return `${Number(dateKey.slice(5, 7))}.${Number(dateKey.slice(8))}`;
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
  const [calScope, setCalScope] = useState<ViewMode>("month");
  const [weekAnchor, setWeekAnchor] = useState<string | null>(null);
  const [layout, setLayout] = useState<LayoutMode>("calendar");
  const [detail, setDetail] = useState<DayLog | null>(null);
  const [duePeekTasks, setDuePeekTasks] = useState<Task[]>([]);
  const [dueOpen, setDueOpen] = useState(false);
  const [dayEventsOpen, setDayEventsOpen] = useState(false);
  /** 대휴 검토용: 그주 마감 할 일 */
  const [weekDueRef, setWeekDueRef] = useState<Task[]>([]);
  /** 타임라인: 오늘 탭 할 일 흐름 */
  const [timelineTasks, setTimelineTasks] = useState<Task[]>([]);
  const [taskLabels, setTaskLabels] = useState<TaskLabelDto[]>([]);
  /** 타임라인 할 일 카테고리 필터: all | none(미분류) | labelId */
  const [timelineLabelFilter, setTimelineLabelFilter] = useState<
    "all" | "none" | string
  >("all");
  /** A 포커스 / B 2단 레일 */
  const [timelineStyle, setTimelineStyle] = useState<"focus" | "rails">(
    "focus",
  );
  const [timelineFocusDate, setTimelineFocusDate] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [showBottomList, setShowBottomList] = useState(false);
  const [showLeaveBalance, setShowLeaveBalance] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<string[]>([]);
  const [bulkKind, setBulkKind] = useState<BulkWorkKind>("day");
  const [workMode, setWorkMode] = useState<WorkComposeMode>("work");
  const [workForm, setWorkForm] = useState<WorkForm>("day_office");
  const [leaveStep, setLeaveStep] = useState<LeaveStep>("root");
  const [leaveSlot, setLeaveSlot] = useState<LeaveSlot | null>(null);
  const [title, setTitle] = useState("");
  const [startTime, setStartTime] = useState("");
  const [sourceDay, setSourceDay] = useState("");
  /** 대휴 추가: 원근무일을 고른 뒤 달력에서 대체일 선택 */
  const [compOffPickSource, setCompOffPickSource] = useState<string | null>(
    null,
  );
  const [swapWith, setSwapWith] = useState("");
  const [swapDate, setSwapDate] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const leaveShellRef = useRef<HTMLDivElement>(null);
  const leaveHeightReady = useRef(false);
  const [leaveHeight, setLeaveHeight] = useState<number | null>(null);
  const [balance, setBalance] = useState<{
    remaining: {
      annual: number;
      sub: { full: number; half: number; quarter: number };
    };
    earned: { full: number; half: number; quarter: number };
    warnings: string[];
  } | null>(null);

  const activeCompose: CalendarEventCategory = "work";

  const composeChip: ComposeChip =
    workMode === "leave" ? "leave" : "work";

  const prevForm = useMemo(
    () =>
      selected ? previousWorkFormFromEvents(events, selected) : null,
    [events, selected],
  );

  const workPlan = useMemo(
    () =>
      selected
        ? workChoicesForDay(selected, prevForm)
        : workChoicesForDay(todayKeyKst(), null),
    [selected, prevForm],
  );

  const activeKind: CalendarEventKind = workFormToEventKind(workForm);

  const needsSource = isSubstituteEventKind(activeKind);

  const holidayDates = useMemo(
    () =>
      new Set(events.filter((e) => e.kind === "holiday").map((e) => e.date)),
    [events],
  );

  /** 선택일이 주말·공휴일 근무로 대체휴무 1건을 벌었고, 아직 연결된 대휴가 없을 때 */
  const canAddCompOffForSelected = useMemo(() => {
    if (!selected) return false;
    const work = events.find(
      (e) =>
        e.date === selected &&
        (e.kind === "work_day" || e.kind === "work_night"),
    );
    if (!work) return false;
    const form = eventKindToWorkForm(work.kind, selected);
    if (!form) return false;
    const earned = substituteEarnedForWork(selected, form, {
      isPublicHoliday: holidayDates.has(selected),
    });
    if (earned.full < 1) return false;
    const already = events.some(
      (e) =>
        e.kind === "substitute_holiday" && e.sourceDay === selected,
    );
    return !already;
  }, [events, holidayDates, selected]);

  const suggestedCompOff = useMemo(() => {
    const source = compOffPickSource ?? selected;
    if (!source) return [] as ReturnType<typeof suggestSubstituteLeaveDays>;
    return suggestSubstituteLeaveDays(source, events, 3);
  }, [compOffPickSource, events, selected]);

  const suggestedCompOffSet = useMemo(
    () => new Set(suggestedCompOff.map((s) => s.date)),
    [suggestedCompOff],
  );

  /** 휴무 탭에서 고를 원근무일: 이 달 주말·공휴일 근무 */
  const sourceWorkOptions = useMemo(() => {
    if (!selected) return [] as string[];
    const month = selected.slice(0, 7);
    const keys = new Set<string>();
    for (const e of events) {
      if (e.date.slice(0, 7) !== month) continue;
      if (e.kind !== "work_day" && e.kind !== "work_night") continue;
      if (isWeekendKst(e.date) || holidayDates.has(e.date)) {
        keys.add(e.date);
      }
    }
    return [...keys].sort();
  }, [events, holidayDates, selected]);

  const canAddLeave =
    workMode === "leave" &&
    ((workForm === "annual" && leaveStep === "root") ||
      (workForm === "sub_full" && leaveStep === "sub") ||
      (needsLeaveSlot(workForm) && leaveSlot != null));

  function resetLeavePicker() {
    setLeaveStep("root");
    setLeaveSlot(null);
    setWorkForm("annual");
    setSourceDay("");
  }

  function resetWorkPicker() {
    setWorkMode("work");
    setWorkForm(workPlan.defaultForm);
    setLeaveStep("root");
    setLeaveSlot(null);
    setSourceDay("");
  }

  function startCompOffPick(sourceDate: string) {
    setCompOffPickSource(sourceDate);
    setError(null);
    setBulkMode(false);
    setLayout("calendar");
    setView("month");
    const [y, m] = sourceDate.split("-").map(Number);
    if (y && m) setCursor({ year: y, month: m - 1 });
  }

  function cancelCompOffPick() {
    setCompOffPickSource(null);
  }

  async function registerCompOff(leaveDate: string, sourceDate: string) {
    if (!from || !to) return;
    if (isWeekendKst(leaveDate)) {
      setError("대체휴무는 평일만 고를 수 있어요.");
      return;
    }
    const rule = guardLeaveRules(leaveDate, "substitute_holiday", events);
    if (rule) {
      setError(rule);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { event, followUps } = await createEvent({
        date: leaveDate,
        kind: "substitute_holiday",
        title: EVENT_KIND_LABEL.substitute_holiday,
        sourceDay: sourceDate,
      });
      setEvents((prev) => [...prev, event, ...followUps]);
      setCompOffPickSource(null);
      setSelected(leaveDate);
      await reloadBalance(from, to);
    } catch (error) {
      setError(error instanceof Error ? error.message : "대체휴무 추가 실패");
    } finally {
      setBusy(false);
    }
  }

  function setComposeChip(chip: ComposeChip) {
    setFormOpen(false);
    if (chip === "work") {
      setWorkMode("work");
      setWorkForm(workPlan.defaultForm);
      setLeaveStep("root");
      setLeaveSlot(null);
      setSourceDay("");
      leaveHeightReady.current = false;
      setLeaveHeight(null);
      return;
    }
    setWorkMode("leave");
    resetLeavePicker();
    leaveHeightReady.current = false;
    setLeaveHeight(null);
  }

  useLayoutEffect(() => {
    if (composeChip !== "leave") return;
    const shell = leaveShellRef.current;
    if (!shell) return;
    const active = shell.querySelector<HTMLElement>(
      '[data-leave-active="true"]',
    );
    if (!active) return;
    const next = active.offsetHeight;
    if (!leaveHeightReady.current) {
      leaveHeightReady.current = true;
      setLeaveHeight(next);
      return;
    }
    setLeaveHeight(next);
  }, [composeChip, leaveStep, workForm]);

  useEffect(() => {
    const key = todayKeyKst();
    const [y, m] = key.split("-").map(Number);
    setToday(key);
    setSelected(key);
    setWeekAnchor(key);
    setCursor({ year: y!, month: m! - 1 });
    try {
      setShowBottomList(localStorage.getItem("totd-cal-bottom-list") === "1");
    } catch {
      /* ignore */
    }
  }, []);

  function openWeek(date: string) {
    setSelected(date);
    setWeekAnchor(date);
    setView("week");
    const [y, m] = date.split("-").map(Number);
    setCursor({ year: y!, month: m! - 1 });
    setWorkMode("work");
    setLeaveStep("root");
    setLeaveSlot(null);
    setSourceDay("");
    setTitle("");
    setStartTime("");
    setFormOpen(false);
  }

  function exitBulkMode() {
    setBulkMode(false);
    setBulkSelected([]);
    setBulkKind("day");
  }

  function toggleBulkMode() {
    if (bulkMode) {
      exitBulkMode();
      return;
    }
    setBulkMode(true);
    setBulkSelected([]);
    setBulkKind("day");
    setLayout("calendar");
    setView("month");
  }

  function onDayPress(date: string) {
    if (compOffPickSource) {
      void registerCompOff(date, compOffPickSource);
      return;
    }
    if (!bulkMode) {
      openWeek(date);
      return;
    }
    setBulkSelected((prev) =>
      prev.includes(date)
        ? prev.filter((d) => d !== date)
        : [...prev, date].sort(),
    );
  }

  async function onBulkRegister() {
    if (!from || !to || bulkSelected.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const created: CalendarEvent[] = [];
      const skipped: string[] = [];
      for (const date of bulkSelected) {
        const form = bulkFormForDate(date, bulkKind);
        const kind = workFormToEventKind(form);
        const already = events.some((e) => e.date === date && e.kind === kind);
        if (already) {
          skipped.push(date);
          continue;
        }
        const { event, followUps } = await createEvent({
          date,
          kind,
          title: EVENT_KIND_LABEL[kind],
        });
        created.push(event, ...followUps);
      }
      if (created.length > 0) {
        setEvents((prev) => [...prev, ...created]);
        await reloadBalance(from, to);
      }
      if (created.length === 0 && skipped.length > 0) {
        setError("선택한 날짜에 이미 같은 근무가 있어요.");
      } else if (skipped.length > 0) {
        setError(
          `${created.filter((e, i, arr) => arr.findIndex((x) => x.id === e.id) === i).length}일 등록 · ${skipped.length}일은 이미 있어서 건너뜀`,
        );
      }
      exitBulkMode();
    } catch (error) {
      setError(error instanceof Error ? error.message : "일괄 등록 실패");
    } finally {
      setBusy(false);
    }
  }

  function zoomOut() {
    setView("month");
    setTitle("");
    setStartTime("");
    setSourceDay("");
    resetLeavePicker();
  }

  useEffect(() => {
    if (!selected || view !== "week") return;
    const plan = workChoicesForDay(
      selected,
      previousWorkFormFromEvents(events, selected),
    );
    setWorkForm(plan.defaultForm);
    setWorkMode("work");
    setLeaveStep("root");
    setLeaveSlot(null);
    setSourceDay("");
    setDueOpen(false);
    setDayEventsOpen(false);
    setFormOpen(false);
  }, [selected, view]); // eslint-disable-line react-hooks/exhaustive-deps -- reset picker when day changes

  const leaveWeekAnchor =
    compOffPickSource ||
    (workMode === "leave" && isSubstituteEventKind(activeKind) ? selected : null);

  useEffect(() => {
    if (!leaveWeekAnchor) {
      setWeekDueRef([]);
      return;
    }
    let cancelled = false;
    const keys = weekKeysFor(leaveWeekAnchor);
    const fromKey = keys[0]!;
    const toKey = keys[6]!;
    fetchTasksInRange(fromKey, toKey)
      .then((tasks) => {
        if (cancelled) return;
        const open = tasks.filter(
          (t) =>
            t.status !== "done" &&
            t.dueDate &&
            t.dueDate >= fromKey &&
            t.dueDate <= toKey,
        );
        open.sort((a, b) =>
          (a.dueDate ?? "").localeCompare(b.dueDate ?? "") ||
          (a.time || "").localeCompare(b.time || ""),
        );
        setWeekDueRef(open);
      })
      .catch(() => {
        if (!cancelled) setWeekDueRef([]);
      });
    return () => {
      cancelled = true;
    };
  }, [leaveWeekAnchor]);

  const isWeekScope = FEATURE_CALENDAR_WEEK_VIEW && calScope === "week";
  const activeWeekKeys = useMemo(
    () => (weekAnchor ? weekKeysFor(weekAnchor) : []),
    [weekAnchor],
  );

  const monthFrom = cursor
    ? `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-01`
    : null;
  const lastDay = cursor
    ? new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate()
    : 0;
  const monthTo = cursor
    ? `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`
    : null;
  const from =
    isWeekScope && activeWeekKeys[0] && monthFrom && activeWeekKeys[0] < monthFrom
      ? activeWeekKeys[0]
      : monthFrom;
  const to =
    isWeekScope &&
    activeWeekKeys[6] &&
    monthTo &&
    activeWeekKeys[6] > monthTo
      ? activeWeekKeys[6]
      : monthTo;

  const scheduleImport = useScheduleImport({
    year: cursor?.year ?? 2025,
    monthIndex: cursor?.month ?? 0,
    setError,
    onImported: (created) => {
      setEvents((prev) => [...prev, ...created]);
      if (from && to) void reloadBalance(from, to);
    },
  });

  async function reloadBalance(rangeFrom: string, rangeTo: string) {
    const data = await fetchLeaveBalance(rangeFrom, rangeTo);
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
      fetchTasksInRange(from, to),
      fetchTaskLabels().catch(() => [] as TaskLabelDto[]),
    ])
      .then(([dayRows, eventRows, leave, tasks, labels]) => {
        if (cancelled) return;
        setDays(dayRows);
        setEvents(eventRows);
        setTimelineTasks(tasks);
        setTaskLabels(labels);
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
    Promise.all([fetchDay(selected), fetchUpcomingDueTasks()])
      .then(([log, upcoming]) => {
        if (cancelled) return;
        setDetail(log);
        const byId = new Map<string, Task>();
        for (const task of [...log.tasks, ...upcoming]) {
          if (task.status === "done") continue;
          if (!task.dueDate || task.dueDate > selected) continue;
          byId.set(task.id, task);
        }
        setDuePeekTasks(
          [...byId.values()].sort((a, b) => {
            const byDue = (a.dueDate ?? "").localeCompare(b.dueDate ?? "");
            if (byDue !== 0) return byDue;
            return (a.time || "99:99").localeCompare(b.time || "99:99");
          }),
        );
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

  const visibleEvents = useMemo(
    () => events.filter((e) => eventCategory(e.kind) === "work"),
    [events],
  );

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
    if (isWeekScope && activeWeekKeys.length === 7) {
      const start = activeWeekKeys[0]!;
      const end = activeWeekKeys[6]!;
      return [...visibleEvents]
        .filter((e) => e.date >= start && e.date <= end)
        .sort((a, b) => {
          const byDate = a.date.localeCompare(b.date);
          if (byDate !== 0) return byDate;
          return (a.startTime || "").localeCompare(b.startTime || "");
        });
    }
    const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`;
    return [...visibleEvents]
      .filter((e) => e.date.startsWith(monthPrefix))
      .sort((a, b) => {
        const byDate = a.date.localeCompare(b.date);
        if (byDate !== 0) return byDate;
        return (a.startTime || "").localeCompare(b.startTime || "");
      });
  }, [visibleEvents, cursor, isWeekScope, activeWeekKeys]);

  const labelById = useMemo(() => {
    const map = new Map<string, TaskLabelDto>();
    for (const label of taskLabels) map.set(label.id, label);
    return map;
  }, [taskLabels]);

  const timelineRows = useMemo(() => {
    const rangeStart =
      isWeekScope && activeWeekKeys.length === 7
        ? activeWeekKeys[0]!
        : monthFrom;
    const rangeEnd =
      isWeekScope && activeWeekKeys.length === 7
        ? activeWeekKeys[6]!
        : monthTo;
    if (!rangeStart || !rangeEnd) {
      return [] as {
        date: string;
        work: CalendarEvent[];
        tasks: Task[];
      }[];
    }

    const workMap = new Map<string, CalendarEvent[]>();
    for (const event of monthAgenda) {
      if (eventCategory(event.kind) !== "work") continue;
      const list = workMap.get(event.date) ?? [];
      list.push(event);
      workMap.set(event.date, list);
    }

    const taskMap = new Map<string, Task[]>();
    for (const task of timelineTasks) {
      const date = task.scheduledDate || task.dueDate || task.day || null;
      if (!date || date < rangeStart || date > rangeEnd) continue;
      const list = taskMap.get(date) ?? [];
      list.push(task);
      taskMap.set(date, list);
    }

    const dates: string[] =
      isWeekScope && activeWeekKeys.length === 7
        ? [...activeWeekKeys]
        : (() => {
            const out: string[] = [];
            let cursorDate = rangeStart;
            while (cursorDate <= rangeEnd) {
              out.push(cursorDate);
              cursorDate = shiftDateKey(cursorDate, 1);
            }
            return out;
          })();

    return dates.map((date) => {
      const work = [...(workMap.get(date) ?? [])].sort((a, b) =>
        (a.startTime || "").localeCompare(b.startTime || ""),
      );
      const tasks = [...(taskMap.get(date) ?? [])]
        .filter((task) => {
          if (timelineLabelFilter === "all") return true;
          if (timelineLabelFilter === "none") return !task.labelId;
          return task.labelId === timelineLabelFilter;
        })
        .sort((a, b) => {
          const ta =
            a.scheduledTime ||
            a.time ||
            (a.status === "done" ? "99:99" : "00:00");
          const tb =
            b.scheduledTime ||
            b.time ||
            (b.status === "done" ? "99:99" : "00:00");
          const byTime = ta.localeCompare(tb);
          if (byTime !== 0) return byTime;
          return a.sortOrder - b.sortOrder;
        });
      return { date, work, tasks };
    });
  }, [
    monthAgenda,
    timelineTasks,
    timelineLabelFilter,
    isWeekScope,
    activeWeekKeys,
    monthFrom,
    monthTo,
  ]);

  function shiftMonth(delta: number) {
    if (!cursor) return;
    const date = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
    const nextYear = date.getUTCFullYear();
    const nextMonth = date.getUTCMonth();
    setCursor({ year: nextYear, month: nextMonth });
    setWeekAnchor(
      `${nextYear}-${String(nextMonth + 1).padStart(2, "0")}-01`,
    );
    setView("month");
  }

  function shiftPeriod(delta: number) {
    if (isWeekScope && weekAnchor) {
      const next = shiftDateKey(weekAnchor, delta * 7);
      setWeekAnchor(next);
      const [y, m] = next.split("-").map(Number);
      if (y && m) setCursor({ year: y, month: m - 1 });
      setView("month");
      return;
    }
    shiftMonth(delta);
  }

  function jumpToToday() {
    if (!today) return;
    setWeekAnchor(today);
    setSelected(today);
    const [y, m] = today.split("-").map(Number);
    if (y && m) setCursor({ year: y, month: m - 1 });
  }

  async function onAddEvent() {
    if (!selected || !from || !to) return;
    if (activeCompose === "personal" && !title.trim()) {
      setError("개인 일정 제목을 적어 주세요.");
      return;
    }
    if (
      activeCompose === "work" &&
      workMode === "work" &&
      (workPlan.locked ? "night_out" : workForm) === "other" &&
      !title.trim()
    ) {
      setError("기타는 메모에 내용을 적어 주세요.");
      return;
    }
    if (activeCompose === "personal") {
      const conflict = personalConflictsWithWork(
        selected,
        startTime,
        events.filter((e) => e.date === selected),
      );
      if (conflict) {
        setError(conflict);
        return;
      }
    }
    if (activeCompose === "work" && workMode === "leave" && !canAddLeave) {
      setError("휴무 종류를 끝까지 골라 주세요.");
      return;
    }
    if (needsSource && !sourceDay) {
      setError("어느 날 근무의 대체휴무인지 날짜를 골라 주세요.");
      return;
    }
    const nextKind =
      activeCompose === "personal" ? ("personal" as const) : activeKind;
    const nextForm =
      activeCompose === "work" && workMode === "work" && workPlan.locked
        ? "night_out"
        : workForm;
    const kindToSave =
      activeCompose === "personal"
        ? nextKind
        : workFormToEventKind(
            activeCompose === "work" && workMode === "work"
              ? nextForm
              : workForm,
          );
    if (activeCompose === "work" && workMode === "leave") {
      const rule = guardLeaveRules(selected, kindToSave, events);
      if (rule) {
        setError(rule);
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const { event, followUps } = await createEvent({
        date: selected,
        kind: kindToSave,
        title:
          title.trim() ||
          (kindToSave === "personal"
            ? "개인 일정"
            : EVENT_KIND_LABEL[kindToSave]),
        sourceDay: needsSource ? sourceDay : null,
        startTime: activeCompose === "personal" ? startTime : "",
        leaveSlot:
          activeCompose === "work" &&
          workMode === "leave" &&
          needsLeaveSlot(workForm)
            ? leaveSlot
            : null,
      });
      setEvents((prev) => [...prev, event, ...followUps]);
      setTitle("");
      setStartTime("");
      setSourceDay("");
      setLeaveSlot(null);
      await reloadBalance(from, to);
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
      {scheduleImport.fileInput}
      <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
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
            onClick={() => shiftPeriod(-1)}
            aria-label={isWeekScope ? "이전 주" : "이전 달"}
          >
            <ChevronLeft />
          </Button>
        )}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
          <p className="truncate text-center text-[15px] font-bold tabular-nums text-[#191F28]">
            {view === "week"
              ? formatKoreanDate(selected)
              : isWeekScope && activeWeekKeys.length === 7
                ? `${shortMd(activeWeekKeys[0]!)} ~ ${shortMd(activeWeekKeys[6]!)}`
                : `${cursor.year}년 ${cursor.month + 1}월`}
          </p>
          {view === "month" &&
          isWeekScope &&
          activeWeekKeys.length === 7 &&
          !activeWeekKeys.includes(today) ? (
            <button
              type="button"
              onClick={jumpToToday}
              className="shrink-0 rounded-lg bg-[#E8F3FF] px-2 py-0.5 text-[11px] font-bold text-[#1B64DA] hover:bg-[#D7E9FF]"
            >
              오늘
            </button>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <ScheduleImportCamButton
            busy={scheduleImport.busy}
            onClick={scheduleImport.openPicker}
          />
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
              onClick={() => shiftPeriod(1)}
              aria-label={isWeekScope ? "다음 주" : "다음 달"}
            >
              <ChevronRight />
            </Button>
          )}
        </div>
      </div>

      {scheduleImport.pendingFile ? (
        <ScheduleImportConsent
          fileName={scheduleImport.pendingFile.name}
          checked={scheduleImport.consentChecked}
          onCheckedChange={scheduleImport.setConsentChecked}
          personName={scheduleImport.personName}
          onPersonNameChange={scheduleImport.setPersonName}
          busy={scheduleImport.busy}
          onCancel={scheduleImport.cancelPending}
          onConfirm={() => void scheduleImport.confirmAndAnalyze()}
        />
      ) : null}

      {scheduleImport.draft ? (
        <ScheduleImportDraft
          draft={scheduleImport.draft}
          selected={scheduleImport.selected}
          setSelected={scheduleImport.setSelected}
          busy={scheduleImport.busy}
          onCancel={scheduleImport.clearDraft}
          onApply={() => void scheduleImport.applySelected()}
        />
      ) : null}

      {view === "month" ? (
        <div className="flex items-center gap-2 px-5 pb-2">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1">
            {LAYOUTS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setLayout(tab.id);
                    if (tab.id === "schedule" && FEATURE_CALENDAR_WEEK_VIEW) {
                      setCalScope("week");
                      if (today) setWeekAnchor(today);
                    }
                    if (tab.id !== "calendar" && bulkMode) exitBulkMode();
                  }}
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
          {FEATURE_CALENDAR_WEEK_VIEW ? (
            <div className="inline-flex shrink-0 gap-0.5 rounded-2xl bg-[#F2F4F6] p-1">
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
                    "rounded-xl px-3 py-1.5 text-[12px] font-bold transition-colors",
                    calScope === opt.id
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#8B95A1]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {compOffPickSource ? (
        <div className="mx-4 mb-2 rounded-2xl bg-[#E4F6FB] px-3 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-[#0B8FB8]">
                대체휴무 날짜 고르기
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#4E5968]">
                {shortWeekdayLabel(compOffPickSource)} 근무 대체 · 평일을
                달력에서 눌러 주세요
                {suggestedCompOff[0]
                  ? ` · 추천 ${shortWeekdayLabel(suggestedCompOff[0].date)}`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={cancelCompOffPick}
              className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8B95A1]"
            >
              취소
            </button>
          </div>
          {suggestedCompOff.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {suggestedCompOff.map((s) => (
                <button
                  key={s.date}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void registerCompOff(s.date, compOffPickSource)
                  }
                  className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B8FB8]"
                >
                  추천 {shortWeekdayLabel(s.date)}
                </button>
              ))}
            </div>
          ) : null}
          <div className="mt-2 rounded-xl bg-white/90 px-2.5 py-2">
            <p className="text-[10px] font-bold text-[#8B95A1]">
              그주 마감 {weekDueRef.length}건
            </p>
            {weekDueRef.length === 0 ? (
              <p className="mt-1 text-[11px] text-[#B0B8C1]">
                그주에 남은 마감 없어요
              </p>
            ) : (
              <ul className="mt-1 max-h-24 space-y-1 overflow-y-auto">
                {weekDueRef.slice(0, 6).map((task) => (
                  <li
                    key={task.id}
                    className="truncate text-[11px] text-[#4E5968]"
                  >
                    <span className="mr-1 font-bold tabular-nums text-[#3182F6]">
                      {(task.dueDate ?? "").slice(5).replace("-", ".")}
                      {task.time ? ` ${task.time}` : ""}
                    </span>
                    {task.title}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {view === "month" ? (
        <div
          key={`month-${layout}`}
          className="totd-zoom flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
          <div className="shrink-0 px-4 pb-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveBalance((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[12px] font-bold transition-colors",
                    showLeaveBalance
                      ? "bg-[#3182F6] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
                  )}
                >
                  연차보기
                </button>
                {layout === "calendar" ? (
                  <button
                    type="button"
                    onClick={toggleBulkMode}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[12px] font-bold transition-colors",
                      bulkMode
                        ? "bg-[#3182F6] text-white"
                        : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    <CheckSquare className="size-3.5" />
                    일괄등록
                  </button>
                ) : null}
                {bulkMode ? (
                  <p className="min-w-0 flex-1 truncate text-[11px] font-medium text-[#8B95A1]">
                    날짜를 눌러 선택하세요
                  </p>
                ) : null}
              </div>
              {showLeaveBalance && balance ? (
                <div className="mt-2 rounded-2xl bg-[#F2F8FF] px-3 py-2.5">
                  <p className="text-[13px] font-bold text-[#191F28]">
                    연차 {formatLeaveDays(balance.remaining.annual)}
                  </p>
                  <p className="mt-0.5 text-[12px] font-semibold text-[#4E5968]">
                    대체휴무 {formatSubBuckets(balance.remaining.sub)}
                  </p>
                  <p className="mt-1 text-[10px] leading-snug text-[#8B95A1]">
                    기초값 변경은 설정 탭에서 할 수 있어요.
                  </p>
                </div>
              ) : null}
            </div>

          {layout === "calendar" ? (
            <div className="shrink-0 px-4 pb-2">
              {bulkMode ? (
                <div className="mb-2 rounded-2xl bg-[#F2F8FF] px-3 py-2.5">
                  <p className="text-[12px] font-bold text-[#191F28]">
                    {bulkSelected.length}일 선택
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "day" as const, label: "일근" },
                        { id: "night" as const, label: "야근" },
                        { id: "other" as const, label: "기타" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBulkKind(opt.id)}
                        className={cn(
                          "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                          bulkKind === opt.id
                            ? "bg-[#191F28] text-white"
                            : "bg-white text-[#4E5968]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] leading-snug text-[#8B95A1]">
                    주말 일근은 재택으로 들어가요. 일요일 야근이면 월요일 야출도
                    자동 등록돼요.
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button
                      type="button"
                      disabled={busy}
                      className="h-9 flex-1 rounded-xl bg-[#F2F4F6] text-[12px] font-semibold text-[#4E5968] hover:bg-[#E5E8EB]"
                      onClick={exitBulkMode}
                    >
                      취소
                    </Button>
                    <Button
                      type="button"
                      disabled={busy || bulkSelected.length === 0}
                      className="h-9 flex-1 rounded-xl bg-[#3182F6] text-[12px] font-semibold text-white hover:bg-[#1B64DA] disabled:opacity-40"
                      onClick={() => void onBulkRegister()}
                    >
                      {busy ? "등록 중…" : `${bulkSelected.length}일 등록`}
                    </Button>
                  </div>
                </div>
              ) : null}
              {isWeekScope && activeWeekKeys.length === 7 ? (
                <div className="grid grid-cols-7 border-b border-[#E5E8EB]/70 pb-2">
                  {activeWeekKeys.map((date, idx) => {
                    const meta = byDate.get(date);
                    const level = busyLevel(meta?.taskCount ?? 0);
                    const dayEvents = allEventsByDate.get(date) ?? [];
                    const tags = dayCellTags(dayEvents, true, false);
                    const isToday = date === today;
                    const isBulkPick = bulkMode && bulkSelected.includes(date);
                    const hasAny =
                      tags.length > 0 ||
                      level !== "empty" ||
                      (meta?.dueOpenCount ?? 0) > 0;
                    const busyDot = BUSY_DOT[level];
                    const isSun = idx === 0;
                    const isSat = idx === 6;
                    return (
                      <button
                        key={`wk-${date}`}
                        type="button"
                        onClick={() => onDayPress(date)}
                        className={cn(
                          "relative flex min-h-[64px] flex-col items-center justify-start gap-1 rounded-xl px-0.5 py-1.5 transition-colors hover:bg-[#F7F8FA] active:scale-95",
                          isBulkPick && "bg-[#F2F4F6] ring-1 ring-[#191F28]/30",
                        )}
                      >
                        <span
                          className={cn(
                            "text-[10.5px] font-semibold leading-none",
                            isSun
                              ? "text-[#F04452] dark:text-[#FF6B78]"
                              : isSat
                                ? "text-[#3182F6] dark:text-[#60A5FA]"
                                : "text-[#8B95A1]",
                          )}
                        >
                          {WEEKDAYS[idx]}
                        </span>
                        <span
                          className={cn(
                            "grid size-[28px] place-items-center rounded-full text-[13px] leading-none tabular-nums transition-colors",
                            isBulkPick
                              ? "bg-[#191F28] font-bold text-white"
                              : isToday
                                ? "bg-[#3182F6] font-bold text-white"
                                : hasAny
                                  ? cn(
                                      "font-bold",
                                      isSun
                                        ? "text-[#F04452] dark:text-[#FF6B78]"
                                        : isSat
                                          ? "text-[#3182F6] dark:text-[#60A5FA]"
                                          : "text-[#191F28]",
                                    )
                                  : cn(
                                      "font-medium",
                                      isSun
                                        ? "text-[#F04452] dark:text-[#FF6B78]"
                                        : isSat
                                          ? "text-[#3182F6] dark:text-[#60A5FA]"
                                          : "text-[#4E5968]",
                                    ),
                          )}
                        >
                          {Number(date.slice(8))}
                        </span>
                        {tags.length > 0 ? (
                          <span className="flex w-full flex-col items-center gap-0.5 px-0.5">
                            {tags.map((tag) => (
                              <span
                                key={tag.key}
                                className={cn(
                                  "w-full truncate rounded-[4px] px-1 py-px text-center text-[8.5px] font-bold leading-tight tracking-tight",
                                  KIND_TONE[tag.kind],
                                )}
                              >
                                {tag.label}
                              </span>
                            ))}
                          </span>
                        ) : null}
                        {(meta?.dueOpenCount ?? 0) > 0 ||
                        (tags.length === 0 && busyDot) ? (
                          <span
                            className="mt-auto flex h-[5px] items-center justify-center gap-0.5"
                            aria-hidden
                          >
                            {(meta?.dueOpenCount ?? 0) > 0 ? (
                              <span
                                className="size-[4px] rounded-full bg-[#3182F6]"
                                title={`마감 할 일 ${meta?.dueOpenCount}개`}
                              />
                            ) : null}
                            {tags.length === 0 &&
                            busyDot &&
                            (meta?.dueOpenCount ?? 0) === 0 ? (
                              <span
                                className={cn("size-[4px] rounded-full", busyDot)}
                              />
                            ) : null}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="border-b border-[#E5E8EB]/70 pb-2">
                  <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold">
                    {WEEKDAYS.map((day, idx) => (
                      <div
                        key={day}
                        className={cn(
                          "py-0.5",
                          idx === 0
                            ? "text-[#F04452] dark:text-[#FF6B78]"
                            : idx === 6
                              ? "text-[#3182F6] dark:text-[#60A5FA]"
                              : "text-[#8B95A1]",
                        )}
                      >
                        {day}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-y-1">
                    {cells.map((date, index) => {
                      if (!date)
                        return (
                          <div
                            key={`blank-${index}`}
                            className="h-[clamp(50px,12vw,60px)]"
                          />
                        );
                      const meta = byDate.get(date);
                      const level = busyLevel(meta?.taskCount ?? 0);
                      const dayEvents = allEventsByDate.get(date) ?? [];
                      const tags = dayCellTags(dayEvents, true, false);
                      const isToday = date === today;
                      const inMonth =
                        Number(date.slice(5, 7)) === cursor.month + 1;
                      const isBulkPick =
                        bulkMode && bulkSelected.includes(date);
                      const hasAny =
                        tags.length > 0 ||
                        level !== "empty" ||
                        (meta?.dueOpenCount ?? 0) > 0;
                      const busyDot = BUSY_DOT[level];
                      const col = index % 7;
                      const isSun = col === 0;
                      const isSat = col === 6;
                      const isCompSuggest =
                        Boolean(compOffPickSource) &&
                        suggestedCompOffSet.has(date);
                      const isCompPickMode = Boolean(compOffPickSource);
                      const isCompWeekendBlocked =
                        isCompPickMode && isWeekendKst(date);
                      return (
                        <button
                          key={date}
                          type="button"
                          onClick={() => onDayPress(date)}
                          disabled={busy && isCompPickMode}
                          className={cn(
                            "relative flex h-[clamp(50px,12vw,60px)] flex-col items-center justify-start gap-0.5 rounded-xl px-0.5 pt-1 pb-0.5 transition-colors hover:bg-[#F7F8FA] active:scale-95",
                            isBulkPick && "bg-[#F2F4F6] ring-1 ring-[#191F28]/30",
                            isCompSuggest &&
                              "bg-[#E4F6FB] ring-1 ring-[#0B8FB8]/40",
                            isCompWeekendBlocked && "opacity-30",
                            !inMonth && "opacity-35",
                          )}
                        >
                          <span
                            className={cn(
                              "grid size-[24px] shrink-0 place-items-center rounded-full text-[12.5px] leading-none tabular-nums transition-colors",
                              isBulkPick
                                ? "bg-[#191F28] font-bold text-white"
                                : isCompSuggest
                                  ? "bg-[#0B8FB8] font-bold text-white"
                                  : isToday
                                    ? "bg-[#3182F6] font-bold text-white"
                                    : hasAny
                                      ? cn(
                                          "font-bold",
                                          isSun
                                            ? "text-[#F04452] dark:text-[#FF6B78]"
                                            : isSat
                                              ? "text-[#3182F6] dark:text-[#60A5FA]"
                                              : "text-[#191F28]",
                                        )
                                      : cn(
                                          "font-medium",
                                          isSun
                                            ? "text-[#F04452] dark:text-[#FF6B78]"
                                            : isSat
                                              ? "text-[#3182F6] dark:text-[#60A5FA]"
                                              : "text-[#4E5968]",
                                        ),
                            )}
                          >
                            {Number(date.slice(8))}
                          </span>
                          {tags.length > 0 ? (
                            <span className="flex w-full flex-col items-center gap-0.5 px-0.5">
                              {tags.map((tag) => (
                                <span
                                  key={tag.key}
                                  className={cn(
                                    "w-full truncate rounded-[4px] px-1 py-px text-center text-[8.5px] font-bold leading-tight tracking-tight",
                                    KIND_TONE[tag.kind],
                                  )}
                                >
                                  {tag.label}
                                </span>
                              ))}
                            </span>
                          ) : null}
                          {(meta?.dueOpenCount ?? 0) > 0 ||
                          (tags.length === 0 && busyDot) ? (
                            <span
                              className="mt-auto flex h-[5px] items-center justify-center gap-0.5"
                              aria-hidden
                            >
                              {(meta?.dueOpenCount ?? 0) > 0 ? (
                                <span
                                  className="size-[4px] rounded-full bg-[#3182F6]"
                                  title={`마감 할 일 ${meta?.dueOpenCount}개`}
                                />
                              ) : null}
                              {tags.length === 0 &&
                              busyDot &&
                              (meta?.dueOpenCount ?? 0) === 0 ? (
                                <span
                                  className={cn(
                                    "size-[4px] rounded-full",
                                    busyDot,
                                  )}
                                />
                              ) : null}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : null}

          <div
            className={cn(
              "mb-3 space-y-1",
              layout === "calendar" ? "mx-4 mt-1" : "mx-3 mt-0",
            )}
          >
            {layout === "schedule" ? (
              timelineRows.length === 0 ? (
                <p className="px-1 py-8 text-center text-[13px] text-[#8B95A1]">
                  {isWeekScope
                    ? "이번 주 근무·할 일 흐름이 없어요."
                    : "이번 달 근무·할 일 흐름이 없어요."}
                </p>
              ) : (
                <div className="space-y-2">
                {taskLabels.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                    <span className="text-[11px] font-bold text-[#8B95A1]">
                      할 일
                    </span>
                    <button
                      type="button"
                      onClick={() => setTimelineLabelFilter("all")}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors",
                        timelineLabelFilter === "all"
                          ? "bg-[#191F28] text-white"
                          : "bg-[#F2F4F6] text-[#8B95A1]",
                      )}
                    >
                      전체
                    </button>
                    {taskLabels.map((label) => (
                      <button
                        key={label.id}
                        type="button"
                        onClick={() =>
                          setTimelineLabelFilter((prev) =>
                            prev === label.id ? "all" : label.id,
                          )
                        }
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors",
                          timelineLabelFilter === label.id
                            ? "text-white"
                            : "bg-[#F2F4F6] text-[#4E5968]",
                        )}
                        style={
                          timelineLabelFilter === label.id
                            ? { backgroundColor: label.color }
                            : undefined
                        }
                      >
                        <span
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: label.color }}
                        />
                        {label.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setTimelineLabelFilter((prev) =>
                          prev === "none" ? "all" : "none",
                        )
                      }
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors",
                        timelineLabelFilter === "none"
                          ? "bg-[#4E5968] text-white"
                          : "bg-[#F2F4F6] text-[#8B95A1]",
                      )}
                    >
                      미분류
                    </button>
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1">
                  {(
                    [
                      { id: "focus" as const, label: "A 포커스" },
                      { id: "rails" as const, label: "B 레일" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimelineStyle(opt.id)}
                      aria-pressed={timelineStyle === opt.id}
                      className={cn(
                        "rounded-xl py-1.5 text-[12px] font-bold transition-colors",
                        timelineStyle === opt.id
                          ? "bg-white text-[#191F28] shadow-sm"
                          : "text-[#8B95A1]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {timelineStyle === "focus" ? (
                  <div className="space-y-3">
                    <div className="-mx-0.5 overflow-x-auto pb-1">
                      <div className="flex min-w-max gap-1.5 px-0.5">
                        {timelineRows.map(({ date, work, tasks }) => {
                          const dow = new Date(
                            Date.UTC(
                              Number(date.slice(0, 4)),
                              Number(date.slice(5, 7)) - 1,
                              Number(date.slice(8)),
                            ),
                          ).getUTCDay();
                          const weekday = WEEKDAYS[dow]!;
                          const isSun = dow === 0;
                          const isSat = dow === 6;
                          const selected =
                            (timelineFocusDate ?? today) === date;
                          const openCount = tasks.filter(
                            (t) => t.status !== "done",
                          ).length;
                          return (
                            <button
                              key={date}
                              type="button"
                              onClick={() => setTimelineFocusDate(date)}
                              className={cn(
                                "flex w-[4.4rem] shrink-0 flex-col items-center gap-1 rounded-2xl border px-1 py-2",
                                selected
                                  ? "border-[#3182F6] bg-[#F0F6FF]"
                                  : "border-[#E5E8EB] bg-white",
                              )}
                            >
                              <span
                                className={cn(
                                  "text-[11px] font-bold leading-none",
                                  isSun
                                    ? "text-[#F04452]"
                                    : isSat
                                      ? "text-[#3182F6]"
                                      : "text-[#8B95A1]",
                                )}
                              >
                                {weekday}
                              </span>
                              <span
                                className={cn(
                                  "grid size-7 place-items-center rounded-full text-[14px] font-extrabold tabular-nums",
                                  date === today
                                    ? "bg-[#3182F6] text-white"
                                    : "text-[#191F28]",
                                )}
                              >
                                {Number(date.slice(8))}
                              </span>
                              <span className="flex min-h-[1.1rem] flex-wrap justify-center gap-0.5">
                                {work.slice(0, 2).map((event) => (
                                  <span
                                    key={event.id}
                                    className={cn(
                                      "rounded px-1 py-px text-[9px] font-extrabold leading-none",
                                      agendaRowClass(event.kind),
                                    )}
                                  >
                                    {KIND_SHORT[event.kind]}
                                  </span>
                                ))}
                              </span>
                              <span className="text-[10px] font-bold text-[#8B95A1]">
                                {openCount > 0 ? `할일 ${openCount}` : "—"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {(() => {
                      const focus =
                        timelineRows.find(
                          (row) =>
                            row.date === (timelineFocusDate ?? today),
                        ) ?? timelineRows[0];
                      if (!focus) return null;
                      const dow = new Date(
                        Date.UTC(
                          Number(focus.date.slice(0, 4)),
                          Number(focus.date.slice(5, 7)) - 1,
                          Number(focus.date.slice(8)),
                        ),
                      ).getUTCDay();
                      return (
                        <div className="rounded-2xl border border-[#E5E8EB] bg-white px-3 py-3">
                          <div className="mb-2 flex items-baseline justify-between gap-2">
                            <p className="text-[15px] font-extrabold text-[#191F28]">
                              {Number(focus.date.slice(5, 7))}.
                              {focus.date.slice(8)} {WEEKDAYS[dow]}
                            </p>
                            <button
                              type="button"
                              onClick={() => openWeek(focus.date)}
                              className="text-[12px] font-bold text-[#3182F6]"
                            >
                              근무 수정
                            </button>
                          </div>
                          {focus.work.length > 0 ? (
                            <div className="mb-2 flex flex-wrap gap-1.5">
                              {focus.work.map((event) => (
                                <span
                                  key={event.id}
                                  className={cn(
                                    "rounded-lg px-2 py-1 text-[12px] font-extrabold",
                                    agendaRowClass(event.kind),
                                  )}
                                >
                                  {KIND_SHORT[event.kind]}
                                  {event.leaveSlot
                                    ? ` · ${SLOT_LABEL[event.leaveSlot]}`
                                    : ""}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="mb-2 text-[12px] text-[#B0B8C1]">
                              근무 일정 없음
                            </p>
                          )}
                          <ul className="space-y-1.5">
                            {focus.tasks.length === 0 ? (
                              <li className="py-4 text-center text-[13px] text-[#8B95A1]">
                                이 날 할 일이 없어요.
                              </li>
                            ) : (
                              focus.tasks.map((task) => {
                                const label = task.labelId
                                  ? labelById.get(task.labelId)
                                  : undefined;
                                const when =
                                  task.scheduledTime ||
                                  (task.dueDate === focus.date && task.time
                                    ? task.time
                                    : "");
                                return (
                                  <li
                                    key={task.id}
                                    className={cn(
                                      "rounded-xl border border-[#EEF0F3] bg-[#F7F8FA] px-3 py-2",
                                      task.status === "done" && "opacity-50",
                                    )}
                                    style={
                                      label
                                        ? {
                                            borderLeftWidth: 4,
                                            borderLeftColor: label.color,
                                          }
                                        : undefined
                                    }
                                  >
                                    <p
                                      className={cn(
                                        "text-[14px] font-bold leading-snug text-[#191F28]",
                                        task.status === "done" &&
                                          "line-through text-[#8B95A1]",
                                      )}
                                    >
                                      {task.title}
                                    </p>
                                    {when || label ? (
                                      <p className="mt-0.5 text-[12px] font-semibold text-[#8B95A1]">
                                        {[
                                          when ? formatHm(when) : null,
                                          label?.name ?? null,
                                        ]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </p>
                                    ) : null}
                                  </li>
                                );
                              })
                            )}
                          </ul>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                <div
                  className="-mx-0.5 overflow-x-auto pb-3"
                  ref={(node) => {
                    if (!node || !today) return;
                    const target = node.querySelector<HTMLElement>(
                      `[data-timeline-date="${today}"]`,
                    );
                    if (!target) return;
                    const left =
                      target.offsetLeft -
                      Math.max(0, (node.clientWidth - target.offsetWidth) / 2);
                    node.scrollLeft = Math.max(0, left);
                  }}
                >
                  <div className="flex min-w-max gap-2 px-0.5">
                    {timelineRows.map(({ date, work, tasks }) => {
                      const dow = new Date(
                        Date.UTC(
                          Number(date.slice(0, 4)),
                          Number(date.slice(5, 7)) - 1,
                          Number(date.slice(8)),
                        ),
                      ).getUTCDay();
                      const weekday = WEEKDAYS[dow]!;
                      const isSun = dow === 0;
                      const isSat = dow === 6;
                      const isTodayCol = date === today;
                      return (
                        <section
                          key={date}
                          data-timeline-date={date}
                          className={cn(
                            "flex w-[8.25rem] shrink-0 flex-col rounded-2xl border bg-white",
                            isTodayCol
                              ? "border-[#3182F6] shadow-[0_0_0_1px_rgba(49,130,246,0.15)]"
                              : "border-[#E5E8EB]",
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => openWeek(date)}
                            className={cn(
                              "flex w-full flex-col items-center gap-0.5 rounded-t-2xl border-b px-1 py-2 text-center",
                              isTodayCol
                                ? "border-[#DCEBFF] bg-[#F0F6FF]"
                                : "border-[#F2F4F6] bg-[#FAFBFC]",
                            )}
                          >
                            <span
                              className={cn(
                                "text-[11px] font-bold leading-none",
                                isSun
                                  ? "text-[#F04452]"
                                  : isSat
                                    ? "text-[#3182F6]"
                                    : "text-[#8B95A1]",
                              )}
                            >
                              {weekday}
                            </span>
                            <span
                              className={cn(
                                "mt-1 grid size-8 place-items-center rounded-full text-[15px] font-extrabold tabular-nums leading-none",
                                isTodayCol
                                  ? "bg-[#3182F6] text-white"
                                  : isSun
                                    ? "text-[#F04452]"
                                    : isSat
                                      ? "text-[#3182F6]"
                                      : "text-[#191F28]",
                              )}
                            >
                              {Number(date.slice(8))}
                            </span>
                          </button>

                          <div className="border-b border-[#F2F4F6] bg-[#FAFBFC] px-1.5 py-1.5">
                            <p className="mb-1 text-[10px] font-bold text-[#8B95A1]">
                              근무
                            </p>
                            <div className="flex min-h-[2.4rem] flex-col gap-1">
                              {work.length === 0 ? (
                                <span className="text-[11px] text-[#C4CAD2]">
                                  —
                                </span>
                              ) : (
                                work.map((event) => (
                                  <button
                                    key={event.id}
                                    type="button"
                                    onClick={() => openWeek(event.date)}
                                    className={cn(
                                      "w-full rounded-lg px-1.5 py-1 text-left text-[12px] font-extrabold leading-tight active:scale-[0.98]",
                                      agendaRowClass(event.kind),
                                    )}
                                  >
                                    {KIND_SHORT[event.kind]}
                                    {event.leaveSlot
                                      ? `·${SLOT_LABEL[event.leaveSlot]}`
                                      : ""}
                                  </button>
                                ))
                              )}
                            </div>
                          </div>

                          <div className="flex flex-1 flex-col gap-1.5 p-1.5">
                            <p className="text-[10px] font-bold text-[#8B95A1]">
                              할 일
                            </p>
                            {tasks.length === 0 ? (
                              <p className="px-1 py-2 text-[11px] text-[#C4CAD2]">
                                —
                              </p>
                            ) : (
                              tasks.map((task) => {
                                const label = task.labelId
                                  ? labelById.get(task.labelId)
                                  : undefined;
                                const when =
                                  task.scheduledTime ||
                                  (task.dueDate === date && task.time
                                    ? task.time
                                    : "");
                                return (
                                  <button
                                    key={task.id}
                                    type="button"
                                    onClick={() => openWeek(date)}
                                    className={cn(
                                      "w-full rounded-xl border border-[#EEF0F3] bg-[#F7F8FA] px-1.5 py-1.5 text-left active:scale-[0.98]",
                                      task.status === "done" && "opacity-45",
                                    )}
                                    style={
                                      label
                                        ? {
                                            borderLeftWidth: 3,
                                            borderLeftColor: label.color,
                                          }
                                        : undefined
                                    }
                                  >
                                    <span
                                      className={cn(
                                        "block text-[12px] font-bold leading-snug text-[#191F28] break-words",
                                        task.status === "done" &&
                                          "line-through text-[#8B95A1]",
                                      )}
                                    >
                                      {task.title}
                                    </span>
                                    {when || label ? (
                                      <span className="mt-0.5 block text-[10px] font-semibold text-[#8B95A1]">
                                        {[
                                          when ? formatHm(when) : null,
                                          label?.name ?? null,
                                        ]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </span>
                                    ) : null}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                </div>
                )}
                </div>
              )
            ) : isWeekScope && activeWeekKeys.length === 7 ? (
              <div className="mt-1 overflow-hidden rounded-2xl border border-[#EEF0F3] bg-white divide-y divide-[#F2F4F6]">
                {activeWeekKeys.map((date, idx) => {
                  const dayEvents = eventsByDate.get(date) ?? [];
                  const meta = byDate.get(date);
                  const isToday = date === today;
                  const isSun = idx === 0;
                  const isSat = idx === 6;
                  return (
                    <button
                      key={`wk-row-${date}`}
                      type="button"
                      onClick={() => onDayPress(date)}
                      className={cn(
                        "flex w-full items-stretch text-left transition-colors hover:bg-[#F7F8FA]",
                        isToday && "bg-[#F7FAFF]",
                      )}
                    >
                      <div
                        className={cn(
                          "flex w-[56px] shrink-0 items-center justify-center gap-1 border-r border-[#F2F4F6] px-1.5 py-2",
                          isToday && "border-r-[#DCEBFF]",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-[22px] place-items-center rounded-full text-[12px] leading-none font-bold tabular-nums",
                            isToday
                              ? "bg-[#3182F6] text-white"
                              : isSun
                                ? "text-[#F04452] dark:text-[#FF6B78]"
                                : isSat
                                  ? "text-[#3182F6] dark:text-[#60A5FA]"
                                  : "text-[#191F28]",
                          )}
                        >
                          {Number(date.slice(8))}
                        </span>
                        <span
                          className={cn(
                            "text-[10px] font-semibold leading-none",
                            isToday
                              ? "text-[#3182F6]"
                              : isSun
                                ? "text-[#F04452]/75 dark:text-[#FF6B78]/75"
                                : isSat
                                  ? "text-[#3182F6]/75 dark:text-[#60A5FA]/75"
                                  : "text-[#8B95A1]",
                          )}
                        >
                          {WEEKDAYS[idx]}
                        </span>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-2.5 py-1.5">
                        {dayEvents.length === 0 &&
                        (meta?.dueOpenCount ?? 0) === 0 ? (
                          <span className="text-[11px] text-[#C4CAD2]">
                            일정 없음
                          </span>
                        ) : (
                          <>
                            {dayEvents.map((ev) => (
                              <div
                                key={`wk-ev-${ev.id}`}
                                className={cn(
                                  "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-semibold",
                                  agendaRowClass(ev.kind),
                                )}
                              >
                                {ev.startTime ? (
                                  <span className="shrink-0 tabular-nums opacity-75">
                                    {formatHm(ev.startTime)}
                                  </span>
                                ) : null}
                                <span className="truncate">
                                  {calendarEventLabel(ev)}
                                </span>
                              </div>
                            ))}
                            {(meta?.dueOpenCount ?? 0) > 0 ? (
                              <span className="inline-flex w-fit items-center gap-1 rounded-md bg-[#E8F3FF] px-1.5 py-0.5 text-[10px] font-bold text-[#1B64DA]">
                                마감 할 일 {meta?.dueOpenCount}건
                              </span>
                            ) : null}
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <label className="flex cursor-pointer items-center gap-2 px-0.5 py-1">
                  <input
                    type="checkbox"
                    checked={showBottomList}
                    onChange={(event) => {
                      const next = event.target.checked;
                      setShowBottomList(next);
                      try {
                        localStorage.setItem(
                          "totd-cal-bottom-list",
                          next ? "1" : "0",
                        );
                      } catch {
                        /* ignore */
                      }
                    }}
                    className="size-3.5 rounded border-[#D1D6DB] text-[#3182F6] accent-[#3182F6]"
                  />
                  <span className="text-[12px] font-semibold text-[#4E5968]">
                    하단 목록 표시
                  </span>
                </label>
                {showBottomList ? (
                  monthAgenda.length === 0 ? (
                    <p className="px-1 py-2 text-center text-[12px] text-[#8B95A1]">
                      이번 달 근무 일정이 없어요.
                    </p>
                  ) : (
                    monthAgenda.map((event) => {
                      const label = calendarEventLabel(event);
                      const md = `${Number(event.date.slice(5, 7))}.${event.date.slice(8)}`;
                      return (
                        <button
                          key={event.id}
                          type="button"
                          onClick={() => openWeek(event.date)}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-transform active:scale-[0.99]",
                            agendaRowClass(event.kind),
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
                  )
                ) : null}
              </>
            )}
          </div>

        </div>
      ) : (
        <div
          key="week"
          className="totd-zoom flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
        >
          <div className="sticky top-0 z-[1] shrink-0 bg-white px-3 pb-1.5">
            <div className="grid grid-cols-7 border-b border-[#E5E8EB]/70 pb-1.5">
              {weekKeys.map((date, i) => {
                const dayEvents = allEventsByDate.get(date) ?? [];
                const hasWork = dayEvents.some(
                  (e) => eventCategory(e.kind) === "work",
                );
                const isSelected = date === selected;
                const isToday = date === today;
                const outsideMonth =
                  Number(date.slice(5, 7)) !== cursor.month + 1;
                const isSun = i === 0;
                const isSat = i === 6;
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setSelected(date)}
                    className={cn(
                      "flex flex-col items-center rounded-xl py-1 transition-colors hover:bg-[#F7F8FA] active:scale-95",
                      outsideMonth && !isSelected && "opacity-45",
                    )}
                  >
                    <span
                      className={cn(
                        "text-[10.5px] font-semibold leading-none",
                        isSun
                          ? "text-[#F04452] dark:text-[#FF6B78]"
                          : isSat
                            ? "text-[#3182F6] dark:text-[#60A5FA]"
                            : "text-[#8B95A1]",
                      )}
                    >
                      {WEEKDAYS[i]}
                    </span>
                    <span
                      className={cn(
                        "mt-1 grid size-[28px] place-items-center rounded-full text-[13px] leading-none tabular-nums transition-colors",
                        isSelected
                          ? "bg-[#3182F6] font-bold text-white"
                          : isToday
                            ? "bg-[#E8F3FF] font-extrabold text-[#1B64DA]"
                            : isSun
                              ? "font-semibold text-[#F04452] dark:text-[#FF6B78]"
                              : isSat
                                ? "font-semibold text-[#3182F6] dark:text-[#60A5FA]"
                                : "font-semibold text-[#191F28]",
                      )}
                    >
                      {Number(date.slice(8))}
                    </span>
                    <span className="mt-1 flex h-[4px] items-center justify-center gap-0.5">
                      {hasWork ? (
                        <span className="size-[3.5px] rounded-full bg-[#3182F6]" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[#F2F4F6] px-5 py-3 pb-8">
            {loading && !detail ? (
              <p className="text-[13px] text-[#8B95A1]">불러오는게요…</p>
            ) : (
              <div
                className={cn(
                  "rounded-2xl px-3.5 py-3",
                  "bg-[#F2F8FF]",
                )}
              >
                <p className="text-[11px] text-[#8B95A1]">
                  {detail?.clockInAt
                    ? `${WORK_FORM_LABEL[detail.workForm] ?? "근무"} · 출근 ${formatKstClock(detail.clockInAt)}`
                    : formatKoreanDate(selected)}
                </p>

                {(() => {
                  const dueBySelected = duePeekTasks;
                  return (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDueOpen((v) => !v)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold tabular-nums transition-colors",
                          dueOpen
                            ? "bg-[#3182F6] text-white"
                            : "bg-white text-[#8B95A1]",
                        )}
                        aria-expanded={dueOpen}
                        aria-label={`마감 ${dueBySelected.length}건`}
                      >
                        <CheckSquare className="size-3.5" />
                        {dueBySelected.length}
                        <ChevronDown
                          className={cn(
                            "size-3.5 transition-transform",
                            dueOpen && "rotate-180",
                          )}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDayEventsOpen((v) => !v)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold tabular-nums transition-colors",
                          dayEventsOpen
                            ? "bg-[#191F28] text-white"
                            : "bg-white text-[#8B95A1]",
                        )}
                        aria-expanded={dayEventsOpen}
                        aria-label={`일정 ${selectedEvents.length}건`}
                      >
                        <List className="size-3.5" />
                        {selectedEvents.length}
                        <ChevronDown
                          className={cn(
                            "size-3.5 transition-transform",
                            dayEventsOpen && "rotate-180",
                          )}
                        />
                      </button>
                      {dueOpen ? (
                        <div className="w-full rounded-xl bg-white/90 px-3 py-2">
                          {dueBySelected.length === 0 ? (
                            <p className="text-[12px] text-[#B0B8C1]">없음</p>
                          ) : (
                            <ul className="space-y-1">
                              {dueBySelected.map((task) => (
                                <li
                                  key={task.id}
                                  className="flex items-baseline gap-2 text-[12px]"
                                >
                                  <span
                                    className={cn(
                                      "shrink-0 font-bold tabular-nums",
                                      task.dueDate && task.dueDate < selected
                                        ? "text-[#F04452]"
                                        : "text-[#3182F6]",
                                    )}
                                  >
                                    {task.dueDate === selected
                                      ? task.time
                                        ? task.time
                                        : "오늘"
                                      : `${(task.dueDate ?? "").slice(5).replace("-", ".")}${
                                          task.time ? ` ${task.time}` : ""
                                        }`}
                                  </span>
                                  <span className="min-w-0 truncate font-medium text-[#191F28]">
                                    {task.title}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : null}
                      {dayEventsOpen ? (
                        <div className="w-full rounded-xl bg-white/90 px-3 py-2">
                          {selectedEvents.length === 0 ? (
                            <p className="text-[12px] text-[#B0B8C1]">없음</p>
                          ) : (
                            <ul className="space-y-1">
                              {selectedEvents.map((event) => (
                                <li
                                  key={`sum-${event.id}`}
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
                      ) : null}
                    </div>
                  );
                })()}

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "work" as const, label: "근무" },
                      { id: "leave" as const, label: "휴무" },
                    ] as { id: ComposeChip; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setComposeChip(tab.id)}
                      className={cn(
                        "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                        composeChip === tab.id
                          ? "bg-[#3182F6] text-white"
                          : "bg-white text-[#4E5968]",
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {composeChip === "work" ? (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {workPlan.choices.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={workPlan.locked}
                          onClick={() => setWorkForm(opt.id)}
                          className={cn(
                            "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors disabled:opacity-40",
                            workForm === opt.id
                              ? "bg-[#191F28] text-white"
                              : "bg-white text-[#4E5968]",
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                      {canAddCompOffForSelected ? (
                        <button
                          type="button"
                          disabled={busy || Boolean(compOffPickSource)}
                          onClick={() => startCompOffPick(selected)}
                          className="rounded-full bg-[#E4F6FB] px-3 py-1.5 text-[12px] font-semibold text-[#0B8FB8] transition-colors hover:bg-[#D3F0F8] disabled:opacity-40"
                        >
                          대휴 추가
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-[11px] text-[#8B95A1]">
                      {formatScheduleHint(
                        workPlan.locked ? "night_out" : workForm,
                        selected,
                      )}
                    </p>
                    {canAddCompOffForSelected && suggestedCompOff[0] ? (
                      <p className="mt-1 text-[10px] leading-snug text-[#8B95A1]">
                        추천 휴무일{" "}
                        <button
                          type="button"
                          className="font-bold text-[#0B8FB8] underline-offset-2 hover:underline"
                          onClick={() => startCompOffPick(selected)}
                        >
                          {shortWeekdayLabel(suggestedCompOff[0].date)}
                        </button>
                        {suggestedCompOff[0].reasons[0]
                          ? ` · ${suggestedCompOff[0].reasons[0]}`
                          : ""}
                      </p>
                    ) : null}
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => setFormOpen((v) => !v)}
                        className="flex w-full items-center justify-between rounded-xl bg-white/70 px-2.5 py-2 text-left"
                      >
                        <span className="text-[11px] font-semibold text-[#4E5968]">
                          변경신청
                        </span>
                        <ChevronDown
                          className={cn(
                            "size-3.5 text-[#8B95A1] transition-transform",
                            formOpen && "rotate-180",
                          )}
                        />
                      </button>
                      {formOpen ? (
                        <div className="mt-2">
                          <CopyFormButton
                            kind="work_swap"
                            applyDate={selected}
                            swapWith={swapWith}
                            onSwapWithChange={setSwapWith}
                            swapDate={swapDate}
                            onSwapDateChange={setSwapDate}
                          />
                        </div>
                      ) : null}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Input
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder={
                          workForm === "other"
                            ? "내용 (예: 송년회)"
                            : "메모 (선택)"
                        }
                        className="h-9 flex-1 rounded-xl border-0 bg-white text-[13px] shadow-none"
                      />
                      <Button
                        type="button"
                        disabled={busy || (workForm === "other" && !title.trim())}
                        className="h-9 rounded-xl bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA] disabled:opacity-40"
                        onClick={() => void onAddEvent()}
                      >
                        추가
                      </Button>
                    </div>
                  </>
                ) : null}

                {composeChip === "leave" ? (
                  <>
                    <div
                      ref={leaveShellRef}
                      className={cn(
                        "relative mt-2 overflow-hidden transition-[height]",
                        LEAVE_MOTION,
                      )}
                      style={
                        leaveHeight != null ? { height: leaveHeight } : undefined
                      }
                    >
                      <div
                        data-leave-active={leaveStep === "root" ? "true" : "false"}
                        aria-hidden={leaveStep !== "root"}
                        className={leavePaneClass("root", leaveStep)}
                      >
                        <div className="flex flex-wrap gap-1.5">
                          {LEAVE_ROOT_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              tabIndex={leaveStep === "root" ? 0 : -1}
                              onClick={() => {
                                setLeaveSlot(null);
                                setSourceDay("");
                                if (opt.id === "sub") {
                                  setLeaveStep("sub");
                                  setWorkForm("sub_full");
                                  return;
                                }
                                setWorkForm(opt.id);
                                if (opt.id === "half" || opt.id === "quarter") {
                                  setLeaveStep("slot");
                                } else {
                                  setLeaveStep("root");
                                }
                              }}
                              className={cn(
                                "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                                (opt.id === "annual" && workForm === "annual") ||
                                  (opt.id === "half" && workForm === "half") ||
                                  (opt.id === "quarter" &&
                                    workForm === "quarter")
                                  ? "bg-[#191F28] text-white"
                                  : "bg-white text-[#4E5968]",
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div
                        data-leave-active={leaveStep === "sub" ? "true" : "false"}
                        aria-hidden={leaveStep !== "sub"}
                        className={leavePaneClass("sub", leaveStep)}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {SUB_LEAVE_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              tabIndex={leaveStep === "sub" ? 0 : -1}
                              onClick={() => {
                                setWorkForm(opt.id);
                                setLeaveSlot(null);
                                setSourceDay("");
                                if (needsLeaveSlot(opt.id)) {
                                  setLeaveStep("slot");
                                }
                              }}
                              className={cn(
                                "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                                workForm === opt.id
                                  ? "bg-[#191F28] text-white"
                                  : "bg-white text-[#4E5968]",
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            tabIndex={leaveStep === "sub" ? 0 : -1}
                            onClick={resetLeavePicker}
                            className="rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-[#8B95A1] transition-colors hover:text-[#3182F6]"
                          >
                            ← 뒤로
                          </button>
                        </div>
                      </div>

                      <div
                        data-leave-active={
                          leaveStep === "slot" ? "true" : "false"
                        }
                        aria-hidden={leaveStep !== "slot"}
                        className={leavePaneClass("slot", leaveStep)}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(["am", "pm"] as const).map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              tabIndex={leaveStep === "slot" ? 0 : -1}
                              onClick={() => setLeaveSlot(slot)}
                              className={cn(
                                "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                                leaveSlot === slot
                                  ? "bg-[#3182F6] text-white"
                                  : "bg-white text-[#4E5968]",
                              )}
                            >
                              {SLOT_LABEL[slot]}
                            </button>
                          ))}
                          <button
                            type="button"
                            tabIndex={leaveStep === "slot" ? 0 : -1}
                            onClick={() => {
                              setLeaveSlot(null);
                              if (
                                workForm === "sub_half" ||
                                workForm === "sub_quarter" ||
                                workForm === "sub_full"
                              ) {
                                setLeaveStep("sub");
                              } else {
                                resetLeavePicker();
                              }
                            }}
                            className="rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-[#8B95A1] transition-colors hover:text-[#3182F6]"
                          >
                            ← 뒤로
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 원근무일·힌트·신청서는 높이 애니메이션 밖 — overflow에 잘리지 않게 */}
                    {needsSource ? (
                      <div className="mt-2 rounded-xl bg-white px-3 py-2.5">
                        <p className="mb-1.5 text-[11px] font-semibold text-[#8B95A1]">
                          어느 날 근무의 대체인가요?
                        </p>
                        {sourceWorkOptions.length > 0 ? (
                          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                            {sourceWorkOptions.map((day) => (
                              <button
                                key={day}
                                type="button"
                                onClick={() => setSourceDay(day)}
                                className={cn(
                                  "rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors",
                                  sourceDay === day
                                    ? "bg-[#0B8FB8] text-white"
                                    : "bg-[#F2F4F6] text-[#4E5968]",
                                )}
                              >
                                {shortWeekdayLabel(day)}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] leading-snug text-[#8B95A1]">
                            이 달에 등록된 주말·공휴일 근무가 없어요. 먼저
                            근무를 넣으면 여기서 고를 수 있어요.
                          </p>
                        )}
                        <div className="mt-2 border-t border-[#F2F4F6] pt-2">
                          <p className="text-[10px] font-bold text-[#8B95A1]">
                            그주 마감 {weekDueRef.length}건 · 참고
                          </p>
                          {weekDueRef.length === 0 ? (
                            <p className="mt-1 text-[11px] text-[#B0B8C1]">
                              그주 남은 마감 없어요
                            </p>
                          ) : (
                            <ul className="mt-1 max-h-20 space-y-0.5 overflow-y-auto">
                              {weekDueRef.slice(0, 5).map((task) => (
                                <li
                                  key={task.id}
                                  className="truncate text-[11px] text-[#4E5968]"
                                >
                                  <span className="mr-1 font-bold tabular-nums text-[#3182F6]">
                                    {(task.dueDate ?? "")
                                      .slice(5)
                                      .replace("-", ".")}
                                  </span>
                                  {task.title}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    ) : null}
                    {canAddLeave ||
                    (workForm === "annual" && leaveStep === "root") ? (
                      <p className="mt-1.5 text-[11px] text-[#8B95A1]">
                        {formatScheduleHint(workForm, selected)}
                        {isFullDayLeave(workForm) ? " · 하루" : ""}
                      </p>
                    ) : null}
                    {leaveFormKindFromWorkForm(workForm) &&
                    (canAddLeave ||
                      (workForm === "annual" && leaveStep === "root") ||
                      (workForm === "sub_full" && leaveStep === "sub")) ? (
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => setFormOpen((v) => !v)}
                          className="flex w-full items-center justify-between rounded-xl bg-white/70 px-2.5 py-2 text-left"
                        >
                          <span className="text-[11px] font-semibold text-[#4E5968]">
                            휴무신청
                          </span>
                          <ChevronDown
                            className={cn(
                              "size-3.5 text-[#8B95A1] transition-transform",
                              formOpen && "rotate-180",
                            )}
                          />
                        </button>
                        {formOpen ? (
                          <div className="mt-2">
                            <CopyFormButton
                              kind={leaveFormKindFromWorkForm(workForm)!}
                              applyDate={selected}
                              sourceDate={sourceDay || null}
                              leaveSlot={leaveSlot}
                            />
                          </div>
                        ) : null}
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
                        disabled={
                          busy ||
                          !canAddLeave ||
                          (needsSource && !sourceDay)
                        }
                        className="h-9 rounded-xl bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA] disabled:opacity-40"
                        onClick={() => void onAddEvent()}
                      >
                        {!canAddLeave
                          ? "선택 중"
                          : needsSource && !sourceDay
                            ? "원근무일 선택"
                            : "추가"}
                      </Button>
                    </div>
                  </>
                ) : null}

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
                              {eventLabel(event)}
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
                    이 날 근무·휴무 일정이 없어요.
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
