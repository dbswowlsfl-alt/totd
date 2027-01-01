"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileUp,
  List,
  Trash2,
  X,
} from "lucide-react";
/* CheckSquare · List used as collapsed peek icons */
import { AttendanceTab } from "@/components/calendar/attendance-tab";
import {
  CalendarSidePanel,
  type StampTool,
} from "@/components/calendar/calendar-side-panel";
import {
  KIND_TONE,
  MonthCalendarGrid,
  WEEKDAYS,
  dayCellTags,
} from "@/components/calendar/month-calendar-grid";
import { SchedulePdfImport } from "@/components/calendar/schedule-pdf-import";
import { CopyFormButton } from "@/components/copy-form-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createEvent,
  fetchCalendar,
  fetchDay,
  fetchDayLogs,
  fetchEvents,
  fetchLeaveBalance,
  fetchTasksInRange,
  fetchUpcomingDueTasks,
  removeEvent,
} from "@/lib/client-api";
import {
  HIRE_DATE_STORAGE_KEY,
  computeFirstYearAccrual,
  isValidDateKey,
  loadHireDate,
  saveHireDate,
} from "@/lib/annual-leave-accrual";
import { recommendCompOffDays } from "@/lib/comp-off-rules";
import {
  guardLeaveRules,
  personalConflictsWithWork,
} from "@/lib/conflicts";
import { FEATURE_CALENDAR_WEEK_VIEW } from "@/lib/features";
import {
  EXAM_KEYWORD_STORAGE_KEY,
  examKeywordMatches,
  filterEventsByExamKeyword,
  loadExamKeyword,
  saveExamKeyword,
} from "@/lib/exam-keyword-filter";
import {
  gtelp2027ExamDays,
  gtelp2027ExamTitle,
  gtelp2027ScoreDays,
  gtelp2027ScoreTitle,
  type GtelpBulkSummary,
} from "@/lib/gtelp-2027-schedule";
import { collectPublicHolidayDates } from "@/lib/korean-holidays";
import { substituteEarnedForWork } from "@/lib/leave-balance";
import { leaveFormKindFromWorkForm } from "@/lib/leave-forms";
import {
  loadApplicantName,
  saveApplicantName,
} from "@/lib/leave-comment-template";
import {
  listSubstituteSourceWorkOptions,
  suggestSubstituteLeaveDays,
  validateSubstituteSourceDay,
} from "@/lib/leave-suggest";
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
  weekdayKst,
  workChoicesForDay,
  workFormToEventKind,
  eventKindToWorkForm,
} from "@/lib/schedule";
import type { ScheduleApplyRow } from "@/lib/schedule-pdf-parser";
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
  type DayClockLog,
  type DayLog,
  type LeaveSlot,
  type Task,
  type WorkForm,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const SLOT_LABEL: Record<LeaveSlot, string> = { am: "오전", pm: "오후" };

const BUSY_DOT: Record<BusyLevel, string | null> = {
  empty: null,
  light: "bg-[var(--totd-accent-light)]",
  normal: "bg-[var(--totd-accent)]",
  busy: "bg-[var(--totd-blue-press)]",
};

function agendaRowClass(kind: CalendarEventKind): string {
  return KIND_TONE[kind];
}

/** 도장(스탬프)으로 찍거나 지울 수 있는 근무·휴무 종류 */
const STAMPABLE_KINDS = new Set<CalendarEventKind>([
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "half_day",
  "quarter_day",
]);

/** 날짜 카드의 근무 칩 1클릭 토글이 지우고 바꾸는 근무 종류 */
const WORK_SHIFT_TOGGLE_KINDS = new Set<CalendarEventKind>([
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
  "holiday",
]);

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
type LayoutMode = "calendar" | "attendance";
type LeaveStep = "root" | "sub" | "slot";
type WorkComposeMode = "work" | "leave";
type ComposeChip = "work" | "leave";
type BulkWorkKind = "day" | "night" | "exam" | "other";

