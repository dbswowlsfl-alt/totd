"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays,
  Check,
  Clock,
  Copy,
  Flag,
  GripVertical,
  Link2,
  Pencil,
  Pin,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { CheerCard } from "@/components/cheer-card";
import {
  ClockOutBubbleReview,
  type ClockOutBubbleItem,
} from "@/components/clock-out-bubble-review";
import { ClockInFlow } from "@/components/clock-in-flow";
import { ClockOutSheet } from "@/components/clock-out-sheet";
import { WonpilCheerModal } from "@/components/wonpil-cheer-modal";
import { NextDayNoticeModal } from "@/components/next-day-notice-modal";
import { ConflictAlertDialog } from "@/components/conflict-alert-dialog";
import { RoutineReminderDialog } from "@/components/routine-reminder-dialog";
import { TodayDueSheet } from "@/components/today-due-sheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  fetchDay,
  fetchEvents,
  fetchTaskLabels,
  fetchUpcomingDueTasks,
  patchTask,
  postDay,
  removeTask,
  reorderDayTasks,
  updateTaskDetails,
} from "@/lib/client-api";
import { taskScheduleConflict } from "@/lib/conflicts";
import {
  isSchedulableWorkForm,
  resolveDisplayWorkForm,
  workFormScheduleLabel,
  workPlanLayoutHints,
  workScheduleSegments,
} from "@/lib/work-schedule";
import {
  loadShortcuts,
  matchShortcut,
  SHORTCUTS_EVENT,
  type InputShortcut,
} from "@/lib/shortcuts";
import {
  CLOCK_IN_REMINDER_DELAY_MS,
  DEFAULT_ROUTINES,
  formatIncompleteRoutineMessage,
  hasClockInReminded,
  loadRoutines,
  markClockInReminded,
  ROUTINES_EVENT,
  sendRoutinePushNotification,
  type DailyRoutine,
  type RoutinePhase,
} from "@/lib/routines";
import {
  formatScheduleHint,
  isFullDayLeave,
  isLeaveForm,
  isPartialLeave,
  LEAVE_ROOT_OPTIONS,
  needsLeaveSlot,
  nextDateKey,
  previousDateKey,
  SUB_LEAVE_OPTIONS,
  WORK_FORM_LABEL,
  workChoicesForDay,
} from "@/lib/schedule";
import {
  buildNextDayNotice,
  type NextDayNotice,
} from "@/lib/next-day-notice";
import {
  TaskListRankBadge,
  taskListRankFocusClass,
  useTaskListRankKeyboard,
} from "@/components/task-list-rank";
import { isPlanMealTask } from "@/lib/plan-meal";
import { PlanRunPrompt } from "@/components/plan-run-prompt";
import { TodayPlanBlocksPanel } from "@/components/today-plan-blocks-panel";
import {
  FEATURE_TASK_LIST_RANK,
  FEATURE_TASK_WORK_DESK,
  FEATURE_TODAY_DUE_SHEET,
  FEATURE_TODAY_PLAN_BLOCKS,
  FEATURE_TOSS_CLOCKIN_FLOW,
} from "@/lib/features";
import {
  compareTasksForList,
  findTimeInsertIndex,
  taskTimeKey,
} from "@/lib/task-order";
import { TASK_LABELS_UPDATED_EVENT } from "@/lib/task-label-colors";
import {
  formatKoreanDate,
  formatKstClock,
  formatKstDateTime,
  formatNowKstHms,
  todayKeyKst,
} from "@/lib/time";
import type {
  CalendarEvent,
  DayLog,
  LeaveSlot,
  Task,
  TaskPriority,
  TaskStatus,
  WorkForm,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const SLOT_LABEL: Record<LeaveSlot, string> = {
  am: "오전",
  pm: "오후",
};

const STATUS_CYCLE: TaskStatus[] = ["todo", "doing", "done"];
const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "할 일",
  doing: "진행 중",
  done: "완료",
};

const PRIORITY_CYCLE: TaskPriority[] = ["normal", "high", "urgent"];
const PRIORITY_LABEL: Record<TaskPriority, string> = {
  normal: "일반",
  high: "중요",
  urgent: "긴급",
};

function nextPriority(priority: TaskPriority): TaskPriority {
  const idx = PRIORITY_CYCLE.indexOf(priority);
  return PRIORITY_CYCLE[(idx + 1) % PRIORITY_CYCLE.length]!;
}

function addDaysKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

type TaskSectionId = "pinned" | "overdue" | "active" | "done";

const SECTION_LABEL: Record<TaskSectionId, string> = {
  pinned: "상단 고정",
  overdue: "지난 미완료",
  active: "할 일",
  done: "완료",
};

function sectionForTask(task: Task, viewDay: string): TaskSectionId {
  if (task.status === "done") return "done";
  if (task.pinned) return "pinned";
  const due = task.dueDate;
  if (due && due < viewDay) return "overdue";
  return "active";
}

function formatDueLabel(task: Task, viewDay: string): string | null {
  if (!task.dueDate) return null;
  const datePart =
    task.dueDate === viewDay
      ? "오늘 마감"
      : `${task.dueDate.slice(5).replace("-", ".")} 마감`;
  return task.time ? `${datePart} ${task.time}` : datePart;
}

function formatScheduledTimeText(task: Task): string {
  if (!task.scheduledTime) return "";
  return task.scheduledEndTime
    ? `${task.scheduledTime}~${task.scheduledEndTime}`
    : task.scheduledTime;
}

function formatScheduledLabel(task: Task, viewDay: string): string | null {
  if (!task.scheduledDate) return null;
  const datePart =
    task.scheduledDate === viewDay
      ? "오늘"
      : task.scheduledDate.slice(5).replace("-", ".");
  const timeText = formatScheduledTimeText(task);
  if (timeText) {
    return task.scheduledDate === viewDay && task.scheduledEndTime
      ? timeText
      : `${datePart} ${timeText}`;
  }
  return `${datePart} 일시`;
}

function isTaskInProgressNow(
  task: Task,
  todayDate: string,
  nowHm: string,
): boolean {
  if (task.status === "done") return false;
  if (!task.scheduledDate || task.scheduledDate !== todayDate) return false;
  if (!task.scheduledTime || !task.scheduledEndTime) return false;
  if (task.scheduledEndTime <= task.scheduledTime) return false;
  return nowHm >= task.scheduledTime && nowHm < task.scheduledEndTime;
}

type LeaveStep = "root" | "sub" | "slot";

function nextStatus(status: TaskStatus): TaskStatus {
  const index = STATUS_CYCLE.indexOf(status);
  return STATUS_CYCLE[(index + 1) % STATUS_CYCLE.length]!;
}

type Props = {
  day: DayLog;
  cheerKey?: number;
  onChange: (day: DayLog) => void;
  onGoToDate: (date: string) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  setError: (message: string | null) => void;
  /** 헤더 날짜 클릭 등으로 미니달력 열기 요청(증가할 때마다 오픈) */
  miniCalOpenRequest?: number;
  stickyNoteSlot?: ReactNode;
  /** PC 와이드(/desktop): 리스트·블록 탭 대신 리스트 고정, 타임블록은 planBlocksHost 로 포털 */
  desktopSplit?: boolean;
  planBlocksHost?: HTMLElement | null;
  scrollToTaskRequest?: { taskId: string; at: number } | null;
  /** PC 타임라인(타임블록) 열이 왼쪽인지 오른쪽인지 (기본 오른쪽) */
  timelineSide?: "left" | "right";
  /** 타임라인 헤더의 ⇄ 버튼·길게 눌러 끌기로 좌우 위치 바꾸기 */
  onSwapTimelineSide?: () => void;
};

function TodayWorkViewPills({
  view,
  onList,
  onPlan,
}: {
  view: "list" | "plan";
  onList: () => void;
  onPlan: () => void;
}) {
  return (
    <div
      className="inline-flex shrink-0 rounded-full bg-[var(--totd-gray-100)] p-1 text-[11px] font-semibold leading-none dark:bg-white/[0.08]"
      role="tablist"
      aria-label="오늘 보기"
    >
      <button
        type="button"
        role="tab"
        aria-selected={view === "list"}
        onClick={onList}
        className={cn(
          "rounded-full px-2 py-1 transition-colors",
          view === "list"
            ? "bg-[var(--card)] text-[var(--foreground)] shadow-xs dark:bg-[var(--totd-track)]"
            : "text-[var(--totd-muted)]",
        )}
      >
        리스트
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "plan"}
        onClick={onPlan}
        className={cn(
          "rounded-full px-2 py-1 transition-colors",
          view === "plan"
            ? "bg-[var(--card)] text-[var(--foreground)] shadow-xs dark:bg-[var(--totd-track)]"
            : "text-[var(--totd-muted)]",
        )}
      >
        블록
      </button>
    </div>
  );
}