function bulkFormForDate(dateKey: string, kind: BulkWorkKind): WorkForm {
  if (kind === "night") return "night_remote";
  if (kind === "exam") return "exam_day";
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

const LAYOUTS: { id: LayoutMode; label: string }[] = [
  { id: "calendar", label: "달력" },
  { id: "attendance", label: "근태·연차" },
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
  /** /desktop PC 와이드: 달력 날짜를 누르면 오른쪽 패널에서 날짜를 선택한다 */
  wide?: boolean;
};

export function CalendarPanel({ setError, wide = false }: Props) {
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
  const [loading, setLoading] = useState(true);
  const [showBottomList, setShowBottomList] = useState(false);
  /** 도장(스탬프) 빠른 입력 도구 */
  const [stampTool, setStampTool] = useState<StampTool | null>(null);
  /** 양식·PDF에 쓰는 내 이름 (localStorage에만 저장) */
  const [applicantName, setApplicantName] = useState(() => loadApplicantName());
  /** 1년 미만 월차 자동 계산용 입사일 (localStorage에만 저장) */
  const [hireDate, setHireDate] = useState(() => loadHireDate());
  /** 담당 시험 키워드 (localStorage에만 저장, 기본 빈 값) */
  const [examKeyword, setExamKeyword] = useState(() => loadExamKeyword());
  /** 이번 달 실제 출퇴근 기록 (day_logs) */
  const [clockLogs, setClockLogs] = useState<DayClockLog[]>([]);
  /** 오른쪽 패널에서 대휴 칩을 고른 동안에만 달력에 추천 점을 표시 */
  const [compOffPickActive, setCompOffPickActive] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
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
    usedSub: { full: number; half: number; quarter: number };
    usedAnnual: number;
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
    () => collectPublicHolidayDates(events),
    [events],
  );

  /** 선택일이 주말·공휴일 근무로 대체휴무 1건을 벌었고, 아직 연결된 대휴가 없을 때 */
  const canAddCompOffForSelected = useMemo(() => {
    if (!selected) return false;
    const work = events.find(
      (e) =>
        e.date === selected &&
        (e.kind === "work_day" ||
          e.kind === "work_night" ||
          e.kind === "work_exam"),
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

  /** 월·금 추천 대체휴무 (골든스팟) */
  const recommendations = useMemo(() => {
    if (!cursor) return [];
    return recommendCompOffDays({
      year: cursor.year,
      month: cursor.month + 1,
      events,
      remaining: balance?.remaining.sub ?? null,
      limit: 4,
    });
  }, [cursor, events, balance]);

  const recommendedSet = useMemo(
    () => new Set(recommendations.map((r) => r.date)),
    [recommendations],
  );

  function onApplicantNameChange(name: string) {
    setApplicantName(name);
    saveApplicantName(name);
  }

  function onHireDateChange(date: string) {
    setHireDate(date);
    saveHireDate(date);
  }

  function onExamKeywordChange(keyword: string) {
    setExamKeyword(keyword);
    saveExamKeyword(keyword);
  }

  /** 다른 창·탭에서 입사일·담당 시험을 바꾼 경우에도 달력·근태 화면이 함께 맞춰지게 */
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === HIRE_DATE_STORAGE_KEY) setHireDate(loadHireDate());
      if (event.key === EXAM_KEYWORD_STORAGE_KEY) {
        setExamKeyword(loadExamKeyword());
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  /** 입사일~이번 달 말까지 사용한 연차 누계 (월별 balance.usedAnnual은 그 달 범위만 센다) */
  const [usedAnnualTotal, setUsedAnnualTotal] = useState<{
    hireDate: string;
    value: number;
  } | null>(null);

  /** 입사일이 있으면 1년 미만 월차 규칙을 적용한 잔여 연차 */
  const usedAnnualForAccrual =
    usedAnnualTotal && usedAnnualTotal.hireDate === hireDate
      ? usedAnnualTotal.value
      : (balance?.usedAnnual ?? 0);
  const annualAccrual = useMemo(
    () =>
      computeFirstYearAccrual({
        hireDate,
        asOf: today ?? todayKeyKst(),
        usedAnnual: usedAnnualForAccrual,
      }),
    [hireDate, today, usedAnnualForAccrual],
  );
  const displayBalance = useMemo(() => {
    if (!balance || !annualAccrual) return balance;
    return {
      ...balance,
      usedAnnual: annualAccrual.used,
      remaining: {
        ...balance.remaining,
        annual: annualAccrual.remaining,
      },
    };
  }, [balance, annualAccrual]);

  const sourceSubKind = useMemo(() => {
    if (workForm === "sub_full") return "substitute_holiday" as const;
    if (workForm === "sub_half") return "substitute_half" as const;
    if (workForm === "sub_quarter") return "substitute_quarter" as const;
    return null;
  }, [workForm]);

  /** 휴무 탭: 대체가 실제 발생한 근무일만 (시험일 포함·이미 쓴 날 제외) */
  const sourceWorkOptions = useMemo(() => {
    if (!sourceSubKind || !isSubstituteEventKind(sourceSubKind)) return [];
    return listSubstituteSourceWorkOptions(
      events,
      holidayDates,
      sourceSubKind,
    );
  }, [events, holidayDates, sourceSubKind]);

  useEffect(() => {
    if (!sourceDay) return;
    if (!sourceWorkOptions.some((o) => o.workDate === sourceDay)) {
      setSourceDay("");
    }
  }, [sourceDay, sourceWorkOptions]);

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
    const srcRule = validateSubstituteSourceDay(
      leaveDate,
      "substitute_holiday",
      sourceDate,
      events,
      holidayDates,
    );
    if (srcRule) {
      setError(srcRule);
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
      const refreshed = await fetchEvents(from, to);
      setEvents(refreshed);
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
    if (bulkMode) {
      setBulkSelected((prev) =>
        prev.includes(date)
          ? prev.filter((d) => d !== date)
          : [...prev, date].sort(),
      );
      return;
    }
    if (stampTool) {
      void onStampDate(date);
      return;
    }
    // 기본 동작: 날짜를 고르면 오른쪽(또는 아래) 날짜 카드에서 바로 근무·휴무를 1방에 입력
    setSelected(date);
  }

  /** 날짜 카드의 근무 칩 1클릭 — 같은 근무면 지우고, 다른 근무면 바꿔 등록한다 */
  async function onToggleWorkShift(input: {
    date: string;
    kind: CalendarEventKind;
  }): Promise<boolean> {
    if (!from || !to || busy) return false;
    const { date, kind } = input;
    const dayWork = events.filter(
      (e) =>
        e.date === date &&
        WORK_SHIFT_TOGGLE_KINDS.has(e.kind) &&
        !e.id.includes(":"),
    );
    const same = dayWork.filter((e) => e.kind === kind);
    setBusy(true);
    setError(null);
    try {
      if (same.length > 0) {
        for (const event of same) await removeEvent(event.id);
      } else {
        for (const event of dayWork) await removeEvent(event.id);
        await createEvent({ date, kind, title: EVENT_KIND_LABEL[kind] });
      }
      setEvents(await fetchEvents(from, to));
      await reloadBalance(from, to);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : "근무 등록 실패");
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** 도장(스탬프): 같은 도장이 이미 있으면 지우고, 없으면 다른 도장을 바꿔 찍는다 */
  async function onStampDate(date: string) {
    if (!stampTool || busy || !from || !to) return;
    const dayEvents = events.filter(
      (e) => e.date === date && STAMPABLE_KINDS.has(e.kind),
    );
    if (stampTool === "erase") {
      if (dayEvents.length === 0) return;
      setBusy(true);
      setError(null);
      try {
        for (const event of dayEvents) await removeEvent(event.id);
        setEvents(await fetchEvents(from, to));
        await reloadBalance(from, to);
      } catch (error) {
        setError(error instanceof Error ? error.message : "지우기 실패");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (stampTool === "fridayNight" && weekdayKst(date) !== 5) {
      setError("금 야근(4H) 도장은 금요일에만 찍을 수 있어요.");
      return;
    }
    const kind: CalendarEventKind =
      stampTool === "day"
        ? "work_day"
        : stampTool === "night" || stampTool === "fridayNight"
          ? "work_night"
          : stampTool === "exam"
            ? "work_exam"
            : "holiday";
    const same = dayEvents.filter((e) => e.kind === kind);
    setBusy(true);
    setError(null);
    try {
      if (same.length > 0) {
        for (const event of same) await removeEvent(event.id);
      } else {
        for (const event of dayEvents) await removeEvent(event.id);
        await createEvent({
          date,
          kind,
          title: EVENT_KIND_LABEL[kind],
        });
      }
      setSelected(date);
      setEvents(await fetchEvents(from, to));
      await reloadBalance(from, to);
    } catch (error) {
      setError(error instanceof Error ? error.message : "도장 찍기 실패");
    } finally {
      setBusy(false);
    }
  }

  /** 오른쪽 패널에서 고른 휴무(대체휴무 연결 포함)를 달력에 등록 */
  async function onRegisterLeaveFromPanel(input: {
    date: string;
    kind: CalendarEventKind;
    leaveSlot: LeaveSlot | null;
    sourceDay: string | null;
    title: string;
  }): Promise<boolean> {
    if (!from || !to) return false;
    const rule = guardLeaveRules(input.date, input.kind, events);
    if (rule) {
      setError(rule);
      return false;
    }
    if (isSubstituteEventKind(input.kind)) {
      const srcRule = validateSubstituteSourceDay(
        input.date,
        input.kind,
        input.sourceDay,
        events,
        holidayDates,
      );
      if (srcRule) {
        setError(srcRule);
        return false;
      }
    }
    setBusy(true);
    setError(null);
    try {
      await createEvent({
        date: input.date,
        kind: input.kind,
        title: input.title,
        sourceDay: isSubstituteEventKind(input.kind) ? input.sourceDay : null,
        leaveSlot: input.leaveSlot,
      });
      setEvents(await fetchEvents(from, to));
      await reloadBalance(from, to);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : "일정 추가 실패");
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** PDF 미리보기 체크리스트에서 고른 행들을 /api/events로 반영 (DB 마이그레이션 없음) */
  async function applyPdfRows(rows: ScheduleApplyRow[], year: number, month: number) {
    const mm = String(month).padStart(2, "0");
    const mFrom = `${year}-${mm}-01`;
    const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const mTo = `${year}-${mm}-${String(lastDayOfMonth).padStart(2, "0")}`;
    const existing = await fetchEvents(mFrom, mTo);
    const have = new Set(existing.map((e) => `${e.date}|${e.kind}`));
    let created = 0;
    let skipped = 0;
    const failures: string[] = [];
    for (const row of rows) {
      const key = `${row.date}|${row.kind}`;
      if (have.has(key)) {
        skipped += 1;
        continue;
      }
      try {
        await createEvent({
          date: row.date,
          kind: row.kind,
          title: row.title,
          leaveSlot: row.leaveSlot,
        });
        have.add(key);
        created += 1;
      } catch (error) {
        failures.push(
          `${row.label}: ${error instanceof Error ? error.message : "실패"}`,
        );
      }
    }
    setError(null);
    if (failures.length > 0) {
      setError(
        `${created}건 반영 · ${skipped}건 건너뜀 · ${failures.length}건 실패 (${failures[0]})`,
      );
    }
    setLayout("calendar");
    setView("month");
    if (cursor && cursor.year === year && cursor.month === month - 1 && from && to) {
      setEvents(await fetchEvents(from, to));
      await reloadBalance(from, to);
    } else {
      setCursor({ year, month: month - 1 });
    }
  }

  /**
   * 2027 지텔프 정기시험 25회 일괄 등록 (idempotent).
   * - 시험일(일요일): work_exam (17:00–25:00)
   * - 다음 날 월요일: work_night_out (12:00–17:30), 월요일이 공휴일이면 건너뜀
   * - 점수발표일(금요일): other “지텔프 점수발표 (제N회)”
   * 이미 등록된 날짜는 /api/events를 호출하지 않고 건너뛴다.
   */
  async function registerGtelp2027(): Promise<GtelpBulkSummary> {
    const summary: GtelpBulkSummary = {
      examCreated: 0,
      examSkipped: 0,
      nightOutCreated: 0,
      nightOutSkipped: 0,
      nightOutHolidaySkipped: 0,
      nightOutHolidayDates: [],
      scoreCreated: 0,
      scoreSkipped: 0,
      failures: [],
    };
    setBusy(true);
    setError(null);
    try {
      const existing = await fetchEvents("2027-01-01", "2027-12-31");
      // 저장된 이벤트만 (시험 프로그램·자동 야출 합성 이벤트 id에는 ":"가 들어간다)
      const stored = existing.filter((event) => !event.id.includes(":"));
      const keys = new Set(stored.map((e) => `${e.date}|${e.kind}`));
      const examDays = gtelp2027ExamDays();
      const createdNightOuts = new Set<string>();

      for (const day of examDays) {
        const key = `${day.examDate}|work_exam`;
        if (keys.has(key)) {
          summary.examSkipped += 1;
          continue;
        }
        try {
          const { followUps } = await createEvent({
            date: day.examDate,
            kind: "work_exam",
            title: gtelp2027ExamTitle(day.round),
          });
          keys.add(key);
          summary.examCreated += 1;
          for (const follow of followUps) {
            if (
              follow.kind === "work_night_out" &&
              follow.date === day.nightOutDate
            ) {
              createdNightOuts.add(follow.date);
            }
          }
        } catch (error) {
          summary.failures.push(
            `${day.examDate.slice(5)} 시험일: ${
              error instanceof Error ? error.message : "실패"
            }`,
          );
        }
      }

      for (const day of examDays) {
        if (day.nightOutSkipped) {
          summary.nightOutHolidaySkipped += 1;
          summary.nightOutHolidayDates.push(day.nightOutDate);
          continue;
        }
        const key = `${day.nightOutDate}|work_night_out`;
        if (keys.has(key)) {
          summary.nightOutSkipped += 1;
          continue;
        }
        if (createdNightOuts.has(day.nightOutDate)) {
          keys.add(key);
          summary.nightOutCreated += 1;
          continue;
        }
        const fullLeaveOnMonday = stored.some(
          (event) =>
            event.date === day.nightOutDate &&
            (event.kind === "holiday" ||
              event.kind === "annual_leave" ||
              event.kind === "substitute_holiday"),
        );
        if (fullLeaveOnMonday) {
          summary.nightOutSkipped += 1;
          continue;
        }
        try {
          await createEvent({
            date: day.nightOutDate,
            kind: "work_night_out",
            title: EVENT_KIND_LABEL.work_night_out,
          });
          keys.add(key);
          summary.nightOutCreated += 1;
        } catch (error) {
          summary.failures.push(
            `${day.nightOutDate.slice(5)} 야출: ${
              error instanceof Error ? error.message : "실패"
            }`,
          );
        }
      }

      const storedScoreDates = new Set(
        stored
          .filter(
            (event) =>
              event.kind === "other" &&
              event.title.includes("점수발표") &&
              examKeywordMatches(event.title, "지텔프"),
          )
          .map((event) => event.date),
      );
      for (const score of gtelp2027ScoreDays()) {
        if (storedScoreDates.has(score.scoreDate)) {
          summary.scoreSkipped += 1;
          continue;
        }
        try {
          await createEvent({
            date: score.scoreDate,
            kind: "other",
            title: gtelp2027ScoreTitle(score.round),
          });
          storedScoreDates.add(score.scoreDate);
          summary.scoreCreated += 1;
        } catch (error) {
          summary.failures.push(
            `${score.scoreDate.slice(5)} 점수발표: ${
              error instanceof Error ? error.message : "실패"
            }`,
          );
        }
      }

      if (from && to) {
        setEvents(await fetchEvents(from, to));
        await reloadBalance(from, to);
      }
      if (summary.failures.length > 0) {
        setError(`일부 등록 실패: ${summary.failures[0]}`);
      }
      return summary;
    } finally {
      setBusy(false);
    }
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
        const refreshed = await fetchEvents(from, to);
        setEvents(refreshed);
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
  const monthKey = cursor
    ? `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`
    : null;

  // 이번 달 실제 출퇴근 기록(day_logs)을 불러와 근태 탭에 넘긴다
  useEffect(() => {
    if (!monthKey) return;
    let cancelled = false;
    fetchDayLogs(monthKey)
      .then((logs) => {
        if (!cancelled) setClockLogs(logs);
      })
      .catch(() => {
        if (!cancelled) setClockLogs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [monthKey, events]);

  // 입사일이 있으면 입사일부터 지금 보고 있는 기간 끝(또는 오늘)까지의 연차 사용 누계를 따로 센다
  useEffect(() => {
    if (!isValidDateKey(hireDate) || !today) return;
    const end = to && to > today ? to : today;
    if (end < hireDate) return;
    let cancelled = false;
    fetchLeaveBalance(hireDate, end)
      .then((data) => {
        if (!cancelled) {
          setUsedAnnualTotal({ hireDate, value: data.report.usedAnnual });
        }
      })
      .catch(() => {
        /* 누계를 못 가져오면 이번 달 사용값으로 폴백 */
      });
    return () => {
      cancelled = true;
    };
  }, [hireDate, today, to, events]);

  async function reloadBalance(rangeFrom: string, rangeTo: string) {
    const data = await fetchLeaveBalance(rangeFrom, rangeTo);
    setBalance({
      remaining: data.report.remaining,
      earned: data.report.earned,
      usedSub: data.report.usedSub,
      usedAnnual: data.report.usedAnnual,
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
        setBalance({
          remaining: leave.report.remaining,
          earned: leave.report.earned,
          usedSub: leave.report.usedSub,
          usedAnnual: leave.report.usedAnnual,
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

  const workEvents = useMemo(
    () => events.filter((e) => eventCategory(e.kind) === "work"),
    [events],
  );

  /** 화면 표시용: 담당 시험 키워드가 있으면 다른 시험 공지는 숨긴다 */
  const displayEvents = useMemo(
    () => filterEventsByExamKeyword(events, examKeyword),
    [events, examKeyword],
  );

  /** 표시용 근무·휴무 이벤트 (개인 일정 제외) */
  const visibleEvents = useMemo(
    () => displayEvents.filter((e) => eventCategory(e.kind) === "work"),
    [displayEvents],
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
    for (const event of displayEvents) {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    }
    return map;
  }, [displayEvents]);

  const selectedEvents = selected ? (eventsByDate.get(selected) ?? []) : [];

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
      if (needsSource) {
        const srcRule = validateSubstituteSourceDay(
          selected,
          kindToSave,
          sourceDay,
          events,
          holidayDates,
        );
        if (srcRule) {
          setError(srcRule);
          return;
        }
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
      const refreshed = await fetchEvents(from, to);
      setEvents(refreshed);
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

  function goToDayFromAttendance(date: string) {
    setLayout("calendar");
    const [y, m] = date.split("-").map(Number);
    if (y && m) setCursor({ year: y, month: m - 1 });
    setWeekAnchor(date);
    setView("month");
    setSelected(date);
  }

  if (!cursor || !today || !selected) {
    return (
      <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--totd-muted)]">
        불러올게요…
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-4 pt-4 pb-2 sm:px-5">
        {view === "week" ? (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-[12px] font-medium text-[var(--totd-muted)] hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
                onClick={zoomOut}
              >
                <ChevronLeft className="size-4" />
                뒤로
              </Button>
              <p className="truncate text-[16px] font-semibold tracking-[-0.02em] tabular-nums text-[var(--foreground)]">
                {formatKoreanDate(selected)}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ml-auto text-[var(--totd-muted)] hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
              onClick={zoomOut}
              aria-label="목록으로"
            >
              <X />
            </Button>
          </>
        ) : (
          <>
            {/* 왼쪽: < 2027.01 > — 월 양옆에 이동 버튼을 바로 붙인다 */}
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                aria-label={isWeekScope ? "이전 주" : "이전 달"}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
              >
                <ChevronLeft className="size-4" />
              </button>
              <p
                className={cn(
                  "truncate px-1 font-semibold leading-none tracking-[-0.02em] tabular-nums text-[var(--foreground)]",
                  isWeekScope && activeWeekKeys.length === 7
                    ? "text-[17px] sm:text-[20px]"
                    : "text-[21px]",
                )}
              >
                {isWeekScope && activeWeekKeys.length === 7
                  ? `${shortMd(activeWeekKeys[0]!)} ~ ${shortMd(activeWeekKeys[6]!)}`
                  : `${cursor.year}.${String(cursor.month + 1).padStart(2, "0")}`}
              </p>
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                aria-label={isWeekScope ? "다음 주" : "다음 달"}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
              >
                <ChevronRight className="size-4" />
              </button>
              <button
                type="button"
                onClick={jumpToToday}
                className="ml-1 inline-flex h-8 shrink-0 items-center rounded-lg px-2 text-[11px] font-medium text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-hover)]"
              >
                오늘
              </button>
            </div>

            {/* 오른쪽 끝: 월/주 · 달력 | 근태·연차 컴팩트 토글 */}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {FEATURE_CALENDAR_WEEK_VIEW ? (
                <div className="inline-flex items-center gap-1">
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
                        "inline-flex h-8 items-center rounded-lg px-2 text-[12px] font-medium transition-colors",
                        calScope === opt.id
                          ? "bg-[var(--totd-soft)] font-semibold text-[var(--totd-accent-ink)]"
                          : "text-[var(--totd-muted)] hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {FEATURE_CALENDAR_WEEK_VIEW ? (
                <span
                  aria-hidden
                  className="h-4 w-px shrink-0 bg-[var(--totd-gray-200)]"
                />
              ) : null}
              <div className="inline-flex items-center gap-1">
                {LAYOUTS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setLayout(tab.id);
                      if (tab.id !== "calendar" && bulkMode) exitBulkMode();
                    }}
                    aria-pressed={layout === tab.id}
                    className={cn(
                      "inline-flex h-8 items-center rounded-lg px-3 text-[12px] font-medium transition-colors",
                      layout === tab.id
                        ? "bg-[var(--totd-soft)] font-semibold text-[var(--totd-accent-ink)]"
                        : "text-[var(--totd-muted)] hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {compOffPickSource ? (
        <div className="mx-4 mb-2 rounded-xl bg-[var(--totd-accent-wash-2)] px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-[var(--totd-accent-ink)]">
                대체휴무 날짜 고르기
              </p>
              <p className="mt-1 text-[11px] font-medium leading-snug text-[var(--totd-muted)]">
                {shortWeekdayLabel(compOffPickSource)} 근무 대체 · 평일 날짜 선택
                {suggestedCompOff[0]
                  ? ` · 추천 ${shortWeekdayLabel(suggestedCompOff[0].date)}`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={cancelCompOffPick}
              className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[var(--totd-surface)] px-3 text-[11px] font-medium text-[var(--totd-muted)] hover:text-[var(--foreground)]"
            >
              취소
            </button>
          </div>
          {suggestedCompOff.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {suggestedCompOff.map((s) => (
                <button
                  key={s.date}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void registerCompOff(s.date, compOffPickSource)
                  }
                  className="inline-flex h-8 items-center rounded-lg bg-[var(--totd-surface)] px-3 text-[11px] font-semibold text-[var(--totd-accent-ink)] disabled:text-[var(--totd-muted)]"
                >
                  추천 {shortWeekdayLabel(s.date)}
                </button>
              ))}
            </div>
          ) : null}
          <div className="mt-2">
            <p className="text-[11px] font-semibold text-[var(--totd-muted)]">
              그주 마감 {weekDueRef.length}건
            </p>
            {weekDueRef.length === 0 ? (
              <p className="mt-1 text-[11px] text-[var(--totd-muted)]">
                없음
              </p>
            ) : (
              <ul className="mt-1 max-h-24 space-y-1 overflow-y-auto">
                {weekDueRef.slice(0, 6).map((task) => (
                  <li
                    key={task.id}
                    className="truncate text-[11px] font-medium text-[var(--totd-muted)]"
                  >
                    <span className="mr-1 font-semibold tabular-nums text-[var(--totd-accent-ink)]">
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
        layout === "attendance" ? (
          <AttendanceTab
            year={cursor.year}
            month={cursor.month + 1}
            monthPrefix={`${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`}
            today={today}
            events={visibleEvents}
            balance={displayBalance}
            applicantName={applicantName}
            onApplicantNameChange={onApplicantNameChange}
            hireDate={hireDate}
            onHireDateChange={onHireDateChange}
            examKeyword={examKeyword}
            onExamKeywordChange={onExamKeywordChange}
            clockLogs={clockLogs}
            busy={busy}
            onOpenPdfImport={() => setPdfOpen(true)}
            onDeleteEvent={(id) => void onDeleteEvent(id)}
            onGoDay={(date) => goToDayFromAttendance(date)}
            onBulkRegisterGtelp2027={registerGtelp2027}
          />
        ) : (
          <div
            key="month-calendar"
            className="totd-zoom flex min-h-0 flex-1 flex-col overflow-y-auto lg:grid lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] lg:overflow-hidden"
          >
            <div className="flex shrink-0 flex-col pb-2 lg:min-h-0 lg:shrink lg:overflow-y-auto lg:pr-1">
              <div className="shrink-0 px-4 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleBulkMode}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-2 rounded-xl px-3 text-[12px] font-semibold transition-colors",
                      bulkMode
                        ? "bg-[var(--totd-accent)] text-[var(--totd-on-accent)]"
                        : "bg-[var(--totd-hover)] text-[var(--foreground)]",
                    )}
                  >
                    <CheckSquare className="size-3.5" />
                    일괄등록
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfOpen(true)}
                    className="inline-flex min-h-8 items-center gap-2 rounded-xl bg-[var(--totd-hover)] px-3 text-[12px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--totd-accent-wash-2)]"
                  >
                    <FileUp className="size-3.5" />
                    근무표 PDF
                  </button>
                </div>
              </div>

              <div className="shrink-0 px-4 pb-2">
              {bulkMode ? (
                <div className="mb-2 rounded-2xl bg-[var(--totd-accent-wash-2)] px-3 py-3">
                  <p className="text-[12px] font-semibold text-[var(--foreground)]">
                    {bulkSelected.length}일 선택
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(
                      [
                        { id: "day" as const, label: "일근" },
                        { id: "night" as const, label: "야근" },
                        { id: "exam" as const, label: "시험일" },
                        { id: "other" as const, label: "기타" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBulkKind(opt.id)}
                        className={cn(
                          "rounded-full px-3 py-2 text-[12px] font-semibold transition-colors",
                          bulkKind === opt.id
                            ? "bg-[var(--totd-accent)] text-white"
                            : "bg-white text-[var(--totd-gray-700)]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <Button
                      type="button"
                      disabled={busy}
                      className="h-9 flex-1 rounded-xl bg-[var(--totd-gray-100)] text-[12px] font-semibold text-[var(--totd-gray-700)] hover:bg-[var(--totd-gray-200)]"
                      onClick={exitBulkMode}
                    >
                      취소
                    </Button>
                    <Button
                      type="button"
                      disabled={busy || bulkSelected.length === 0}
                      className="h-9 flex-1 rounded-xl bg-[var(--totd-accent)] text-[12px] font-semibold text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
                      onClick={() => void onBulkRegister()}
                    >
                      {busy ? "등록 중…" : `${bulkSelected.length}일 등록`}
                    </Button>
                  </div>
                </div>
              ) : null}
                {isWeekScope && activeWeekKeys.length === 7 ? (
                <div className="grid grid-cols-7 shadow-[inset_0_-1px_0_var(--totd-gray-200)] pb-2">
                  {activeWeekKeys.map((date, idx) => {
                    const meta = byDate.get(date);
                    const level = busyLevel(meta?.taskCount ?? 0);
                    const dayEvents = allEventsByDate.get(date) ?? [];
                    const tags = dayCellTags(dayEvents);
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
                          "relative flex min-h-[64px] flex-col items-center justify-start gap-1 rounded-xl px-1 py-2 transition-colors hover:bg-[var(--totd-gray-50)] active:scale-95",
                          isBulkPick && "bg-[var(--totd-accent-wash-2)]",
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
                            "grid size-[28px] place-items-center rounded-full text-[13px] leading-none tabular-nums transition-colors",
                            isBulkPick
                              ? "bg-[var(--totd-accent)] font-semibold text-white"
                              : isToday
                                ? "bg-[var(--totd-accent)] font-semibold text-white"
                                : hasAny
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
                        {tags.length > 0 ? (
                          <span className="flex w-full flex-col items-center gap-1 px-1">
                            {tags.map((tag) => (
                              <span
                                key={tag.key}
                                className={cn(
                                  "w-full truncate rounded-[4px] px-1 py-px text-center text-[11px] font-semibold leading-tight tracking-tight",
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
                            className="mt-auto flex h-[5px] items-center justify-center gap-1"
                            aria-hidden
                          >
                            {(meta?.dueOpenCount ?? 0) > 0 ? (
                              <span
                                className="size-[4px] rounded-full bg-[var(--totd-accent)]"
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
                  <MonthCalendarGrid
                    monthIndex={cursor.month}
                    cells={cells}
                    today={today}
                    selected={selected}
                    byDate={byDate}
                    allEventsByDate={allEventsByDate}
                    recommendedSet={recommendedSet}
                    showRecommended={compOffPickActive}
                    suggestedSet={suggestedCompOffSet}
                    pickMode={Boolean(compOffPickSource)}
                    bulkMode={bulkMode}
                    bulkSelected={bulkSelected}
                    stampTool={stampTool}
                    busy={busy}
                    onDayPress={onDayPress}
                  />
                )}
              </div>

          <div className="mx-4 mt-1 mb-3 space-y-1">
            {isWeekScope && activeWeekKeys.length === 7 ? (
              <div className="mt-1 flex flex-col gap-px overflow-hidden rounded-2xl bg-[var(--totd-gray-100)]">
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
                        "flex w-full items-stretch bg-[var(--card)] text-left transition-colors hover:bg-[var(--totd-gray-50)]",
                        isToday && "bg-[var(--totd-accent-wash)]",
                      )}
                    >
                      <div
                        className={cn(
                          "flex w-[56px] shrink-0 items-center justify-center gap-1 shadow-[inset_-1px_0_0_var(--totd-gray-100)] px-2 py-2",
                          isToday && "shadow-[inset_-1px_0_0_var(--totd-accent-light)]",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-[22px] place-items-center rounded-full text-[12px] leading-none font-semibold tabular-nums",
                            isToday
                              ? "bg-[var(--totd-accent)] text-white"
                              : isSun
                                ? "text-[var(--totd-danger-ink)]"
                                : isSat
                                  ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                  : "text-[var(--foreground)]",
                          )}
                        >
                          {Number(date.slice(8))}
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
                          {WEEKDAYS[idx]}
                        </span>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3 py-2">
                        {dayEvents.length === 0 &&
                        (meta?.dueOpenCount ?? 0) === 0 ? (
                          <span className="text-[11px] text-[var(--totd-muted)]">
                            없음
                          </span>
                        ) : (
                          <>
                            {dayEvents.map((ev) => (
                              <div
                                key={`wk-ev-${ev.id}`}
                                className={cn(
                                  "flex items-center gap-2 rounded-lg px-2 py-1 text-[11.5px] font-semibold",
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
                              <span className="inline-flex w-fit items-center gap-1 rounded-md bg-[var(--totd-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--totd-blue-press)]">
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
                <label className="flex cursor-pointer items-center gap-2 px-1 py-1">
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
                    className="size-3.5 accent-[var(--totd-accent)]"
                  />
                  <span className="text-[12px] font-semibold text-[var(--totd-gray-700)]">
                    하단 목록 표시
                  </span>
                </label>
                {showBottomList ? (
                  monthAgenda.length === 0 ? (
                    <p className="px-1 py-2 text-center text-[12px] text-[var(--totd-muted)]">
                      없음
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
                            "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-transform active:scale-[0.99]",
                            agendaRowClass(event.kind),
                          )}
                        >
                          <span className="shrink-0 text-[11px] font-semibold tabular-nums">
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

            <aside className="mt-2 shrink-0 bg-[var(--background)] shadow-[inset_0_1px_0_var(--totd-gray-200)] lg:mt-0 lg:min-h-0 lg:overflow-y-auto lg:bg-transparent lg:shadow-[inset_1px_0_0_var(--totd-gray-200)]">
              <CalendarSidePanel
                selected={selected}
                selectedEvents={selectedEvents}
                events={workEvents}
                balance={displayBalance}
                applicantName={applicantName}
                stampTool={stampTool}
                onStampToolChange={setStampTool}
                busy={busy}
                recommendations={recommendations}
                onSelectDate={(date) => {
                  setView("month");
                  setSelected(date);
                }}
                onDeleteEvent={(id) => void onDeleteEvent(id)}
                onWeekView={(date) => openWeek(date)}
                onRegisterLeave={onRegisterLeaveFromPanel}
                onToggleWorkShift={onToggleWorkShift}
                onCompOffPickChange={setCompOffPickActive}
              />
            </aside>
          </div>
        )
      ) : (
        <div
          key="week"
          className={cn(
            "totd-zoom flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain",
            wide && "mx-auto w-full max-w-[760px]",
          )}
        >
          <div className="sticky top-0 z-[1] shrink-0 bg-white px-3 pb-2">
            <div className="grid grid-cols-7 shadow-[inset_0_-1px_0_var(--totd-gray-200)] pb-2">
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
                      "flex flex-col items-center rounded-xl py-1 transition-colors hover:bg-[var(--totd-gray-50)] active:scale-95",
                      outsideMonth && !isSelected && "opacity-45",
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
                      {WEEKDAYS[i]}
                    </span>
                    <span
                      className={cn(
                        "mt-1 grid size-[28px] place-items-center rounded-full text-[13px] leading-none tabular-nums transition-colors",
                        isSelected
                          ? "bg-[var(--totd-accent)] font-semibold text-white"
                          : isToday
                            ? "bg-[var(--totd-soft)] font-semibold text-[var(--totd-blue-press)]"
                            : isSun
                              ? "font-semibold text-[var(--totd-danger-ink)]"
                              : isSat
                                ? "font-semibold text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                : "font-semibold text-[var(--foreground)]",
                      )}
                    >
                      {Number(date.slice(8))}
                    </span>
                    <span className="mt-1 flex h-[4px] items-center justify-center gap-1">
                      {hasWork ? (
                        <span className="size-[3.5px] rounded-full bg-[var(--totd-accent)]" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="shadow-[inset_0_1px_0_var(--totd-gray-200)] px-5 py-3 pb-8">
            {loading && !detail ? (
              <p className="text-[13px] text-[var(--totd-muted)]">불러오는게요…</p>
            ) : (
              <div
                className={cn(
                  "rounded-2xl px-4 py-3",
                  "bg-[var(--totd-accent-wash-2)]",
                )}
              >
                <p className="text-[11px] text-[var(--totd-muted)]">
                  {detail?.clockInAt
                    ? `${WORK_FORM_LABEL[detail.workForm] ?? "근무"} · 출근 ${formatKstClock(detail.clockInAt)}`
                    : formatKoreanDate(selected)}
                </p>

                {(() => {
                  const dueBySelected = duePeekTasks;
                  return (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setDueOpen((v) => !v)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-3 py-2 text-[11px] font-semibold tabular-nums transition-colors",
                          dueOpen
                            ? "bg-[var(--totd-accent)] text-white"
                            : "bg-white text-[var(--totd-muted)]",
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
                          "inline-flex items-center gap-1 rounded-full px-3 py-2 text-[11px] font-semibold tabular-nums transition-colors",
                          dayEventsOpen
                            ? "bg-[var(--totd-accent)] text-white"
                            : "bg-white text-[var(--totd-muted)]",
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
                            <p className="text-[12px] text-[var(--totd-muted)]">없음</p>
                          ) : (
                            <ul className="space-y-1">
                              {dueBySelected.map((task) => (
                                <li
                                  key={task.id}
                                  className="flex items-baseline gap-2 text-[12px]"
                                >
                                  <span
                                    className={cn(
                                      "shrink-0 font-semibold tabular-nums",
                                      task.dueDate && task.dueDate < selected
                                        ? "text-[var(--totd-danger-ink)]"
                                        : "text-[var(--totd-accent)]",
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
                                  <span className="min-w-0 truncate font-medium text-[var(--foreground)]">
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
                            <p className="text-[12px] text-[var(--totd-muted)]">없음</p>
                          ) : (
                            <ul className="space-y-1">
                              {selectedEvents.map((event) => (
                                <li
                                  key={`sum-${event.id}`}
                                  className="truncate text-[12px] font-medium text-[var(--foreground)]"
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
                      ) : null}
                    </div>
                  );
                })()}

                <div className="mt-2 flex flex-wrap gap-2">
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
                        "rounded-full px-3 py-2 text-[12px] font-semibold transition-colors",
                        composeChip === tab.id
                          ? "bg-[var(--totd-accent)] text-white"
                          : "bg-white text-[var(--totd-gray-700)]",
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {composeChip === "work" ? (
                  <>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {workPlan.choices.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={workPlan.locked}
                          onClick={() => setWorkForm(opt.id)}
                          className={cn(
                            "rounded-full px-3 py-2 text-[12px] font-semibold transition-colors disabled:opacity-40",
                            workForm === opt.id
                              ? "bg-[var(--totd-accent)] text-white"
                              : "bg-white text-[var(--totd-gray-700)]",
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
                          className="inline-flex min-h-8 items-center rounded-lg bg-[var(--totd-accent-wash-2)] px-3 text-[12px] font-semibold text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-soft)] disabled:bg-[var(--totd-hover)] disabled:text-[var(--totd-muted)]"
                        >
                          대휴 추가
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-2 text-[11px] text-[var(--totd-muted)]">
                      {formatScheduleHint(
                        workPlan.locked ? "night_out" : workForm,
                        selected,
                      )}
                    </p>
                    {canAddCompOffForSelected && suggestedCompOff[0] ? (
                      <p className="mt-1 text-[11px] leading-snug text-[var(--totd-muted)]">
                        추천 휴무일{" "}
                        <button
                          type="button"
                          className="font-semibold text-[var(--totd-accent-ink)] underline-offset-2 hover:underline"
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
                        className="flex w-full items-center justify-between rounded-xl bg-white/70 px-3 py-2 text-left"
                      >
                        <span className="text-[11px] font-semibold text-[var(--totd-gray-700)]">
                          변경신청
                        </span>
                        <ChevronDown
                          className={cn(
                            "size-3.5 text-[var(--totd-muted)] transition-transform",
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
                            applicantName={applicantName}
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
                        className="h-9 rounded-xl bg-[var(--totd-accent)] px-3 text-[12px] text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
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
                        <div className="flex flex-wrap gap-2">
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
                                "rounded-full px-3 py-2 text-[12px] font-semibold transition-colors",
                                (opt.id === "annual" && workForm === "annual") ||
                                  (opt.id === "half" && workForm === "half") ||
                                  (opt.id === "quarter" &&
                                    workForm === "quarter")
                                  ? "bg-[var(--totd-accent)] text-white"
                                  : "bg-white text-[var(--totd-gray-700)]",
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
                        <div className="flex flex-wrap items-center gap-2">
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
                                "rounded-full px-3 py-2 text-[12px] font-semibold transition-colors",
                                workForm === opt.id
                                  ? "bg-[var(--totd-accent)] text-white"
                                  : "bg-white text-[var(--totd-gray-700)]",
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            tabIndex={leaveStep === "sub" ? 0 : -1}
                            onClick={resetLeavePicker}
                            className="rounded-full bg-white px-3 py-2 text-[12px] font-semibold text-[var(--totd-muted)] transition-colors hover:text-[var(--totd-accent)]"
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
                        <div className="flex flex-wrap items-center gap-2">
                          {(["am", "pm"] as const).map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              tabIndex={leaveStep === "slot" ? 0 : -1}
                              onClick={() => setLeaveSlot(slot)}
                              className={cn(
                                "rounded-full px-3 py-2 text-[12px] font-semibold transition-colors",
                                leaveSlot === slot
                                  ? "bg-[var(--totd-accent)] text-white"
                                  : "bg-white text-[var(--totd-gray-700)]",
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
                            className="rounded-full bg-white px-3 py-2 text-[12px] font-semibold text-[var(--totd-muted)] transition-colors hover:text-[var(--totd-accent)]"
                          >
                            ← 뒤로
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 원근무일·힌트·신청서는 높이 애니메이션 밖 — overflow에 잘리지 않게 */}
                    {needsSource ? (
                      <div className="mt-2 rounded-xl bg-white px-3 py-3">
                        <p className="mb-2 text-[11px] font-semibold text-[var(--totd-muted)]">
                          어느 날 근무의 대체인가요?
                        </p>
                        {sourceWorkOptions.length > 0 ? (
                          <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
                            {sourceWorkOptions.map((opt) => (
                              <button
                                key={opt.workDate}
                                type="button"
                                onClick={() => setSourceDay(opt.workDate)}
                                className={cn(
                                  "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                                  sourceDay === opt.workDate
                                    ? "bg-[var(--totd-accent)] text-white"
                                    : "bg-[var(--totd-gray-100)] text-[var(--totd-gray-700)]",
                                )}
                              >
                                <span className="tabular-nums">{opt.workLabel}</span>
                                <span className="ml-1 text-[11px] font-medium opacity-80">
                                  ({opt.earnedLabel})
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] leading-snug text-[var(--totd-muted)]">
                            없음
                          </p>
                        )}
                        <div className="mt-2 shadow-[inset_0_1px_0_var(--totd-gray-200)] pt-2">
                          <p className="text-[11px] font-semibold text-[var(--totd-muted)]">
                            그주 마감 {weekDueRef.length}건 · 참고
                          </p>
                          {weekDueRef.length === 0 ? (
                            <p className="mt-1 text-[11px] text-[var(--totd-muted)]">
                              없음
                            </p>
                          ) : (
                            <ul className="mt-1 max-h-20 space-y-1 overflow-y-auto">
                              {weekDueRef.slice(0, 5).map((task) => (
                                <li
                                  key={task.id}
                                  className="truncate text-[11px] text-[var(--totd-gray-700)]"
                                >
                                  <span className="mr-1 font-semibold tabular-nums text-[var(--totd-accent)]">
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
                      <p className="mt-2 text-[11px] text-[var(--totd-muted)]">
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
                          className="flex w-full items-center justify-between rounded-xl bg-white/70 px-3 py-2 text-left"
                        >
                          <span className="text-[11px] font-semibold text-[var(--totd-gray-700)]">
                            휴무신청
                          </span>
                          <ChevronDown
                            className={cn(
                              "size-3.5 text-[var(--totd-muted)] transition-transform",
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
                              applicantName={applicantName}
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
                        className="h-9 rounded-xl bg-[var(--totd-accent)] px-3 text-[12px] text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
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
                  <ul className="mt-3 space-y-2">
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
                                "mr-2 inline-block size-1.5 rounded-full align-middle",
                                cat === "work"
                                  ? "bg-[var(--totd-accent)]"
                                  : "bg-[var(--totd-muted)]",
                              )}
                            />
                            <span className="font-medium text-[var(--foreground)]">
                              {event.startTime
                                ? `${formatHm(event.startTime)} `
                                : ""}
                              {eventLabel(event)}
                            </span>
                            {event.sourceDay ? (
                              <span className="mt-1 block pl-3 text-[11px] text-[var(--totd-muted)]">
                                {event.sourceDay} 근무 대체
                              </span>
                            ) : null}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            className="shrink-0 text-[var(--totd-muted)] hover:text-[var(--totd-danger-ink)]"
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
                  <p className="mt-3 text-[12px] text-[var(--totd-muted)]">
                    없음
                  </p>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  className="mt-3 h-9 w-full rounded-xl text-[12px] font-semibold text-[var(--totd-gray-700)] hover:bg-white"
                  onClick={zoomOut}
                >
                  완료 · 돌아가기
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {pdfOpen ? (
        <SchedulePdfImport
          applicantName={applicantName}
          onApplicantNameChange={onApplicantNameChange}
          onClose={() => setPdfOpen(false)}
          onApply={applyPdfRows}
          examKeyword={examKeyword}
        />
      ) : null}
    </div>
  );
}