export function TodayPanel({
  day,
  cheerKey = 0,
  onChange,
  onGoToDate,
  busy,
  setBusy,
  setError,
  miniCalOpenRequest = 0,
  stickyNoteSlot,
  desktopSplit = false,
  planBlocksHost = null,
  scrollToTaskRequest = null,
  timelineSide = "right",
  onSwapTimelineSide,
}: Props) {
  const [agendaFlashTaskId, setAgendaFlashTaskId] = useState<string | null>(
    null,
  );
  const [title, setTitle] = useState("");
  const [showScheduledPicker, setShowScheduledPicker] = useState(false);
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [scheduledEndTime, setScheduledEndTime] = useState("");
  const [nowClock, setNowClock] = useState(() => ({
    day: todayKeyKst(),
    hm: formatNowKstHms().slice(0, 5),
  }));
  const [showDuePicker, setShowDuePicker] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [upcoming, setUpcoming] = useState<Task[]>([]);
  const [taskLabels, setTaskLabels] = useState<
    { id: string; name: string; color: string }[]
  >([]);
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null);
  const [examListFilter, setExamListFilter] = useState<"all" | "exam">("all");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dueSheetOpen, setDueSheetOpen] = useState(false);
  const [peekDate, setPeekDate] = useState(day.date);
  const [shortcuts, setShortcuts] = useState<InputShortcut[]>([]);
  const [routines, setRoutines] = useState<DailyRoutine[]>(DEFAULT_ROUTINES);
  const [routineAlert, setRoutineAlert] = useState<{
    phase: RoutinePhase;
    items: DailyRoutine[];
  } | null>(null);
  const [dismissedShortcutKey, setDismissedShortcutKey] = useState<string | null>(
    null,
  );
  const [conflictAlert, setConflictAlert] = useState<string | null>(null);
  const [scheduledNotice, setScheduledNotice] = useState<{
    date: string;
    label: string;
    title: string;
  } | null>(null);
  const [rolloverPromptOpen, setRolloverPromptOpen] = useState(false);
  const [nextDayModalOpen, setNextDayModalOpen] = useState(false);
  const [bubbleReviewOpen, setBubbleReviewOpen] = useState(false);
  const [wonpilModalOpen, setWonpilModalOpen] = useState(false);
  const [clockOutDoneCountSnapshot, setClockOutDoneCountSnapshot] =
    useState(0);
  const pendingClockOutOptsRef = useRef<
    | {
        rollover?: boolean;
        rolloverTo?: string;
        completeOpen?: boolean;
      }
    | undefined
  >(undefined);
  const [tomorrowEvents, setTomorrowEvents] = useState<CalendarEvent[]>([]);
  const [dayCalendarEvents, setDayCalendarEvents] = useState<CalendarEvent[]>(
    [],
  );
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editScheduledDate, setEditScheduledDate] = useState("");
  const [editScheduledTime, setEditScheduledTime] = useState("");
  const [editScheduledEndTime, setEditScheduledEndTime] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editDueTime, setEditDueTime] = useState("");
  const [editPriority, setEditPriority] = useState<TaskPriority>("normal");
  const [editPinned, setEditPinned] = useState(false);
  const [editLinkMemo, setEditLinkMemo] = useState("");
  const [editLabelId, setEditLabelId] = useState<string | null>(null);
  const [showLinkMemo, setShowLinkMemo] = useState(false);
  const [linkMemo, setLinkMemo] = useState("");
  const [memoDraftTaskId, setMemoDraftTaskId] = useState<string | null>(null);
  const [memoDraft, setMemoDraft] = useState("");
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);
  const [rankFocusTaskId, setRankFocusTaskId] = useState<string | null>(null);
  const [todayWorkView, setTodayWorkView] = useState<"list" | "plan">("list");
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mode, setMode] = useState<"work" | "leave">(
    isLeaveForm(day.workForm) ? "leave" : "work",
  );
  const [prevForm, setPrevForm] = useState<WorkForm | null>(null);
  const [workForm, setWorkFormLocal] = useState<WorkForm>(
    day.workForm || "day_office",
  );
  const [leaveSlot, setLeaveSlot] = useState<LeaveSlot | null>(
    day.leaveSlot ?? null,
  );
  const [leaveStep, setLeaveStep] = useState<LeaveStep>("root");
  const dueSheetEnabled = FEATURE_TASK_WORK_DESK && FEATURE_TODAY_DUE_SHEET;

  useEffect(() => {
    if (!miniCalOpenRequest || !dueSheetEnabled) return;
    setPeekDate(day.date);
    setDueSheetOpen(true);
    // 날짜 화살표 이동 때 재오픈되지 않도록 request 신호만 구독
    // eslint-disable-next-line react-hooks/exhaustive-deps -- day.date is intentionally sampled at request time
  }, [miniCalOpenRequest, dueSheetEnabled]);

  const workPlan = useMemo(
    () => workChoicesForDay(day.date, prevForm),
    [day.date, prevForm],
  );

  useEffect(() => {
    let cancelled = false;
    fetchDay(previousDateKey(day.date))
      .then((log) => {
        if (!cancelled) setPrevForm(log.workForm);
      })
      .catch(() => {
        if (!cancelled) setPrevForm(null);
      });
    return () => {
      cancelled = true;
    };
  }, [day.date]);

  useEffect(() => {
    let cancelled = false;
    fetchEvents(day.date, day.date)
      .then((rows) => {
        if (!cancelled) setDayCalendarEvents(rows);
      })
      .catch(() => {
        if (!cancelled) setDayCalendarEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [day.date]);

  const planDisplayWorkForm = useMemo(
    () =>
      resolveDisplayWorkForm({
        dateKey: day.date,
        dayWorkForm: day.clockInAt ? day.workForm : null,
        calendarEvents: dayCalendarEvents,
      }),
    [day.clockInAt, day.date, day.workForm, dayCalendarEvents],
  );

  const planWorkSchedule = useMemo(() => {
    if (!planDisplayWorkForm) return [];
    return workScheduleSegments(planDisplayWorkForm, day.date);
  }, [day.date, planDisplayWorkForm]);

  const planLayoutHints = useMemo(() => {
    if (!planDisplayWorkForm) return null;
    return workPlanLayoutHints(planDisplayWorkForm, day.date);
  }, [day.date, planDisplayWorkForm]);

  const [planRunPromptOpen, setPlanRunPromptOpen] = useState(false);

  // 퇴근 후 "내일은 ○○" 안내 — 내일 캘린더 일정 로드
  useEffect(() => {
    if (!day.clockOutAt) return;
    const tomorrow = nextDateKey(day.date);
    let cancelled = false;
    fetchEvents(tomorrow, tomorrow)
      .then((rows) => {
        if (!cancelled) setTomorrowEvents(rows);
      })
      .catch(() => {
        if (!cancelled) setTomorrowEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [day.date, day.clockOutAt]);

  const nextDayNotice = useMemo<NextDayNotice | null>(() => {
    if (!day.clockOutAt) return null;
    return buildNextDayNotice({
      todayKey: day.date,
      todayWorkForm: day.workForm,
      tomorrowEvents,
    });
  }, [day.clockOutAt, day.date, day.workForm, tomorrowEvents]);

  useEffect(() => {
    if (day.clockInAt) return;
    if (mode === "work") {
      setWorkFormLocal(workPlan.defaultForm);
    }
  }, [workPlan.defaultForm, mode, day.clockInAt]);

  useEffect(() => {
    setShortcuts(loadShortcuts());
    const sync = () => setShortcuts(loadShortcuts());
    window.addEventListener(SHORTCUTS_EVENT, sync);
    return () => window.removeEventListener(SHORTCUTS_EVENT, sync);
  }, []);

  useEffect(() => {
    setRoutines(loadRoutines());
    const sync = () => setRoutines(loadRoutines());
    window.addEventListener(ROUTINES_EVENT, sync);
    return () => window.removeEventListener(ROUTINES_EVENT, sync);
  }, []);

  const routineChecks = useMemo(
    () => day.routineChecks ?? {},
    [day.routineChecks],
  );
  const routineStateRef = useRef({
    routines,
    checks: routineChecks,
  });
  routineStateRef.current = { routines, checks: routineChecks };

  useEffect(() => {
    if (!day.clockInAt || day.clockOutAt) return;
    if (day.date !== todayKeyKst()) return;
    const clockInMs = Date.parse(day.clockInAt);
    if (!Number.isFinite(clockInMs)) return;
    if (hasClockInReminded(day.date, day.clockInAt)) return;

    const clockInAt = day.clockInAt;
    const fire = () => {
      if (hasClockInReminded(day.date, clockInAt)) return;
      const { routines: currentRoutines, checks: currentChecks } =
        routineStateRef.current;
      const pending = currentRoutines.filter(
        (item) => item.phase === "clock_in" && !currentChecks[item.id],
      );
      if (pending.length === 0) return;
      markClockInReminded(day.date, clockInAt);
      const msg = formatIncompleteRoutineMessage(pending.map((r) => r.label));
      void sendRoutinePushNotification(
        "출근 루틴 확인",
        msg,
        `totd-routine-in-${day.date}`,
      );
      setRoutineAlert({ phase: "clock_in", items: pending });
    };

    const fireAt = clockInMs + CLOCK_IN_REMINDER_DELAY_MS;
    const checkNow = () => {
      if (Date.now() >= fireAt) fire();
    };
    const delay = Math.max(0, fireAt - Date.now());
    const timer = window.setTimeout(fire, delay);
    const onResume = () => {
      if (document.visibilityState === "visible") checkNow();
    };
    window.addEventListener("focus", checkNow);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", checkNow);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [day.date, day.clockInAt, day.clockOutAt]);

  useEffect(() => {
    setLeaveSlot(day.leaveSlot ?? null);
    setShowScheduledPicker(false);
    setScheduledDate("");
    setScheduledTime("");
    setScheduledEndTime("");
    setShowDuePicker(false);
    setDueDate("");
    setDueTime("");
    setShowLinkMemo(false);
    setLinkMemo("");
    setMemoDraftTaskId(null);
    setMemoDraft("");
    setEditingTaskId(null);
    setRolloverPromptOpen(false);
    setRoutineAlert(null);
    setScheduledNotice(null);
    if (!day.clockInAt) {
      setMode(isLeaveForm(day.workForm) ? "leave" : "work");
      setLeaveStep("root");
      setWorkFormLocal(
        isLeaveForm(day.workForm) ? "annual" : workPlan.defaultForm,
      );
    }
  }, [day.date]); // eslint-disable-line react-hooks/exhaustive-deps -- reset picker when date changes

  useEffect(() => {
    const tick = () => {
      setNowClock({
        day: todayKeyKst(),
        hm: formatNowKstHms().slice(0, 5),
      });
    };
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!scheduledNotice) return;
    const timer = window.setTimeout(() => setScheduledNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [scheduledNotice]);

  useEffect(() => {
    if (!FEATURE_TASK_WORK_DESK || !day.clockInAt) return;
    let cancelled = false;
    fetchUpcomingDueTasks()
      .then((tasks) => {
        if (!cancelled) setUpcoming(tasks);
      })
      .catch(() => {
        if (!cancelled) setUpcoming([]);
      });
    return () => {
      cancelled = true;
    };
  }, [day.clockInAt, day.tasks]);

  const reloadTaskLabels = useCallback(() => {
    void fetchTaskLabels()
      .then(setTaskLabels)
      .catch(() => setTaskLabels([]));
  }, []);

  useEffect(() => {
    reloadTaskLabels();
  }, [reloadTaskLabels]);

  useEffect(() => {
    const onLabels = () => reloadTaskLabels();
    window.addEventListener(TASK_LABELS_UPDATED_EVENT, onLabels);
    return () => window.removeEventListener(TASK_LABELS_UPDATED_EVENT, onLabels);
  }, [reloadTaskLabels]);

  const labelById = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const label of taskLabels) map.set(label.id, label);
    return map;
  }, [taskLabels]);

  useEffect(() => {
    if (!scrollToTaskRequest?.taskId || !desktopSplit) return;
    const { taskId } = scrollToTaskRequest;
    const id = window.requestAnimationFrame(() => {
      const el = document.querySelector(
        `[data-today-task-id="${CSS.escape(taskId)}"]`,
      );
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        setAgendaFlashTaskId(taskId);
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [scrollToTaskRequest, desktopSplit]);

  useEffect(() => {
    if (!agendaFlashTaskId) return;
    const t = window.setTimeout(() => setAgendaFlashTaskId(null), 2200);
    return () => window.clearTimeout(t);
  }, [agendaFlashTaskId]);

  const tasksForList = useMemo(() => {
    const visible = day.tasks.filter((t) => !isPlanMealTask(t));
    if (examListFilter === "exam") {
      return visible.filter((t) => t.examProgramId);
    }
    return visible;
  }, [day.tasks, examListFilter]);

  const sortedTasks = useMemo(() => {
    return [...tasksForList].sort((a, b) => {
      const secA = sectionForTask(a, day.date);
      const secB = sectionForTask(b, day.date);
      const sectionRank: Record<TaskSectionId, number> = {
        pinned: 0,
        overdue: 1,
        active: 2,
        done: 3,
      };
      const bySection = sectionRank[secA] - sectionRank[secB];
      if (bySection !== 0) return bySection;
      if (FEATURE_TASK_LIST_RANK) {
        return compareTasksForList(a, b, day.date);
      }
      const byOrder = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      if (byOrder !== 0) return byOrder;
      return a.createdAt - b.createdAt;
    });
  }, [day.date, tasksForList]);

  const taskSections = useMemo(() => {
    const buckets: Record<TaskSectionId, Task[]> = {
      pinned: [],
      overdue: [],
      active: [],
      done: [],
    };
    for (const task of sortedTasks) {
      buckets[sectionForTask(task, day.date)].push(task);
    }
    return (["pinned", "overdue", "active", "done"] as const)
      .map((id) => ({ id, tasks: buckets[id] }))
      .filter((section) => section.tasks.length > 0);
  }, [day.date, sortedTasks]);

  /** PC(/desktop): 2열 그리드 — 섹션 헤더 없이 sortedTasks 순(완료는 맨 아래·연하게) */
  const taskListSections = useMemo(() => {
    if (!desktopSplit) return taskSections;
    if (sortedTasks.length === 0) return [];
    return [{ id: "active" as const, tasks: sortedTasks }];
  }, [desktopSplit, sortedTasks, taskSections]);

  const shortcutMatch = useMemo(
    () => matchShortcut(title, shortcuts, dismissedShortcutKey),
    [title, shortcuts, dismissedShortcutKey],
  );

  const openForRolloverCount = useMemo(
    () =>
      day.tasks.filter(
        (t) =>
          t.status !== "done" &&
          (t.day === day.date ||
            t.dueDate === day.date ||
            t.scheduledDate === day.date),
      ).length,
    [day.date, day.tasks],
  );

  function applyShortcutSuggestion() {
    if (!shortcutMatch) return;
    setTitle(shortcutMatch.appliedValue);
    setDismissedShortcutKey(null);
    if (shortcutMatch.shortcut.defaultTime) {
      setShowScheduledPicker(true);
      if (!scheduledDate) setScheduledDate(day.date);
      setScheduledTime(shortcutMatch.shortcut.defaultTime);
    }
  }

  async function checkAndAlertConflict(
    schedDate: string,
    schedTime: string,
    schedEndTime?: string,
    ignoreTaskId?: string,
  ) {
    if (!schedDate) return;
    const events = await fetchEvents(schedDate, schedDate).catch(() => []);
    const warning = taskScheduleConflict(schedDate, schedTime, {
      scheduledEndTime: schedEndTime,
      dayWorkForm: schedDate === day.date ? day.workForm : undefined,
      dayLeaveSlot: schedDate === day.date ? day.leaveSlot : null,
      dayEvents: events,
      existingTasks: [...day.tasks, ...upcoming],
      ignoreTaskId,
    });
    if (warning) setConflictAlert(warning);
  }

  function startEditTask(task: Task) {
    setMemoDraftTaskId(null);
    setMemoDraft("");
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditScheduledDate(task.scheduledDate ?? "");
    setEditScheduledTime(task.scheduledTime ?? "");
    setEditScheduledEndTime(task.scheduledEndTime ?? "");
    setEditDueDate(task.dueDate ?? "");
    setEditDueTime(task.time ?? "");
    setEditPriority(task.priority ?? "normal");
    setEditPinned(Boolean(task.pinned));
    setEditLinkMemo(task.linkMemo ?? "");
    setEditLabelId(task.labelId ?? null);
  }

  async function copyTaskLinkMemo(taskId: string, value: string) {
    const text = value.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      setCopiedTaskId(taskId);
      copiedTimerRef.current = setTimeout(() => setCopiedTaskId(null), 1400);
    } catch {
      setError("클립보드에 복사하지 못했어요.");
    }
  }

  function startInlineMemo(task: Task) {
    if (day.clockOutAt || task.id.startsWith("optimistic-")) return;
    setEditingTaskId(null);
    setMemoDraftTaskId(task.id);
    setMemoDraft(task.linkMemo ?? "");
  }

  function cancelInlineMemo() {
    setMemoDraftTaskId(null);
    setMemoDraft("");
  }

  function saveInlineMemo(taskId: string) {
    const nextMemo = memoDraft.trim().slice(0, 2000);
    setMemoDraftTaskId(null);
    setMemoDraft("");
    void run(() =>
      updateTaskDetails(taskId, { linkMemo: nextMemo }, day.date),
    );
  }

  function applyQuickShiftInEdit(targetDate: string) {
    if (editScheduledDate) {
      setEditScheduledDate(targetDate);
    } else if (editDueDate) {
      setEditDueDate(targetDate);
    } else {
      setEditDueDate(targetDate);
    }
  }

  const upcomingBlocks = useMemo(() => {
    return upcoming.filter((task) => task.status !== "done").slice(0, 12);
  }, [upcoming]);

  const dayRef = useRef(day);
  const pendingTasksRef = useRef<Task[]>([]);
  const pendingRoutineRef = useRef<Record<string, boolean>>({});
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    dayRef.current = day;
  }, [day]);

  useEffect(() => {
    pendingRoutineRef.current = {};
  }, [day.date]);

  function mergePendingOntoServer(server: DayLog): DayLog {
    const pendingTasks = pendingTasksRef.current.filter(
      (t) => (t.day ?? server.date) === server.date,
    );
    const pendingRoutines = pendingRoutineRef.current;
    const hasPendingRoutines = Object.keys(pendingRoutines).length > 0;
    if (pendingTasks.length === 0 && !hasPendingRoutines) return server;
    return {
      ...server,
      tasks:
        pendingTasks.length > 0
          ? [...server.tasks, ...pendingTasks]
          : server.tasks,
      routineChecks: hasPendingRoutines
        ? { ...(server.routineChecks ?? {}), ...pendingRoutines }
        : server.routineChecks,
    };
  }

  function addTaskOptimistic(
    taskTitle: string,
    opts?: {
      dueDate?: string | null;
      dueTime?: string;
      scheduledDate?: string | null;
      scheduledTime?: string;
      scheduledEndTime?: string;
      linkMemo?: string;
      labelId?: string | null;
    },
  ) {
    const trimmed = taskTitle.trim();
    if (!trimmed) return;
    const targetDate = dayRef.current.date;
    const dueDateVal = opts?.dueDate || null;
    const dueTimeVal = dueDateVal ? opts?.dueTime ?? "" : "";
    const schedDateVal = opts?.scheduledDate || null;
    const schedTimeVal = schedDateVal ? opts?.scheduledTime ?? "" : "";
    const schedEndVal =
      schedDateVal && schedTimeVal ? opts?.scheduledEndTime ?? "" : "";
    const linkMemoVal = (opts?.linkMemo ?? "").trim().slice(0, 2000);
    const labelIdVal = opts?.labelId ?? selectedLabelId;

    const belongsOnCurrentDay =
      !schedDateVal || schedDateVal === targetDate || Boolean(dueDateVal);

    let tempId: string | null = null;
    if (belongsOnCurrentDay) {
      tempId = `optimistic-${crypto.randomUUID()}`;
      const newTime = taskTimeKey(
        {
          scheduledDate: schedDateVal,
          scheduledTime: schedTimeVal,
          dueDate: dueDateVal,
          time: dueTimeVal,
        },
        targetDate,
      );
      const openPeers = dayRef.current.tasks
        .filter(
          (task) =>
            (task.day ?? targetDate) === targetDate && task.status !== "done",
        )
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const insertAt = findTimeInsertIndex(
        openPeers.map((task) => ({
          timeKey: taskTimeKey(task, targetDate),
        })),
        newTime,
      );
      let insertOrder: number;
      let nextTasks = dayRef.current.tasks;
      if (insertAt >= openPeers.length) {
        insertOrder =
          dayRef.current.tasks.reduce(
            (m, t) => Math.max(m, t.sortOrder ?? 0),
            0,
          ) + 1;
      } else {
        insertOrder = openPeers[insertAt]!.sortOrder ?? 0;
        nextTasks = dayRef.current.tasks.map((task) =>
          (task.sortOrder ?? 0) >= insertOrder
            ? { ...task, sortOrder: (task.sortOrder ?? 0) + 1 }
            : task,
        );
      }
      const optimisticTask: Task = {
        id: tempId,
        title: trimmed,
        time: dueTimeVal,
        status: "todo",
        category: "work",
        dueDate: dueDateVal,
        scheduledDate: schedDateVal,
        scheduledTime: schedTimeVal,
        scheduledEndTime: schedEndVal,
        pinned: false,
        priority: "normal",
        day: targetDate,
        linkMemo: linkMemoVal,
        labelId: labelIdVal,
        sortOrder: insertOrder,
        createdAt: Date.now(),
      };
      pendingTasksRef.current = [...pendingTasksRef.current, optimisticTask];
      const nextLocal: DayLog = {
        ...dayRef.current,
        tasks: [...nextTasks, optimisticTask],
      };
      dayRef.current = nextLocal;
      onChange(nextLocal);
    }

    setError(null);
    mutationQueueRef.current = mutationQueueRef.current
      .then(async () => {
        const server = await postDay({
          action: "add_task",
          date: targetDate,
          title: trimmed,
          time: dueTimeVal,
          linkMemo: linkMemoVal,
          labelId: labelIdVal,
          ...(FEATURE_TASK_WORK_DESK
            ? {
                category: "work" as const,
                dueDate: dueDateVal,
                scheduledDate: schedDateVal,
                scheduledTime: schedTimeVal,
                scheduledEndTime: schedEndVal,
              }
            : {}),
        });
        if (tempId) {
          pendingTasksRef.current = pendingTasksRef.current.filter(
            (t) => t.id !== tempId,
          );
        }
        if (dayRef.current.date === targetDate) {
          const merged = mergePendingOntoServer(server);
          dayRef.current = merged;
          onChange(merged);
        }
      })
      .catch((error) => {
        if (tempId) {
          pendingTasksRef.current = pendingTasksRef.current.filter(
            (t) => t.id !== tempId,
          );
          const rolledBack: DayLog = {
            ...dayRef.current,
            tasks: dayRef.current.tasks.filter((t) => t.id !== tempId),
          };
          dayRef.current = rolledBack;
          onChange(rolledBack);
        }
        setError(
          error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.",
        );
      });
  }

  function toggleRoutineOptimistic(routineId: string, nextDone: boolean) {
    const targetDate = dayRef.current.date;
    pendingRoutineRef.current = {
      ...pendingRoutineRef.current,
      [routineId]: nextDone,
    };
    const nextLocal: DayLog = {
      ...dayRef.current,
      routineChecks: {
        ...(dayRef.current.routineChecks ?? {}),
        [routineId]: nextDone,
      },
    };
    dayRef.current = nextLocal;
    onChange(nextLocal);
    setError(null);

    mutationQueueRef.current = mutationQueueRef.current
      .then(async () => {
        const server = await postDay({
          action: "set_routine_checks",
          date: targetDate,
          checks: { [routineId]: nextDone },
        });
        if (pendingRoutineRef.current[routineId] === nextDone) {
          const rest = { ...pendingRoutineRef.current };
          delete rest[routineId];
          pendingRoutineRef.current = rest;
        }
        if (dayRef.current.date === targetDate) {
          const merged = mergePendingOntoServer(server);
          dayRef.current = merged;
          onChange(merged);
        }
      })
      .catch((error) => {
        if (pendingRoutineRef.current[routineId] === nextDone) {
          const rest = { ...pendingRoutineRef.current };
          delete rest[routineId];
          pendingRoutineRef.current = rest;
        }
        setError(
          error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.",
        );
      });
  }

  async function run(action: () => Promise<DayLog>) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      const merged = mergePendingOntoServer(next);
      dayRef.current = merged;
      onChange(merged);
    } catch (error) {
      setError(error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const answerPlanRun = useCallback(
    (action: "plan_run_begin" | "plan_run_decline") => {
      void run(async () => {
        const next = await postDay({ action, date: day.date });
        setPlanRunPromptOpen(false);
        if (action === "plan_run_begin") setTodayWorkView("plan");
        return next;
      });
    },
    [day.date],
  );

  function ownedTasksInOrder(): Task[] {
    return sortedTasks.filter(
      (task) => (task.day ?? day.date) === day.date,
    );
  }

  async function onDropReorder(targetId: string, sourceId: string | null = dragId) {
    if (!sourceId || sourceId === targetId || day.clockOutAt) {
      setDragId(null);
      return;
    }
    const dragTask = day.tasks.find((task) => task.id === sourceId);
    const targetTask = day.tasks.find((task) => task.id === targetId);
    if (!dragTask || !targetTask) {
      setDragId(null);
      return;
    }
    const dragSection = sectionForTask(dragTask, day.date);
    const targetSection = sectionForTask(targetTask, day.date);
    // 섹션(고정/지난/할 일/완료)을 넘나드는 드롭은 무시 — 같은 목록 안에서만 순위 변경
    if (dragSection !== targetSection) {
      setDragId(null);
      return;
    }

    const owned = ownedTasksInOrder();
    const sectionIds = owned
      .filter((task) => sectionForTask(task, day.date) === dragSection)
      .map((task) => task.id);
    const from = sectionIds.indexOf(sourceId);
    const to = sectionIds.indexOf(targetId);
    if (from < 0 || to < 0) {
      setDragId(null);
      return;
    }
    const nextSection = [...sectionIds];
    const [moved] = nextSection.splice(from, 1);
    if (!moved) {
      setDragId(null);
      return;
    }
    nextSection.splice(to, 0, moved);

    const next: string[] = [];
    let sectionCursor = 0;
    for (const task of owned) {
      if (sectionForTask(task, day.date) === dragSection) {
        next.push(nextSection[sectionCursor++]!);
      } else {
        next.push(task.id);
      }
    }

    setDragId(null);

    const orderMap = new Map(next.map((id, index) => [id, index + 1]));
    const optimistic: DayLog = {
      ...dayRef.current,
      tasks: dayRef.current.tasks.map((task) =>
        orderMap.has(task.id)
          ? { ...task, sortOrder: orderMap.get(task.id)! }
          : task,
      ),
    };
    dayRef.current = optimistic;
    onChange(optimistic);

    await run(() => reorderDayTasks(day.date, next));
  }

  function resetLeavePicker() {
    setLeaveStep("root");
    setLeaveSlot(null);
    setWorkFormLocal("annual");
  }

  const canClockInLeave =
    mode === "leave" &&
    ((workForm === "annual" && leaveStep === "root") ||
      (workForm === "sub_full" && leaveStep === "sub") ||
      (needsLeaveSlot(workForm) && leaveSlot != null));

  const viewingToday = day.date === todayKeyKst();
  /** 오늘만 출근 게이트. 과거·미래는 미리보기/계획 모드로 할 일 편집 가능 */
  const isPlanningDay = !day.clockInAt && !viewingToday;

  const clockInAtRef = useRef<string | null>(day.clockInAt);
  useEffect(() => {
    const prev = clockInAtRef.current;
    clockInAtRef.current = day.clockInAt;
    if (
      day.clockInAt &&
      !prev &&
      viewingToday &&
      FEATURE_TODAY_PLAN_BLOCKS &&
      !day.planRunPrompted
    ) {
      setPlanRunPromptOpen(true);
    }
  }, [day.clockInAt, day.planRunPrompted, viewingToday]);

  const clockOutBubbleItems = useMemo<ClockOutBubbleItem[]>(
    () =>
      day.tasks
        .filter((task) => task.status === "done")
        .map((task) => ({ id: task.id, title: task.title })),
    [day.tasks],
  );

  function beginClockOutFlow(
    opts?: {
      rollover?: boolean;
      rolloverTo?: string;
      completeOpen?: boolean;
    },
    log: DayLog = dayRef.current ?? day,
  ) {
    pendingClockOutOptsRef.current = opts;
    setClockOutDoneCountSnapshot(
      log.tasks.filter((task) => task.status === "done").length,
    );
    setBubbleReviewOpen(true);
  }

  function finishClockOutAfterWonpil() {
    setWonpilModalOpen(false);
    const opts = pendingClockOutOptsRef.current;
    pendingClockOutOptsRef.current = undefined;
    void run(async () => {
      const next = await postDay({
        action: "clock_out",
        date: day.date,
        ...opts,
      });
      setNextDayModalOpen(true);
      return next;
    });
  }

  const canEditTasks = Boolean(!day.clockOutAt || isPlanningDay);
  const isPlanBlocksView =
    FEATURE_TODAY_PLAN_BLOCKS && todayWorkView === "plan" && !desktopSplit;
  const showWorkViewToggle =
    FEATURE_TODAY_PLAN_BLOCKS && canEditTasks && !desktopSplit;
  // PC 와이드 Split: 오른쪽 열 호스트(DesktopAuxPanel)가 넘겨 준 DOM 노드로 타임블록 패널을 포털
  const showRoutineRow =
    !isPlanBlocksView && !isPlanningDay && routines.length > 0;
  const workViewPills = showWorkViewToggle ? (
    <TodayWorkViewPills
      view={todayWorkView}
      onList={() => setTodayWorkView("list")}
      onPlan={() => setTodayWorkView("plan")}
    />
  ) : null;

  const applyListRank = useCallback(
    async (taskId: string, rank: number | null) => {
      if (!canEditTasks) return;
      const next = await updateTaskDetails(
        taskId,
        { listRank: rank },
        day.date,
      );
      onChange(next);
    },
    [canEditTasks, day.date, onChange],
  );

  useTaskListRankKeyboard({
    enabled: FEATURE_TASK_LIST_RANK && canEditTasks,
    focusedTaskId: rankFocusTaskId,
    onSetRank: applyListRank,
  });

  const resetPlanLayout = useCallback(async () => {
    if (!canEditTasks) return;
    const next = await postDay({
      action: "reset_plan_layout",
      date: day.date,
    });
    onChange(next);
  }, [canEditTasks, day.date, onChange]);

  const patchTaskOptimistic = useCallback(
    (taskId: string, patch: Partial<Task>) => {
      const optimistic: DayLog = {
        ...dayRef.current,
        tasks: dayRef.current.tasks.map((t) =>
          t.id === taskId ? { ...t, ...patch } : t,
        ),
      };
      dayRef.current = optimistic;
      onChange(optimistic);
    },
    [onChange],
  );

  const syncTaskDetails = useCallback(
    (taskId: string, patch: Parameters<typeof updateTaskDetails>[1]) => {
      void updateTaskDetails(taskId, patch, day.date)
        .then((next) => {
          if (next && dayRef.current.date === day.date) {
            dayRef.current = next;
            onChange(next);
          }
        })
        .catch(() => {
          void fetchDay(day.date).then(onChange).catch(() => undefined);
        });
    },
    [day.date, onChange],
  );

  const applyPlanSchedule = useCallback(
    (
      taskId: string,
      patch: {
        planStartTime?: string | null;
        planBlocks?: number | null;
        planLaneIndex?: number | null;
      },
    ) => {
      if (!canEditTasks) return;
      patchTaskOptimistic(taskId, patch);
      syncTaskDetails(taskId, patch);
    },
    [canEditTasks, patchTaskOptimistic, syncTaskDetails],
  );

  const applyScheduledFromPlan = useCallback(
    (
      taskId: string,
      patch: { scheduledTime: string; scheduledEndTime: string },
    ) => {
      if (!canEditTasks) return;
      const apiPatch = {
        scheduledDate: day.date,
        scheduledTime: patch.scheduledTime,
        scheduledEndTime: patch.scheduledEndTime,
      };
      patchTaskOptimistic(taskId, apiPatch);
      void checkAndAlertConflict(
        day.date,
        patch.scheduledTime,
        patch.scheduledEndTime,
        taskId,
      );
      syncTaskDetails(taskId, apiPatch);
    },
    [canEditTasks, day.date, patchTaskOptimistic, syncTaskDetails],
  );

  const applyUnplaceFromPlan = useCallback(
    (taskId: string) => {
      if (!canEditTasks) return;
      const task = dayRef.current.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const scheduledToday =
        task.scheduledDate === day.date && Boolean(task.scheduledTime);
      const patch = scheduledToday
        ? {
            scheduledDate: null,
            scheduledTime: "",
            scheduledEndTime: "",
          }
        : {
            planStartTime: null,
            planBlocks: null,
            planLaneIndex: null,
          };
      patchTaskOptimistic(taskId, patch);
      syncTaskDetails(taskId, patch);
    },
    [canEditTasks, day.date, patchTaskOptimistic, syncTaskDetails],
  );

  const applyDismissFromPlanPool = useCallback(
    (taskId: string) => {
      if (!canEditTasks) return;
      const task = dayRef.current.tasks.find((t) => t.id === taskId);
      if (!task) return;
      if (isPlanMealTask(task)) {
        void run(() =>
          postDay({ action: "skip_plan_meal", date: day.date }),
        );
        return;
      }
      patchTaskOptimistic(taskId, {
        planStartTime: null,
        planBlocks: null,
        planLaneIndex: null,
      });
      syncTaskDetails(taskId, {
        planStartTime: null,
        planBlocks: null,
        planLaneIndex: null,
      });
    },
    [canEditTasks, day.date, patchTaskOptimistic, run, syncTaskDetails],
  );

  function restorePlanMeal() {
    if (!canEditTasks) return;
    void run(() =>
      postDay({ action: "restore_plan_meal", date: day.date }),
    );
  }

  const applyAddToPlanPool = useCallback(
    (taskId: string) => {
      if (!canEditTasks) return;
      const task = dayRef.current.tasks.find((t) => t.id === taskId);
      if (!task || isPlanMealTask(task)) return;
      const blocks =
        task.planBlocks && task.planBlocks > 0 ? Number(task.planBlocks) : 1;
      const scheduledToday =
        task.scheduledDate === day.date && Boolean(task.scheduledTime);
      const patch = scheduledToday
        ? {
            scheduledDate: null,
            scheduledTime: "",
            scheduledEndTime: "",
            planStartTime: null,
            planBlocks: blocks,
            planLaneIndex: null,
          }
        : {
            planStartTime: null,
            planBlocks: blocks,
            planLaneIndex: null,
          };
      patchTaskOptimistic(taskId, patch);
      syncTaskDetails(taskId, patch);
    },
    [canEditTasks, day.date, patchTaskOptimistic, syncTaskDetails],
  );

  const duplicatePlanBlockAt = useCallback(
    (
      sourceTaskId: string,
      placement: {
        planStartTime: string;
        planBlocks: number;
        planLaneIndex: 0 | 1;
      },
    ) => {
      if (!canEditTasks) return;
      const source = dayRef.current.tasks.find((t) => t.id === sourceTaskId);
      if (!source || isPlanMealTask(source)) return;

      const idsBefore = new Set(dayRef.current.tasks.map((t) => t.id));
      const targetDate = day.date;
      const tempId = `optimistic-${crypto.randomUUID()}`;
      const sortOrder =
        dayRef.current.tasks.reduce(
          (m, t) => Math.max(m, t.sortOrder ?? 0),
          0,
        ) + 1;
      const optimisticTask: Task = {
        id: tempId,
        title: source.title,
        time: "",
        status: "todo",
        category: "work",
        dueDate: null,
        scheduledDate: null,
        scheduledTime: "",
        scheduledEndTime: "",
        pinned: false,
        priority: "normal",
        day: targetDate,
        linkMemo: "",
        labelId: source.labelId ?? null,
        sortOrder,
        createdAt: Date.now(),
        planStartTime: placement.planStartTime,
        planBlocks: placement.planBlocks,
        planLaneIndex: placement.planLaneIndex,
      };
      pendingTasksRef.current = [...pendingTasksRef.current, optimisticTask];
      const nextLocal: DayLog = {
        ...dayRef.current,
        tasks: [...dayRef.current.tasks, optimisticTask],
      };
      dayRef.current = nextLocal;
      onChange(nextLocal);

      mutationQueueRef.current = mutationQueueRef.current
        .then(async () => {
          const server = await postDay({
            action: "add_task",
            date: targetDate,
            title: source.title,
            labelId: source.labelId ?? undefined,
            ...(FEATURE_TASK_WORK_DESK
              ? { category: "work" as const }
              : {}),
          });
          pendingTasksRef.current = pendingTasksRef.current.filter(
            (t) => t.id !== tempId,
          );
          if (dayRef.current.date !== targetDate) return;
          const merged = mergePendingOntoServer(server);
          const added = merged.tasks
            .filter((t) => !idsBefore.has(t.id))
            .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
          if (!added) throw new Error("duplicate_add_failed");
          const planPatch = {
            planStartTime: placement.planStartTime,
            planBlocks: placement.planBlocks,
            planLaneIndex: placement.planLaneIndex,
          };
          const bridged: DayLog = {
            ...merged,
            tasks: merged.tasks
              .filter((t) => t.id !== tempId)
              .map((t) => (t.id === added.id ? { ...t, ...planPatch } : t)),
          };
          dayRef.current = bridged;
          onChange(bridged);
          const next = await updateTaskDetails(added.id, planPatch, targetDate);
          if (next && dayRef.current.date === targetDate) {
            dayRef.current = next;
            onChange(next);
          }
        })
        .catch(() => {
          pendingTasksRef.current = pendingTasksRef.current.filter(
            (t) => t.id !== tempId,
          );
          const rolled: DayLog = {
            ...dayRef.current,
            tasks: dayRef.current.tasks.filter((t) => t.id !== tempId),
          };
          dayRef.current = rolled;
          onChange(rolled);
          void fetchDay(targetDate).then(onChange).catch(() => undefined);
        });
    },
    [canEditTasks, day.date, onChange],
  );

  const dueSheet = dueSheetEnabled ? (
    <TodayDueSheet
      open={dueSheetOpen}
      onClose={() => setDueSheetOpen(false)}
      peekDate={peekDate}
      viewDate={day.date}
      onPeekDateChange={(date) => {
        setPeekDate(date);
        onGoToDate(date);
      }}
      onTasksMutated={(nextDay) => {
        if (nextDay && nextDay.date === day.date) {
          onChange(nextDay);
        } else {
          void fetchDay(day.date).then(onChange).catch(() => undefined);
        }
      }}
      setError={setError}
    />
  ) : null;

  if (!day.clockInAt && viewingToday) {
    if (FEATURE_TOSS_CLOCKIN_FLOW) {
      return (
        <>
          <ClockInFlow
            date={day.date}
            prevWorkForm={prevForm}
            busy={busy}
            onClockIn={({ workForm: chosenForm, workNote, clockInTime }) =>
              void run(() =>
                postDay({
                  action: "clock_in",
                  date: day.date,
                  workForm: chosenForm,
                  workNote,
                  clockInTime,
                }),
              )
            }
          />
          {dueSheet}
        </>
      );
    }

    return (
      <>
      <div className="flex flex-1 flex-col px-5 py-6">
        <div className="text-center">
          <p className="text-[28px] font-semibold tracking-tight text-[var(--foreground)]">
            totd
          </p>
          <p className="mt-1 text-[12px] font-medium tracking-wide text-[var(--totd-accent)]">
            Task of the Day
          </p>
          <p className="mt-3 text-[14px] text-[var(--totd-muted)]">
            {formatKoreanDate(day.date)}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-1 rounded-2xl bg-[var(--totd-gray-100)] p-1">
          {(
            [
              { id: "work", label: "근무" },
              { id: "leave", label: "휴무" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                resetLeavePicker();
                if (tab.id === "work") setWorkFormLocal(workPlan.defaultForm);
              }}
              className={cn(
                "rounded-xl py-3 text-[13px] font-semibold transition-colors",
                mode === tab.id
                  ? "bg-[var(--card)] text-[var(--foreground)] shadow-xs"
                  : "text-[var(--totd-muted)]",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mode === "work" ? (
          <div className="mt-4">
            <p className="text-[13px] font-semibold text-[var(--foreground)]">근무형태</p>
            <p className="mt-1 text-[12px] leading-5 text-[var(--totd-muted)]">
              {workPlan.note}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {workPlan.choices.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={workPlan.locked}
                  onClick={() => setWorkFormLocal(opt.id)}
                  className={cn(
                    "h-12 rounded-2xl text-[15px] font-semibold transition-colors",
                    workForm === opt.id
                      ? "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]"
                      : "bg-[var(--totd-gray-100)] text-[var(--totd-gray-700)]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-[var(--totd-muted)]">
              {formatScheduleHint(workForm, day.date)}
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-hidden">
            {/* 1단계: 연차 / 반차 / 반반차 / 대체 */}
            <div
              className={cn(
                "transition-all duration-300 ease-out",
                leaveStep === "root"
                  ? "max-h-48 translate-y-0 opacity-100"
                  : "max-h-0 -translate-y-2 opacity-0",
              )}
            >
              <p className="text-[13px] font-semibold text-[var(--foreground)]">
                휴무 종류
              </p>
              <p className="mt-1 text-[12px] text-[var(--totd-muted)]">
                연차·반차는 바로, 대체는 한 번 더 고를게요
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {LEAVE_ROOT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setLeaveSlot(null);
                      if (opt.id === "sub") {
                        setLeaveStep("sub");
                        setWorkFormLocal("sub_full");
                        return;
                      }
                      setWorkFormLocal(opt.id);
                      if (opt.id === "half" || opt.id === "quarter") {
                        setLeaveStep("slot");
                      } else {
                        setLeaveStep("root");
                      }
                    }}
                    className={cn(
                      "rounded-full px-4 py-2 text-[13px] font-semibold transition-all duration-300",
                      (opt.id === "annual" && workForm === "annual") ||
                        (opt.id === "half" && workForm === "half") ||
                        (opt.id === "quarter" && workForm === "quarter")
                        ? "bg-[var(--foreground)] text-[var(--background)]"
                        : "bg-[var(--totd-gray-100)] text-[var(--totd-gray-700)]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2단계: 대체 종류 */}
            <div
              className={cn(
                "transition-all duration-300 ease-out",
                leaveStep === "sub"
                  ? "max-h-56 translate-y-0 opacity-100"
                  : "pointer-events-none max-h-0 translate-y-3 opacity-0",
              )}
            >
              <button
                type="button"
                onClick={resetLeavePicker}
                className="text-[12px] font-medium text-[var(--totd-muted)] hover:text-[var(--totd-accent)]"
              >
                ← 다른 휴무 고르기
              </button>
              <p className="mt-3 text-[13px] font-semibold text-[var(--foreground)]">
                대체 종류
              </p>
              <p className="mt-1 text-[12px] text-[var(--totd-muted)]">
                대체휴무는 하루 통으로, 반차·반반차는 오전/오후를 골라요
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {SUB_LEAVE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setWorkFormLocal(opt.id);
                      setLeaveSlot(null);
                      if (needsLeaveSlot(opt.id)) setLeaveStep("slot");
                    }}
                    className={cn(
                      "rounded-full px-4 py-2 text-[13px] font-semibold transition-all",
                      workForm === opt.id
                        ? "bg-[var(--foreground)] text-[var(--background)]"
                        : "bg-[var(--totd-gray-100)] text-[var(--totd-gray-700)]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3단계: 오전 / 오후 */}
            <div
              className={cn(
                "transition-all duration-300 ease-out",
                leaveStep === "slot"
                  ? "max-h-56 translate-y-0 opacity-100"
                  : "pointer-events-none max-h-0 translate-y-3 opacity-0",
              )}
            >
              <button
                type="button"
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
                className="text-[12px] font-medium text-[var(--totd-muted)] hover:text-[var(--totd-accent)]"
              >
                ← 뒤로
              </button>
              <p className="mt-3 text-[13px] font-semibold text-[var(--foreground)]">
                {WORK_FORM_LABEL[workForm]} · 오전 / 오후
              </p>
              <p className="mt-1 text-[12px] text-[var(--totd-muted)]">
                출근은 하되 늦게/일찍 하는 쪽을 골라 주세요
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["am", "pm"] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setLeaveSlot(slot)}
                    className={cn(
                      "h-14 rounded-2xl text-[16px] font-semibold transition-all duration-200",
                      leaveSlot === slot
                        ? "scale-[1.02] bg-[var(--totd-accent)] text-white shadow-sm"
                        : "bg-[var(--totd-gray-100)] text-[var(--totd-gray-700)]",
                    )}
                  >
                    {SLOT_LABEL[slot]}
                  </button>
                ))}
              </div>
            </div>

          </div>
        )}

        <Button
          type="button"
          disabled={
            busy ||
            (mode === "leave" && !canClockInLeave) ||
            (mode === "leave" && leaveStep === "sub" && workForm !== "sub_full")
          }
          className="mt-8 h-12 w-full rounded-2xl bg-[var(--totd-accent)] text-[16px] font-semibold text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
          onClick={() =>
            run(() =>
              postDay({
                action: "clock_in",
                date: day.date,
                workForm:
                  mode === "work"
                    ? workPlan.locked
                      ? "night_out"
                      : workForm
                    : workForm,
                leaveSlot:
                  mode === "leave" && needsLeaveSlot(workForm)
                    ? leaveSlot
                    : null,
              }),
            )
          }
        >
          {mode === "leave"
            ? leaveStep === "sub" && workForm !== "sub_full"
              ? "대체 종류를 골라 주세요"
              : leaveStep === "slot" && !leaveSlot
                ? "오전 또는 오후를 골라 주세요"
                : isFullDayLeave(workForm)
                  ? "오늘 휴무로 기록"
                  : "반차 기록하고 출근하기"
            : "출근하기"}
        </Button>
      </div>
      {dueSheet}
      </>
    );
  }

  // 연차 · 대체휴무 → zzz 쉬는 화면 (실제로 휴무로 출근 기록된 날만)
  if (day.clockInAt && isFullDayLeave(day.workForm)) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <p
          className="text-[42px] leading-none font-semibold tracking-[0.2em] text-[var(--totd-muted)]"
          aria-hidden
        >
          zzz…
        </p>
        <p className="mt-6 text-[22px] font-semibold tracking-tight text-[var(--foreground)]">
          푹 쉬세요!
        </p>
        <p className="mt-2 text-[14px] leading-6 text-[var(--totd-muted)]">
          오늘은 {WORK_FORM_LABEL[day.workForm]}라서
          <br />
          하루 통으로 쉬는 날이에요.
        </p>
        <p className="mt-4 text-[12px] text-[var(--totd-muted)]">
          {formatKoreanDate(day.date)}
        </p>
        <div className="mt-8 flex w-full max-w-[280px] flex-col gap-2">
          <Button
            type="button"
            className="h-12 w-full rounded-2xl bg-[var(--totd-accent)] text-[15px] font-semibold text-white hover:bg-[var(--totd-blue-press)]"
            onClick={() => onGoToDate(nextDateKey(day.date))}
          >
            다음 날로 가기
          </Button>
          {dueSheetEnabled ? (
            <button
              type="button"
              onClick={() => {
                setPeekDate(day.date);
                setDueSheetOpen(true);
              }}
              className="text-[13px] font-semibold text-[var(--totd-accent)]"
            >
              미니달력에서 할 일 보기
            </button>
          ) : null}
        </div>
        {dueSheet}
      </div>
    );
  }

  // 근무 · 반차 → 할 일 페이지 (미래·과거는 출근 전 미리보기)
  const planShiftRange = (() => {
    if (planWorkSchedule.length === 0) return "";
    let startHm = planWorkSchedule[0]!.startHm;
    let endHm = planWorkSchedule[0]!.endHm;
    for (const seg of planWorkSchedule) {
      if (seg.startHm < startHm) startHm = seg.startHm;
      if (seg.endHm > endHm) endHm = seg.endHm;
    }
    return `${startHm}–${endHm}`;
  })();
  const planShiftStatus = day.clockOutAt
    ? "퇴근 완료"
    : day.clockInAt
      ? "근무 중"
      : "출근 전";
  const planWorkHeaderMeta = planDisplayWorkForm
    ? [planShiftRange, planShiftStatus].filter(Boolean).join(" · ")
    : undefined;

  const planBlocksPanel = (
    <TodayPlanBlocksPanel
      tasks={day.tasks}
      planBoard={day.planBoard}
      viewDay={day.date}
      canEdit={canEditTasks}
      labelById={labelById}
      workSchedule={planWorkSchedule}
      workScheduleLabel={
        planDisplayWorkForm
          ? workFormScheduleLabel(planDisplayWorkForm)
          : undefined
      }
      workHeaderMeta={planWorkHeaderMeta}
      planLayoutHints={planLayoutHints ?? undefined}
      onPlanChange={applyPlanSchedule}
      onScheduleChange={applyScheduledFromPlan}
      onUnplace={applyUnplaceFromPlan}
      onDismissFromPool={applyDismissFromPlanPool}
      mealSkipped={Boolean(day.planMealSkipped)}
      onRestoreMeal={restorePlanMeal}
      onAddToPool={desktopSplit ? applyAddToPlanPool : undefined}
      onDuplicatePlanBlock={duplicatePlanBlockAt}
      onResetPlanLayout={resetPlanLayout}
      desktopLayout={desktopSplit}
      timelineSide={timelineSide}
      onSwapSide={onSwapTimelineSide}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <PlanRunPrompt
        open={planRunPromptOpen}
        busy={busy}
        onBegin={() => answerPlanRun("plan_run_begin")}
        onDecline={() => answerPlanRun("plan_run_decline")}
      />
      {desktopSplit && planBlocksHost
        ? createPortal(planBlocksPanel, planBlocksHost)
        : null}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overscroll-contain",
          isPlanBlocksView ? "overflow-hidden" : "overflow-y-auto",
        )}
      >
      <div
        className={cn(
          "shrink-0",
          desktopSplit ? "px-3 pb-1 pt-0" : "px-5 pb-3 pt-1",
          isPlanBlocksView && !desktopSplit && "pb-2 pt-1",
        )}
      >
        {showWorkViewToggle ? (
          <div className="flex justify-end pb-1">{workViewPills}</div>
        ) : null}
        {!isPlanBlocksView ? (
          isPlanningDay ? (
            <div className="rounded-[22px] bg-[var(--totd-accent-wash-2)] px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold tracking-wide text-[var(--totd-accent)]">
                    {day.date > todayKeyKst() ? "미리 보기" : "지난 날"}
                  </p>
                  <p className="mt-1 text-[15px] font-semibold tracking-tight text-[var(--foreground)]">
                    {formatKoreanDate(day.date)}
                  </p>
                  <p className="mt-1 text-[12px] leading-5 text-[var(--totd-accent-ink)]">
                    출근 전에도 할 일을 적고 수정할 수 있어요. 날짜는 위쪽
                    화살표나 미니달력으로 옮기세요.
                  </p>
                </div>
                {stickyNoteSlot ? (
                  <div className="flex max-h-[calc(100dvh-220px)] w-[min(420px,55%)] min-w-0 shrink-0 flex-col items-start self-start overflow-y-auto overscroll-contain [overflow-anchor:none]">
                    {stickyNoteSlot}
                  </div>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onGoToDate(todayKeyKst())}
                  className="rounded-lg bg-white px-3 py-1 text-[11px] font-semibold text-[var(--totd-accent)] shadow-sm"
                >
                  오늘로
                </button>
                {FEATURE_TODAY_DUE_SHEET ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPeekDate(day.date);
                      setDueSheetOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--totd-accent-ink)] hover:bg-white/70 hover:text-[var(--totd-accent)]"
                  >
                    <CalendarDays className="size-3" />
                    미니달력
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className={cn(desktopSplit && "flex items-start gap-3")}>
              <CheerCard
                dense={desktopSplit}
                refreshKey={cheerKey}
                className={desktopSplit ? "min-w-0 flex-1" : undefined}
                rightSlot={desktopSplit ? undefined : stickyNoteSlot}
                note={isPartialLeave(day.workForm) ? "반차 출근" : null}
                meta={`${
                  day.workForm === "other" && day.workNote
                    ? `기타 · ${day.workNote}`
                    : (WORK_FORM_LABEL[day.workForm] ?? "일근")
                }${
                  day.leaveSlot ? ` · ${SLOT_LABEL[day.leaveSlot]}` : ""
                } · ${formatKstDateTime(day.clockInAt)}`}
              />
              {/* PC: 응원카드 옆 빈 공간에 스티커 메모 (사진 크기는 그대로·상단 정렬·내부 스크롤) */}
              {desktopSplit && stickyNoteSlot ? (
                <div className="flex max-h-[calc(100dvh-220px)] min-w-0 flex-1 flex-col items-start self-start overflow-y-auto overscroll-contain [overflow-anchor:none] pr-1">
                  {stickyNoteSlot}
                </div>
              ) : null}
            </div>
          )
        ) : null}
      </div>

      {showRoutineRow ? (
        <div
          className={cn(
            "flex shrink-0 flex-wrap items-center gap-2 pt-1",
            desktopSplit ? "px-3 pb-2" : "px-5 pb-3",
          )}
          aria-label="출퇴근 반복 루틴"
        >
          {routines.map((item) => {
            const done = Boolean(routineChecks[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleRoutineOptimistic(item.id, !done)}
                title={`${item.phase === "clock_in" ? "출근 루틴 · 5분 후 알림" : "퇴근 루틴 · 퇴근 시 확인"} · 클릭해서 ${done ? "해제" : "완료"}`}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-full px-3 leading-none font-semibold tracking-tight transition-all active:scale-95 disabled:opacity-50",
                  desktopSplit
                    ? "min-h-[32px] text-[11px]"
                    : "h-6 text-[11px]",
                  done
                    ? "bg-[var(--totd-accent)] text-white shadow-xs"
                    : item.phase === "clock_in"
                      ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)] hover:bg-[var(--totd-soft)]"
                      : "bg-[var(--totd-accent-wash)] text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-wash-2)] hover:text-[var(--totd-accent-ink)]",
                )}
              >
                {done ? (
                  <Check className="size-2.5 shrink-0 stroke-[3]" />
                ) : (
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      item.phase === "clock_in"
                        ? "bg-[var(--totd-accent)]/70"
                        : "bg-[var(--totd-accent-light)]",
                    )}
                  />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {canEditTasks && !isPlanBlocksView ? (
        <form
          className="space-y-2 px-5 pb-3"
          onSubmit={(event) => {
            event.preventDefault();
            // 아이폰 자동완성식 단축어 제안이 떠 있을 때 Enter → 단축어 먼저 적용
            if (shortcutMatch) {
              applyShortcutSuggestion();
              return;
            }
            const trimmed = title.trim();
            if (!trimmed) return;
            const pickedSchedDate = showScheduledPicker ? scheduledDate : "";
            const pickedSchedTime = showScheduledPicker ? scheduledTime : "";
            const pickedSchedEndTime =
              showScheduledPicker && scheduledTime ? scheduledEndTime : "";
            const pickedDueDate = showDuePicker ? dueDate : "";
            const pickedDueTime = showDuePicker ? dueTime : "";
            const pickedLinkMemo = showLinkMemo ? linkMemo : "";
            setTitle("");
            setScheduledDate("");
            setScheduledTime("");
            setScheduledEndTime("");
            setShowScheduledPicker(false);
            setDueDate("");
            setDueTime("");
            setShowDuePicker(false);
            setLinkMemo("");
            setShowLinkMemo(false);
            setDismissedShortcutKey(null);
            addTaskOptimistic(trimmed, {
              dueDate: pickedDueDate || null,
              dueTime: pickedDueDate ? pickedDueTime : "",
              scheduledDate: pickedSchedDate || null,
              scheduledTime: pickedSchedDate ? pickedSchedTime : "",
              scheduledEndTime:
                pickedSchedDate && pickedSchedTime ? pickedSchedEndTime : "",
              linkMemo: pickedLinkMemo,
              labelId: selectedLabelId,
            });
            if (pickedSchedDate) {
              void checkAndAlertConflict(
                pickedSchedDate,
                pickedSchedTime,
                pickedSchedEndTime,
              );
              if (!pickedDueDate && pickedSchedDate !== day.date) {
                const datePart = pickedSchedDate.slice(5).replace("-", ".");
                const timePart = pickedSchedTime
                  ? pickedSchedEndTime
                    ? `${pickedSchedTime}~${pickedSchedEndTime}`
                    : pickedSchedTime
                  : "";
                setScheduledNotice({
                  date: pickedSchedDate,
                  label: timePart ? `${datePart} ${timePart}` : datePart,
                  title: trimmed,
                });
              }
            }
          }}
        >
          {shortcutMatch ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--totd-soft)] px-3 py-2 text-[12px]">
              <button
                type="button"
                onClick={applyShortcutSuggestion}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span className="shrink-0 rounded bg-white px-2 py-1 text-[11px] font-semibold text-[var(--totd-accent)]">
                  단축어
                </span>
                <span className="truncate font-semibold text-[var(--foreground)]">
                  {shortcutMatch.shortcut.replacement}
                </span>
                {shortcutMatch.shortcut.defaultTime ? (
                  <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[var(--totd-accent-ink)]">
                    {shortcutMatch.shortcut.defaultTime}
                  </span>
                ) : null}
                <span className="ml-auto shrink-0 text-[11px] font-semibold text-[var(--totd-accent)]">
                  Enter
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setDismissedShortcutKey(
                    `${shortcutMatch.shortcut.id}:${title}`,
                  )
                }
                className="shrink-0 rounded p-1 text-[var(--totd-muted)] hover:bg-white hover:text-[var(--foreground)]"
                aria-label="제안 닫기"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}

          {taskLabels.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedLabelId(null)}
                className={cn(
                  "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                  selectedLabelId == null
                    ? "bg-[var(--foreground)] text-[var(--background)]"
                    : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
                )}
              >
                없음
              </button>
              {taskLabels.map((label) => (
                <button
                  key={label.id}
                  type="button"
                  onClick={() =>
                    setSelectedLabelId((prev) =>
                      prev === label.id ? null : label.id,
                    )
                  }
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                    selectedLabelId === label.id
                      ? "text-white"
                      : "bg-[var(--totd-gray-100)] text-[var(--totd-gray-700)]",
                  )}
                  style={
                    selectedLabelId === label.id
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
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            {FEATURE_TASK_WORK_DESK ? (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (showScheduledPicker) {
                      setShowScheduledPicker(false);
                      setScheduledDate("");
                      setScheduledTime("");
                      setScheduledEndTime("");
                    } else {
                      setScheduledDate(day.date);
                      setShowScheduledPicker(true);
                    }
                  }}
                  aria-pressed={showScheduledPicker}
                  aria-label="일시(회의·교육) 토글"
                  title={
                    showScheduledPicker
                      ? "일시 해제"
                      : "일시 설정 (회의·교육)"
                  }
                  className={cn(
                    "grid size-9 place-items-center rounded-xl transition-colors",
                    showScheduledPicker
                      ? "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]"
                      : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)] hover:bg-[var(--totd-gray-200)] hover:text-[var(--totd-gray-700)]",
                  )}
                >
                  <Clock className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showDuePicker) {
                      setShowDuePicker(false);
                      setDueDate("");
                      setDueTime("");
                    } else {
                      setDueDate(day.date);
                      setShowDuePicker(true);
                    }
                  }}
                  aria-pressed={showDuePicker}
                  aria-label="마감일 토글"
                  title={showDuePicker ? "마감일 해제" : "마감일 설정"}
                  className={cn(
                    "grid size-9 place-items-center rounded-xl transition-colors",
                    showDuePicker
                      ? "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]"
                      : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)] hover:bg-[var(--totd-gray-200)] hover:text-[var(--totd-gray-700)]",
                  )}
                >
                  <Flag className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showLinkMemo) {
                      setShowLinkMemo(false);
                      setLinkMemo("");
                    } else {
                      setShowLinkMemo(true);
                    }
                  }}
                  aria-pressed={showLinkMemo}
                  aria-label="링크/메모 토글"
                  title={showLinkMemo ? "링크/메모 해제" : "링크/메모 추가"}
                  className={cn(
                    "grid size-9 place-items-center rounded-xl transition-colors",
                    showLinkMemo
                      ? "bg-[var(--totd-good-soft)] text-[var(--totd-good-ink)]"
                      : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)] hover:bg-[var(--totd-gray-200)] hover:text-[var(--totd-gray-700)]",
                  )}
                >
                  <Link2 className="size-4" />
                </button>
                {FEATURE_TODAY_DUE_SHEET ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPeekDate(day.date);
                      setDueSheetOpen(true);
                    }}
                    aria-label="미니 달력 열기"
                    title="미니 달력"
                    className="grid size-9 place-items-center rounded-xl bg-[var(--totd-gray-100)] text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-gray-200)] hover:text-[var(--totd-gray-700)]"
                  >
                    <CalendarDays className="size-4" />
                  </button>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (showLinkMemo) {
                    setShowLinkMemo(false);
                    setLinkMemo("");
                  } else {
                    setShowLinkMemo(true);
                  }
                }}
                aria-pressed={showLinkMemo}
                aria-label="링크/메모 토글"
                title={showLinkMemo ? "링크/메모 해제" : "링크/메모 추가"}
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-xl transition-colors",
                  showLinkMemo
                    ? "bg-[var(--totd-good-soft)] text-[var(--totd-good-ink)]"
                    : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)] hover:bg-[var(--totd-gray-200)] hover:text-[var(--totd-gray-700)]",
                )}
              >
                <Link2 className="size-4" />
              </button>
            )}
            <Input
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setDismissedShortcutKey(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Tab" && shortcutMatch) {
                  event.preventDefault();
                  applyShortcutSuggestion();
                } else if (event.key === "Escape" && shortcutMatch) {
                  event.preventDefault();
                  setDismissedShortcutKey(
                    `${shortcutMatch.shortcut.id}:${title}`,
                  );
                }
              }}
              placeholder={
                FEATURE_TASK_WORK_DESK
                  ? "업무·회의·교육 입력"
                  : "할 일을 입력하세요"
              }
              className="h-10 min-w-0 flex-1 rounded-xl border-0 bg-[var(--totd-gray-100)] px-3 text-[14px] text-[var(--foreground)] shadow-none placeholder:text-[var(--totd-muted)] focus-visible:ring-[var(--totd-accent)]/30"
            />
            <Button
              type="submit"
              size="icon-lg"
              disabled={busy}
              className="size-10 shrink-0 rounded-xl bg-[var(--totd-accent)] text-white hover:bg-[var(--totd-blue-press)]"
              aria-label="할 일 추가"
            >
              <Plus className="size-5" />
            </Button>
          </div>

          {FEATURE_TASK_WORK_DESK && showScheduledPicker ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--totd-accent-soft)] px-3 py-2">
              <span className="shrink-0 text-[11px] font-semibold text-[var(--totd-accent-ink)]">
                일시
              </span>
              <Input
                type="date"
                value={scheduledDate}
                onChange={(event) => {
                  const next = event.target.value;
                  setScheduledDate(next);
                  if (!next) {
                    setScheduledTime("");
                    setScheduledEndTime("");
                  }
                }}
                className="h-8 w-[8.25rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[var(--foreground)] shadow-none focus-visible:ring-[var(--totd-accent)]/30"
                aria-label="일정 일자"
              />
              <div className="flex items-center gap-1">
                <Input
                  type="time"
                  value={scheduledTime}
                  onChange={(event) => {
                    const next = event.target.value;
                    setScheduledTime(next);
                    if (!next) setScheduledEndTime("");
                  }}
                  step={60}
                  className="h-8 w-[6.4rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[var(--foreground)] shadow-none focus-visible:ring-[var(--totd-accent)]/30"
                  aria-label="일정 시작 시각"
                />
                <span className="text-[11px] font-semibold text-[var(--totd-accent-ink)]">~</span>
                <Input
                  type="time"
                  value={scheduledEndTime}
                  disabled={!scheduledTime}
                  onChange={(event) => setScheduledEndTime(event.target.value)}
                  step={60}
                  className="h-8 w-[6.4rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[var(--foreground)] shadow-none focus-visible:ring-[var(--totd-accent)]/30 disabled:opacity-45"
                  aria-label="일정 종료 시각 (선택)"
                  title="종료 시각 (선택)"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setScheduledDate("");
                  setScheduledTime("");
                  setScheduledEndTime("");
                  setShowScheduledPicker(false);
                }}
                className="ml-auto grid size-7 place-items-center rounded-lg text-[var(--totd-muted)] hover:bg-white hover:text-[var(--foreground)]"
                aria-label="일시 지우기"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}

          {FEATURE_TASK_WORK_DESK && showDuePicker ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--totd-accent-wash-2)] px-3 py-2">
              <span className="shrink-0 text-[11px] font-semibold text-[var(--totd-blue-press)]">
                마감
              </span>
              <Input
                type="date"
                value={dueDate}
                onChange={(event) => {
                  const next = event.target.value;
                  setDueDate(next);
                  if (!next) setDueTime("");
                }}
                className="h-8 w-[8.75rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[var(--foreground)] shadow-none focus-visible:ring-[var(--totd-accent)]/30"
                aria-label="마감일"
              />
              <Input
                type="time"
                value={dueTime}
                onChange={(event) => setDueTime(event.target.value)}
                step={60}
                className="h-8 w-[6.75rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[var(--foreground)] shadow-none focus-visible:ring-[var(--totd-accent)]/30"
                aria-label="마감 시각"
              />
              <button
                type="button"
                onClick={() => {
                  setDueDate("");
                  setDueTime("");
                  setShowDuePicker(false);
                }}
                className="ml-auto grid size-7 place-items-center rounded-lg text-[var(--totd-muted)] hover:bg-white hover:text-[var(--foreground)]"
                aria-label="마감 지우기"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}

          {showLinkMemo ? (
            <div className="flex items-center gap-2 rounded-xl bg-[var(--totd-good-soft)] px-3 py-2">
              <Link2 className="size-3.5 shrink-0 text-[var(--totd-good-ink)]" />
              <Input
                value={linkMemo}
                onChange={(event) => setLinkMemo(event.target.value)}
                maxLength={2000}
                placeholder="링크나 메모를 붙여넣으세요 (자동 연결 없음)"
                aria-label="링크/메모"
                className="h-8 min-w-0 flex-1 rounded-lg border-0 bg-white px-2 text-[12px] text-[var(--foreground)] shadow-none placeholder:text-[var(--totd-muted)] focus-visible:ring-[var(--totd-good-ink)]/30"
              />
              <button
                type="button"
                onClick={() => {
                  setLinkMemo("");
                  setShowLinkMemo(false);
                }}
                className="grid size-7 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] hover:bg-white hover:text-[var(--foreground)]"
                aria-label="링크/메모 지우기"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}
        </form>
      ) : null}

      {!isPlanBlocksView && scheduledNotice ? (
        <div className="mx-5 mb-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--totd-accent-soft)] px-3 py-2 text-[12px] text-[var(--totd-accent-ink)] dark:bg-[var(--totd-soft)] dark:text-[var(--totd-accent-light)]">
          <span className="min-w-0 truncate">
            <strong className="font-semibold tabular-nums">
              {scheduledNotice.label}
            </strong>{" "}
            일정에 등록했어요
          </span>
          {FEATURE_TODAY_DUE_SHEET ? (
            <button
              type="button"
              onClick={() => {
                setPeekDate(scheduledNotice.date);
                setDueSheetOpen(true);
                setScheduledNotice(null);
              }}
              className="shrink-0 font-semibold text-[var(--totd-accent-ink)] underline underline-offset-2 dark:text-[var(--totd-accent-light)]"
            >
              보기
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        className={cn(
          "px-3 pb-2",
          isPlanBlocksView && "flex min-h-0 flex-1 flex-col",
        )}
      >
        {!isPlanBlocksView && day.tasks.some((t) => t.examProgramId) ? (
          <div className="mb-2 flex gap-1 px-1">
            <button
              type="button"
              onClick={() => setExamListFilter("all")}
              className={cn(
                "rounded-lg px-3 text-[11px] font-semibold",
                desktopSplit ? "min-h-[32px]" : "h-7",
                examListFilter === "all"
                  ? "bg-[var(--foreground)] text-[var(--background)]"
                  : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
              )}
            >
              전체
            </button>
            <button
              type="button"
              onClick={() => setExamListFilter("exam")}
              className={cn(
                "rounded-lg px-3 text-[11px] font-semibold",
                desktopSplit ? "min-h-[32px]" : "h-7",
                examListFilter === "exam"
                  ? "bg-[var(--totd-accent)] text-white"
                  : "bg-[var(--totd-gray-100)] text-[var(--totd-muted)]",
              )}
            >
              시험만
            </button>
          </div>
        ) : null}
        {isPlanBlocksView ? (
          planBlocksPanel
        ) : sortedTasks.length === 0 ? (
          <div className="mx-2 rounded-2xl bg-[var(--totd-gray-50)] px-4 py-8 text-center">
            <p className="text-[14px] font-semibold text-[var(--foreground)]">
              {examListFilter === "exam"
                ? "오늘 보이는 시험 업무가 없어요"
                : "아직 할 일이 없어요"}
            </p>
            <p className="mt-1 text-[12px] text-[var(--totd-muted)]">
              {examListFilter === "exam"
                ? "시험일 탭에서 회차 업무를 생성하면 여기서도 볼 수 있어요."
                : isPartialLeave(day.workForm)
                  ? "반차인 날도 짧게 할 일을 적어보세요."
                  : FEATURE_TASK_WORK_DESK
                    ? "업무를 적고, 필요하면 마감일·시각을 골라 보세요."
                    : "일정에 맞춰 오늘 할 일을 적어보세요."}
            </p>
          </div>
        ) : (
          <div className={cn(desktopSplit ? "px-1" : "space-y-3")}>
            {taskListSections.map((section) => (
              <div key={desktopSplit ? "desktop-grid" : section.id}>
                {!desktopSplit &&
                (taskSections.length > 1 || section.id === "pinned") ? (
                  <p
                    className={cn(
                      "mb-1 flex items-center gap-1 px-2 text-[11px] font-semibold tracking-wide",
                      section.id === "overdue"
                        ? "text-[var(--totd-blue-press)]"
                        : section.id === "pinned"
                          ? "text-[var(--totd-accent)]"
                          : "text-[var(--totd-muted)]",
                    )}
                  >
                    {section.id === "pinned" ? (
                      <Pin className="size-3" />
                    ) : null}
                    {SECTION_LABEL[section.id]}
                    <span className="ml-1 font-semibold text-[var(--totd-muted)]">
                      {section.tasks.length}
                    </span>
                  </p>
                ) : null}
                <ul
                  className={cn(
                    desktopSplit
                      ? "grid grid-cols-1 gap-2 content-start min-[1180px]:grid-cols-2"
                      : "space-y-1",
                  )}
                >
                  {section.tasks.map((task) => {
                    const checked = task.status === "done";
                    const dueLabel = formatDueLabel(task, day.date);
                    const scheduledLabel = formatScheduledLabel(task, day.date);
                    const inProgressNow = isTaskInProgressNow(
                      task,
                      nowClock.day,
                      nowClock.hm,
                    );
                    const isOverdue = Boolean(
                      !checked && task.dueDate && task.dueDate < day.date,
                    );
                    const isOptimistic = task.id.startsWith("optimistic-");
                    const isEditing = editingTaskId === task.id;
                    const canDrag =
                      !isOptimistic &&
                      !isEditing &&
                      canEditTasks &&
                      !busy &&
                      (task.day ?? day.date) === day.date;

                    if (isEditing) {
                      return (
                        <li
                          key={task.id}
                          className={cn(
                            "rounded-2xl bg-[var(--totd-accent-wash-2)] p-3",
                            desktopSplit && "col-span-2",
                          )}
                        >
                          <form
                            className="space-y-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const trimmed = editTitle.trim();
                              if (!trimmed) return;
                              void run(async () => {
                                const next = await updateTaskDetails(
                                  task.id,
                                  {
                                    title: trimmed,
                                    scheduledDate: editScheduledDate || null,
                                    scheduledTime: editScheduledDate
                                      ? editScheduledTime
                                      : "",
                                    scheduledEndTime:
                                      editScheduledDate && editScheduledTime
                                        ? editScheduledEndTime
                                        : "",
                                    dueDate: editDueDate || null,
                                    time: editDueDate ? editDueTime : "",
                                    priority: editPriority,
                                    pinned: editPinned,
                                    linkMemo: editLinkMemo,
                                    labelId: editLabelId,
                                  },
                                  day.date,
                                );
                                setEditingTaskId(null);
                                if (editScheduledDate) {
                                  void checkAndAlertConflict(
                                    editScheduledDate,
                                    editScheduledTime,
                                    editScheduledEndTime,
                                    task.id,
                                  );
                                }
                                return next;
                              });
                            }}
                          >
                            <Input
                              autoFocus
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="h-9 rounded-xl border-0 bg-white px-3 text-[14px] font-medium text-[var(--foreground)] shadow-none"
                              aria-label="업무 제목 수정"
                            />
                            <div className="flex items-center gap-2 rounded-xl bg-[var(--totd-good-soft)] px-2 py-2">
                              <Link2 className="size-3.5 shrink-0 text-[var(--totd-good-ink)]" />
                              <Input
                                value={editLinkMemo}
                                onChange={(e) => setEditLinkMemo(e.target.value)}
                                maxLength={2000}
                                placeholder="링크/메모 (복붙용, 자동 연결 없음)"
                                aria-label="링크/메모 수정"
                                className="h-8 min-w-0 flex-1 rounded-lg border-0 bg-white px-2 text-[12px] shadow-none"
                              />
                              {editLinkMemo.trim() ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyTaskLinkMemo(
                                      task.id,
                                      editLinkMemo,
                                    )
                                  }
                                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-white px-2 text-[11px] font-semibold text-[var(--totd-good-ink)] hover:bg-[var(--totd-good-soft-2)]"
                                  title="링크/메모 복사"
                                >
                                  {copiedTaskId === task.id ? (
                                    <Check className="size-3" />
                                  ) : (
                                    <Copy className="size-3" />
                                  )}
                                  {copiedTaskId === task.id ? "복사됨" : "복사"}
                                </button>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {PRIORITY_CYCLE.map((prio) => (
                                <button
                                  key={prio}
                                  type="button"
                                  onClick={() => setEditPriority(prio)}
                                  className={cn(
                                    "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                                    editPriority === prio
                                      ? prio === "urgent"
                                        ? "bg-[var(--totd-danger)] text-white"
                                        : prio === "high"
                                          ? "bg-[var(--totd-warm-ink)] text-[var(--background)]"
                                          : "bg-[var(--foreground)] text-[var(--background)]"
                                      : "bg-white text-[var(--totd-muted)]",
                                  )}
                                >
                                  {PRIORITY_LABEL[prio]}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setEditPinned((v) => !v)}
                                className={cn(
                                  "ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                                  editPinned
                                    ? "bg-[var(--totd-accent)] text-white"
                                    : "bg-white text-[var(--totd-muted)]",
                                )}
                              >
                                <Pin className="size-3" />
                                {editPinned ? "고정됨" : "상단 고정"}
                              </button>
                            </div>

                            {taskLabels.length > 0 ? (
                              <div className="space-y-2">
                                <span className="text-[11px] font-semibold text-[var(--totd-gray-700)]">
                                  카테고리
                                </span>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditLabelId(null)}
                                    className={cn(
                                      "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                                      editLabelId == null
                                        ? "bg-[var(--foreground)] text-[var(--background)]"
                                        : "bg-white text-[var(--totd-muted)]",
                                    )}
                                  >
                                    없음
                                  </button>
                                  {taskLabels.map((label) => (
                                    <button
                                      key={label.id}
                                      type="button"
                                      onClick={() =>
                                        setEditLabelId((prev) =>
                                          prev === label.id ? null : label.id,
                                        )
                                      }
                                      className={cn(
                                        "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                                        editLabelId === label.id
                                          ? "text-white"
                                          : "bg-white text-[var(--totd-gray-700)]",
                                      )}
                                      style={
                                        editLabelId === label.id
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
                                </div>
                              </div>
                            ) : null}

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="w-7 text-[11px] font-semibold text-[var(--totd-accent-ink)]">
                                일시
                              </span>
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
                                className="h-8 w-[8.25rem] rounded-lg border-0 bg-white px-2 text-[11px] tabular-nums shadow-none"
                              />
                              <div className="flex items-center gap-1">
                                <Input
                                  type="time"
                                  value={editScheduledTime}
                                  onChange={(e) => {
                                    setEditScheduledTime(e.target.value);
                                    if (!e.target.value)
                                      setEditScheduledEndTime("");
                                  }}
                                  step={60}
                                  className="h-8 w-[6.1rem] rounded-lg border-0 bg-white px-2 text-[11px] tabular-nums shadow-none"
                                  aria-label="일정 시작 시각 수정"
                                />
                                <span className="text-[11px] font-semibold text-[var(--totd-accent-ink)]">
                                  ~
                                </span>
                                <Input
                                  type="time"
                                  value={editScheduledEndTime}
                                  disabled={!editScheduledTime}
                                  onChange={(e) =>
                                    setEditScheduledEndTime(e.target.value)
                                  }
                                  step={60}
                                  className="h-8 w-[6.1rem] rounded-lg border-0 bg-white px-2 text-[11px] tabular-nums shadow-none disabled:opacity-45"
                                  aria-label="일정 종료 시각 수정 (선택)"
                                  title="종료 시각 (선택)"
                                />
                              </div>
                              {editScheduledDate ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditScheduledDate("");
                                    setEditScheduledTime("");
                                    setEditScheduledEndTime("");
                                  }}
                                  className="text-[11px] font-semibold text-[var(--totd-muted)] hover:text-[var(--foreground)]"
                                >
                                  해제
                                </button>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="w-7 text-[11px] font-semibold text-[var(--totd-blue-press)]">
                                마감
                              </span>
                              <Input
                                type="date"
                                value={editDueDate}
                                onChange={(e) => {
                                  setEditDueDate(e.target.value);
                                  if (!e.target.value) setEditDueTime("");
                                }}
                                className="h-8 w-[8.5rem] rounded-lg border-0 bg-white px-2 text-[11px] tabular-nums shadow-none"
                              />
                              <Input
                                type="time"
                                value={editDueTime}
                                onChange={(e) => setEditDueTime(e.target.value)}
                                step={60}
                                className="h-8 w-[6.25rem] rounded-lg border-0 bg-white px-2 text-[11px] tabular-nums shadow-none"
                              />
                              {editDueDate ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditDueDate("");
                                    setEditDueTime("");
                                  }}
                                  className="text-[11px] font-semibold text-[var(--totd-muted)] hover:text-[var(--foreground)]"
                                >
                                  해제
                                </button>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-1">
                                {(
                                  [
                                    { label: "오늘", date: day.date },
                                    {
                                      label: "내일",
                                      date: nextDateKey(day.date),
                                    },
                                    {
                                      label: "다음 주",
                                      date: addDaysKey(day.date, 7),
                                    },
                                  ] as const
                                ).map((quick) => (
                                  <button
                                    key={quick.label}
                                    type="button"
                                    onClick={() =>
                                      applyQuickShiftInEdit(quick.date)
                                    }
                                    className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[var(--totd-gray-700)] hover:bg-[var(--totd-soft)] hover:text-[var(--totd-blue-press)]"
                                  >
                                    {quick.label}
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditingTaskId(null)}
                                  className="h-8 rounded-lg px-3 text-[11px] text-[var(--totd-muted)]"
                                >
                                  취소
                                </Button>
                                <Button
                                  type="submit"
                                  size="sm"
                                  disabled={busy}
                                  className="h-8 rounded-lg bg-[var(--totd-accent)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--totd-blue-press)]"
                                >
                                  저장
                                </Button>
                              </div>
                            </div>
                          </form>
                        </li>
                      );
                    }

                    const dragSource = dragId
                      ? day.tasks.find((item) => item.id === dragId)
                      : null;
                    const isDropTarget =
                      Boolean(dragSource) &&
                      dragId !== task.id &&
                      canDrag &&
                      sectionForTask(dragSource!, day.date) ===
                        sectionForTask(task, day.date);

                    return (
                      <li
                        key={task.id}
                        data-today-task-id={
                          desktopSplit ? task.id : undefined
                        }
                        tabIndex={FEATURE_TASK_LIST_RANK && canEditTasks ? 0 : undefined}
                        onClick={() => {
                          if (
                            FEATURE_TASK_LIST_RANK &&
                            canEditTasks &&
                            !isOptimistic
                          ) {
                            setRankFocusTaskId(task.id);
                          }
                        }}
                        onDragOver={(event) => {
                          if (!canDrag) return;
                          const hasPayload =
                            Boolean(dragId) ||
                            event.dataTransfer.types.includes("text/plain");
                          if (!hasPayload) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          if (!canDrag) return;
                          const sourceId =
                            dragId ||
                            event.dataTransfer.getData("text/plain") ||
                            null;
                          void onDropReorder(task.id, sourceId);
                        }}
                        onDragEnd={() => setDragId(null)}
                        className={cn(
                          "group flex items-start gap-2 rounded-xl transition-colors",
                          desktopSplit
                            ? "min-w-0 px-2 py-2"
                            : "px-3 py-2",
                          desktopSplit &&
                            task.status === "done" &&
                            "opacity-75",
                          task.status === "doing"
                            ? "today-task-card today-task-card--doing"
                            : task.status === "done"
                              ? "today-task-card today-task-card--done"
                              : isOverdue
                                ? "today-task-card today-task-card--overdue"
                                : task.pinned
                                  ? "today-task-card today-task-card--pinned"
                                  : "today-task-card",
                          dragId === task.id && "opacity-60",
                          isDropTarget &&
                            "ring-2 ring-[var(--totd-accent)]/35 ring-offset-1 ring-offset-transparent",
                          FEATURE_TASK_LIST_RANK &&
                            taskListRankFocusClass(
                              rankFocusTaskId === task.id,
                            ),
                          agendaFlashTaskId === task.id &&
                            "ring-2 ring-[var(--totd-accent)]/50 ring-offset-2 ring-offset-white",
                        )}
                      >
                        {canDrag ? (
                          <span
                            draggable
                            title="끌어다 놓아 순위 변경"
                            aria-label="끌어다 놓아 순위 변경"
                            onDragStart={(event) => {
                              event.dataTransfer.setData(
                                "text/plain",
                                task.id,
                              );
                              event.dataTransfer.effectAllowed = "move";
                              const row = event.currentTarget.closest("li");
                              if (row instanceof HTMLElement) {
                                event.dataTransfer.setDragImage(row, 20, 16);
                              }
                              setDragId(task.id);
                            }}
                            onDragEnd={() => setDragId(null)}
                            className="-ml-1 flex h-[20px] shrink-0 cursor-grab items-center text-[var(--totd-gray-400)] active:cursor-grabbing"
                          >
                            <GripVertical className="size-3.5" />
                          </span>
                        ) : null}
                        <Checkbox
                          checked={checked}
                          disabled={isOptimistic || busy || !canEditTasks}
                          onCheckedChange={() =>
                            void run(() =>
                              patchTask(
                                task.id,
                                checked ? "todo" : "done",
                                day.date,
                              ),
                            )
                          }
                          className="mt-[2px] size-[16px] shrink-0 rounded-[5px] bg-white shadow-[inset_0_0_0_1px_var(--totd-gray-400)] data-checked:bg-[var(--totd-accent)] data-checked:shadow-none"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              className="min-w-0 flex-1 text-left"
                              disabled={isOptimistic || busy || !canEditTasks}
                              onClick={() =>
                                void run(() =>
                                  patchTask(
                                    task.id,
                                    nextStatus(task.status),
                                    day.date,
                                  ),
                                )
                              }
                            >
                              <p
                                className={cn(
                                  "flex items-start gap-2 text-[13.5px] leading-[20px] font-medium break-words text-[var(--foreground)]",
                                  checked && "text-[var(--totd-muted)] line-through",
                                )}
                              >
                                {task.labelId && labelById.get(task.labelId) ? (
                                  <span
                                    className="mt-[5px] size-2 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor: labelById.get(
                                        task.labelId,
                                      )!.color,
                                    }}
                                    title={labelById.get(task.labelId)!.name}
                                  />
                                ) : null}
                                <span className="min-w-0">{task.title}</span>
                              </p>
                            </button>
                            <div
                              className={cn(
                                "flex shrink-0 flex-wrap items-center justify-end gap-1",
                                desktopSplit ? "min-h-[26px]" : "h-[20px]",
                              )}
                            >
                              {scheduledLabel ? (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-md px-2 leading-none font-semibold tabular-nums",
                                    desktopSplit
                                      ? "min-h-[26px] text-[11px]"
                                      : "h-[20px] text-[11px]",
                                    inProgressNow
                                      ? "bg-[var(--totd-accent)] text-white shadow-[0_2px_8px_rgba(110,68,255,0.32)]"
                                      : "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]",
                                  )}
                                  title={
                                    inProgressNow ? "지금 진행 중인 일정" : undefined
                                  }
                                >
                                  {inProgressNow ? (
                                    <span className="relative flex size-1.5 shrink-0">
                                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
                                      <span className="relative inline-flex size-1.5 rounded-full bg-white" />
                                    </span>
                                  ) : (
                                    <Clock className="size-2.5" />
                                  )}
                                  {scheduledLabel}
                                </span>
                              ) : null}
                              {dueLabel ? (
                                <span
                                  className={cn(
                                    "inline-flex items-center rounded-[5px] px-2 leading-none tabular-nums",
                                    desktopSplit
                                      ? "min-h-[26px] text-[11px]"
                                      : "h-[20px] text-[11px]",
                                    isOverdue
                                      ? "bg-[var(--totd-accent)]/[0.11] font-semibold text-[var(--totd-accent-ink)] dark:bg-[var(--totd-accent)]/18 dark:text-[var(--totd-accent-light)]"
                                      : "bg-[var(--totd-accent)]/[0.06] font-medium text-[var(--totd-accent-ink)] dark:bg-[var(--totd-accent)]/10 dark:text-[var(--totd-accent-light)]",
                                  )}
                                >
                                  {dueLabel}
                                </span>
                              ) : null}
                              {canEditTasks ? (
                                <div
                                  className={cn(
                                    "items-center gap-1",
                                    task.pinned
                                      ? "flex"
                                      : "hidden group-hover:flex",
                                  )}
                                >
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    className={cn(
                                      desktopSplit
                                        ? "size-8 min-h-[32px] min-w-[32px] hover:bg-transparent"
                                        : "size-5 hover:bg-transparent",
                                      task.pinned
                                        ? "text-[var(--totd-accent)]"
                                        : "text-[var(--totd-muted)] hover:text-[var(--totd-accent)]",
                                    )}
                                    disabled={isOptimistic || busy}
                                    onClick={() =>
                                      void run(() =>
                                        updateTaskDetails(
                                          task.id,
                                          { pinned: !task.pinned },
                                          day.date,
                                        ),
                                      )
                                    }
                                    aria-label={
                                      task.pinned ? "고정 해제" : "상단 고정"
                                    }
                                    title={
                                      task.pinned ? "고정 해제" : "상단 고정"
                                    }
                                  >
                                    <Pin className="size-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    className={cn(
                                      desktopSplit
                                        ? "size-8 min-h-[32px] min-w-[32px] text-[var(--totd-muted)] hover:bg-transparent hover:text-[var(--totd-accent)]"
                                        : "size-5 text-[var(--totd-muted)] hover:bg-transparent hover:text-[var(--totd-accent)]",
                                      task.pinned &&
                                        "hidden group-hover:inline-flex",
                                    )}
                                    disabled={isOptimistic || busy}
                                    onClick={() => startEditTask(task)}
                                    aria-label="수정"
                                    title="수정"
                                  >
                                    <Pencil className="size-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    className={cn(
                                      desktopSplit
                                        ? "size-8 min-h-[32px] min-w-[32px] text-[var(--totd-muted)] hover:bg-transparent hover:text-[var(--totd-blue-press)]"
                                        : "size-5 text-[var(--totd-muted)] hover:bg-transparent hover:text-[var(--totd-blue-press)]",
                                      task.pinned &&
                                        "hidden group-hover:inline-flex",
                                    )}
                                    disabled={isOptimistic || busy}
                                    onClick={() =>
                                      void run(() =>
                                        removeTask(task.id, day.date),
                                      )
                                    }
                                    aria-label="삭제"
                                    title="삭제"
                                  >
                                    <Trash2 className="size-3" />
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                          </div>
                          <div
                            className={cn(
                              "flex items-center justify-between gap-2",
                              desktopSplit ? "mt-1" : "mt-2",
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-1">
                              <div className="inline-flex items-center gap-[2px] rounded-[7px] bg-[var(--totd-gray-100)] p-[2px] dark:bg-white/[0.06]">
                                {STATUS_CYCLE.map((status) => {
                                  const active = task.status === status;
                                  return (
                                    <button
                                      key={status}
                                      type="button"
                                      disabled={
                                        isOptimistic || busy || !canEditTasks
                                      }
                                      onClick={() =>
                                        void run(() =>
                                          patchTask(task.id, status, day.date),
                                        )
                                      }
                                      className={cn(
                                        "inline-flex items-center justify-center rounded-[5px] leading-none font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--totd-accent)]/35",
                                        desktopSplit
                                          ? "min-h-[26px] px-2 text-[11px]"
                                          : "h-[20px] px-2 text-[11px]",
                                        active
                                          ? status === "done"
                                            ? "bg-[var(--totd-good-soft)] text-[var(--totd-good-ink)]"
                                            : status === "doing"
                                              ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)] dark:bg-[var(--totd-accent)]/22 dark:text-[var(--totd-accent-light)]"
                                              : "bg-[var(--card)] text-[var(--totd-gray-700)] shadow-xs dark:bg-[var(--totd-hover)] dark:text-[var(--foreground)]"
                                          : "text-[var(--totd-muted)] hover:text-[var(--foreground)]",
                                      )}
                                    >
                                      {STATUS_LABEL[status]}
                                    </button>
                                  );
                                })}
                              </div>
                              {FEATURE_TASK_LIST_RANK ? (
                                <TaskListRankBadge rank={task.listRank} />
                              ) : null}
                              {!isOptimistic ? (
                                <button
                                  type="button"
                                  disabled={busy || !canEditTasks}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (memoDraftTaskId === task.id) {
                                      cancelInlineMemo();
                                      return;
                                    }
                                    startInlineMemo(task);
                                  }}
                                  className={cn(
                                    "grid shrink-0 place-items-center rounded-[5px] transition-colors disabled:opacity-40",
                                    desktopSplit
                                      ? "size-8 min-h-[32px] min-w-[32px]"
                                      : "size-5",
                                    (task.linkMemo ?? "").trim() ||
                                      memoDraftTaskId === task.id
                                      ? "text-[var(--totd-good-ink)] hover:bg-[var(--totd-good-soft)]"
                                      : "text-[var(--totd-muted)] hover:bg-black/[0.04] hover:text-[var(--totd-gray-700)] dark:hover:bg-white/[0.08]",
                                  )}
                                  aria-label={
                                    (task.linkMemo ?? "").trim()
                                      ? "링크/메모 수정"
                                      : "링크/메모 추가"
                                  }
                                  title={
                                    (task.linkMemo ?? "").trim()
                                      ? task.linkMemo
                                      : "링크/메모"
                                  }
                                >
                                  <Link2 className="size-3" />
                                </button>
                              ) : null}
                              {(task.linkMemo ?? "").trim() &&
                              memoDraftTaskId !== task.id ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyTaskLinkMemo(
                                      task.id,
                                      task.linkMemo,
                                    )
                                  }
                                  className={cn(
                                    "grid shrink-0 place-items-center rounded-[5px] text-[var(--totd-muted)] hover:bg-black/[0.04] hover:text-[var(--totd-good-ink)] dark:hover:bg-white/[0.08]",
                                    desktopSplit
                                      ? "size-8 min-h-[32px] min-w-[32px]"
                                      : "size-5",
                                  )}
                                  title="링크/메모 복사"
                                  aria-label="링크/메모 복사"
                                >
                                  {copiedTaskId === task.id ? (
                                    <Check className="size-3" />
                                  ) : (
                                    <Copy className="size-3" />
                                  )}
                                </button>
                              ) : null}
                            </div>
                            {canEditTasks && !checked ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void run(() =>
                                    updateTaskDetails(
                                      task.id,
                                      {
                                        priority: nextPriority(
                                          task.priority ?? "normal",
                                        ),
                                      },
                                      day.date,
                                    ),
                                  )
                                }
                                className={cn(
                                  "inline-flex h-[22px] items-center justify-center rounded-[5px] px-2 text-[11px] leading-none font-semibold transition-colors",
                                  task.priority === "urgent"
                                    ? "bg-[var(--totd-accent)]/[0.14] text-[var(--totd-accent-ink)] dark:bg-[var(--totd-accent)]/24 dark:text-[var(--totd-accent-light)]"
                                    : task.priority === "high"
                                      ? "bg-[var(--totd-accent)]/[0.07] text-[var(--totd-accent-ink)] dark:bg-[var(--totd-accent)]/12 dark:text-[var(--totd-accent-light)]"
                                      : "text-[var(--totd-muted)] hover:bg-black/[0.04] hover:text-[var(--totd-gray-700)] dark:hover:bg-white/[0.08]",
                                )}
                                title="클릭해서 중요도 변경 (일반 → 중요 → 긴급)"
                              >
                                {task.priority === "normal"
                                  ? "중요도"
                                  : PRIORITY_LABEL[task.priority]}
                              </button>
                            ) : null}
                          </div>
                          {memoDraftTaskId === task.id ? (
                            <div className="mt-1 flex items-center gap-1">
                              <Input
                                autoFocus
                                value={memoDraft}
                                onChange={(event) =>
                                  setMemoDraft(event.target.value)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    saveInlineMemo(task.id);
                                  } else if (event.key === "Escape") {
                                    event.preventDefault();
                                    cancelInlineMemo();
                                  }
                                }}
                                maxLength={2000}
                                placeholder="링크/메모 붙여넣기 · Enter 저장"
                                aria-label={`${task.title} 링크/메모`}
                                className="h-6 min-w-0 flex-1 rounded-md border-0 bg-[var(--totd-gray-100)] px-2 text-[11px] shadow-none dark:bg-white/[0.06]"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => saveInlineMemo(task.id)}
                                className="grid size-5 shrink-0 place-items-center rounded-[5px] text-[var(--totd-muted)] hover:bg-black/[0.04] hover:text-[var(--totd-good-ink)] disabled:opacity-40 dark:hover:bg-white/[0.08]"
                                aria-label="링크/메모 저장"
                                title="저장"
                              >
                                <Check className="size-3" />
                              </button>
                              <button
                                type="button"
                                onClick={cancelInlineMemo}
                                className="grid size-5 shrink-0 place-items-center rounded-[5px] text-[var(--totd-muted)] hover:bg-black/[0.04] hover:text-[var(--foreground)] dark:hover:bg-white/[0.08]"
                                aria-label="링크/메모 편집 취소"
                                title="취소"
                              >
                                <X className="size-3" />
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}

        {!isPlanBlocksView && FEATURE_TASK_WORK_DESK && !desktopSplit ? (
          <div className="mx-2 mt-3 space-y-2 shadow-[inset_0_1px_0_var(--totd-gray-200)] pt-3 pb-1">
            <div className="flex items-center justify-between px-1">
              <p className="text-[11px] font-semibold tracking-wide text-[var(--totd-muted)]">
                다가오는 일시 · 마감
              </p>
              {FEATURE_TODAY_DUE_SHEET ? (
                <button
                  type="button"
                  onClick={() => {
                    setPeekDate(day.date);
                    setDueSheetOpen(true);
                  }}
                  className="text-[11px] font-semibold text-[var(--totd-accent)]"
                >
                  미니달력 열기
                </button>
              ) : null}
            </div>
            {upcomingBlocks.length === 0 ? (
              <p className="rounded-lg bg-[var(--totd-gray-50)] px-3 py-2 text-[11.5px] text-[var(--totd-muted)]">
                예정된 일시나 마감 업무가 없어요
              </p>
            ) : (
              upcomingBlocks.map((task) => {
                const schedLabel = formatScheduledLabel(task, day.date);
                const dueLabel = formatDueLabel(task, day.date);
                const showSchedPrimary =
                  Boolean(schedLabel) &&
                  (!task.dueDate ||
                    (task.scheduledDate != null &&
                      task.scheduledDate <= task.dueDate));
                const overdue = Boolean(
                  !showSchedPrimary && task.dueDate && task.dueDate < day.date,
                );
                const targetPeek =
                  (showSchedPrimary ? task.scheduledDate : task.dueDate) ||
                  task.day ||
                  day.date;
                return (
                  <button
                    key={`up-${task.id}`}
                    type="button"
                    onClick={() => {
                      setPeekDate(targetPeek);
                      onGoToDate(targetPeek);
                      setDueSheetOpen(true);
                    }}
                    className={cn(
                      "flex w-full items-baseline gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--totd-gray-100)]",
                      overdue
                        ? "bg-[var(--totd-accent-wash-2)]"
                        : showSchedPrimary
                          ? "bg-[var(--totd-accent-soft)]"
                          : "bg-[var(--totd-gray-50)]",
                    )}
                  >
                    <span
                      className={cn(
                        "shrink-0 text-[11px] font-semibold tabular-nums",
                        overdue
                          ? "text-[var(--totd-blue-press)]"
                          : showSchedPrimary
                            ? "text-[var(--totd-accent-ink)]"
                            : "text-[var(--totd-accent)]",
                      )}
                    >
                      {showSchedPrimary
                        ? schedLabel
                        : dueLabel ?? "마감"}
                    </span>
                    <span className="min-w-0 truncate text-[13px] font-medium text-[var(--foreground)]">
                      {task.title}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        ) : null}
      </div>

      {!isPlanBlocksView ? (
      <div className="mt-auto space-y-3 shadow-[inset_0_1px_0_var(--totd-gray-200)] px-5 py-4">
        {isPlanningDay ? (
          <p className="text-center text-[12px] text-[var(--totd-muted)]">
            미리보기 모드 · 위 화살표로 날짜를 옮길 수 있어요
          </p>
        ) : day.clockOutAt ? (
          <p className="text-center text-[12px] text-[var(--totd-muted)]">
            퇴근 {formatKstDateTime(day.clockOutAt)}
            {day.clockInAt ? ` · 출근 ${formatKstClock(day.clockInAt)}` : null}
          </p>
        ) : (
          <Button
            type="button"
            disabled={busy}
            className="h-11 w-full rounded-xl bg-[var(--foreground)] text-[15px] font-semibold text-white hover:bg-[var(--totd-gray-700)]"
            onClick={() => {
              const pendingOut = routines.filter(
                (item) =>
                  item.phase === "clock_out" && !routineChecks[item.id],
              );
              if (pendingOut.length > 0) {
                const msg = formatIncompleteRoutineMessage(
                  pendingOut.map((r) => r.label),
                );
                void sendRoutinePushNotification(
                  "퇴근 루틴 확인",
                  msg,
                  `totd-routine-out-${day.date}`,
                );
                setRoutineAlert({ phase: "clock_out", items: pendingOut });
                return;
              }
              if (openForRolloverCount > 0) {
                setRolloverPromptOpen(true);
                return;
              }
              beginClockOutFlow();
            }}
          >
            퇴근하기
          </Button>
        )}
      </div>
      ) : null}
      </div>

      <RoutineReminderDialog
        open={routineAlert !== null}
        phase={routineAlert?.phase ?? "clock_in"}
        items={routineAlert?.items ?? []}
        checks={routineChecks}
        busy={busy}
        onToggleItem={(id, nextChecked) => {
          void run(() =>
            postDay({
              action: "set_routine_checks",
              date: day.date,
              checks: { [id]: nextChecked },
            }),
          );
        }}
        onCompleteAll={(ids) => {
          const phase = routineAlert?.phase;
          setRoutineAlert(null);
          if (phase === "clock_out") {
            void run(async () => {
              let latest = day;
              if (ids.length > 0) {
                const checks = Object.fromEntries(ids.map((id) => [id, true]));
                latest = await postDay({
                  action: "set_routine_checks",
                  date: day.date,
                  checks,
                });
              }
              if (openForRolloverCount > 0) {
                setRolloverPromptOpen(true);
                return latest;
              }
              beginClockOutFlow(undefined, latest);
              return latest;
            });
            return;
          }
          if (ids.length > 0) {
            const checks = Object.fromEntries(ids.map((id) => [id, true]));
            void run(() =>
              postDay({
                action: "set_routine_checks",
                date: day.date,
                checks,
              }),
            );
          }
        }}
        onProceedWithoutCompleting={
          routineAlert?.phase === "clock_out"
            ? () => {
                setRoutineAlert(null);
                if (openForRolloverCount > 0) {
                  setRolloverPromptOpen(true);
                  return;
                }
                beginClockOutFlow();
              }
            : undefined
        }
        onClose={() => setRoutineAlert(null)}
      />

      <ClockOutSheet
        open={rolloverPromptOpen}
        dayDate={day.date}
        openCount={openForRolloverCount}
        busy={busy}
        onClose={() => setRolloverPromptOpen(false)}
        onClockOut={(opts) => {
          setRolloverPromptOpen(false);
          beginClockOutFlow(opts);
        }}
      />

      {dueSheet}

      <ConflictAlertDialog
        message={conflictAlert}
        onClose={() => setConflictAlert(null)}
      />

      <ClockOutBubbleReview
        open={bubbleReviewOpen}
        items={clockOutBubbleItems}
        onComplete={() => {
          setBubbleReviewOpen(false);
          setWonpilModalOpen(true);
        }}
      />

      <WonpilCheerModal
        open={wonpilModalOpen}
        doneCount={clockOutDoneCountSnapshot}
        busy={busy}
        onConfirm={finishClockOutAfterWonpil}
      />

      <NextDayNoticeModal
        open={nextDayModalOpen && nextDayNotice !== null}
        notice={nextDayNotice}
        busy={busy}
        onClose={() => setNextDayModalOpen(false)}
        onGoToTomorrow={onGoToDate}
      />
    </div>
  );
}
