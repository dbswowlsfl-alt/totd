"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Copy, FileUp, X } from "lucide-react";
import {
  computeFirstYearAccrual,
  formatNextAccrualLabel,
} from "@/lib/annual-leave-accrual";
import {
  GTELP_2027_EXAM_SHIFT,
  GTELP_2027_NIGHT_OUT_SHIFT,
  GTELP_2027_ROUNDS,
  gtelp2027ExamDays,
  gtelp2027ScoreDays,
  type GtelpBulkSummary,
} from "@/lib/gtelp-2027-schedule";
import { getKoreanHoliday } from "@/lib/korean-holidays";
import {
  buildLeaveComment,
  copyTextToClipboard,
  leaveCommentKindFromEventKind,
} from "@/lib/leave-comment-template";
import { formatLeaveDays } from "@/lib/leave-balance";
import { formatFormDate } from "@/lib/leave-forms";
import { WORK_FORM_LABEL, shiftBaselineLabel } from "@/lib/schedule";
import { formatKstClock, formatKoreanDate } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  type CalendarEvent,
  type CalendarEventKind,
  type DayClockLog,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export type AttendanceBalance = {
  remaining: {
    annual: number;
    sub: { full: number; half: number; quarter: number };
  };
  earned: { full: number; half: number; quarter: number };
  usedSub?: { full: number; half: number; quarter: number };
  usedAnnual?: number;
  warnings: string[];
} | null;

type Props = {
  year: number;
  /** 1–12 */
  month: number;
  monthPrefix: string;
  /** 오늘 YYYY-MM-DD (KST) — 1년 미만 월차 자동 계산 기준일 */
  today: string;
  events: CalendarEvent[];
  balance: AttendanceBalance;
  applicantName: string;
  onApplicantNameChange: (name: string) => void;
  /** 입사일 YYYY-MM-DD (localStorage에만 저장) */
  hireDate: string;
  onHireDateChange: (date: string) => void;
  /** 담당 시험 키워드 (localStorage에만 저장) */
  examKeyword: string;
  onExamKeywordChange: (keyword: string) => void;
  /** 이번 달 실제 출퇴근 기록 (day_logs) */
  clockLogs: DayClockLog[];
  busy: boolean;
  onOpenPdfImport: () => void;
  onDeleteEvent: (id: string) => void;
  onGoDay: (date: string) => void;
  /** 2027 지텔프 정기시험 25회 일괄 등록 (idempotent) */
  onBulkRegisterGtelp2027: () => Promise<GtelpBulkSummary>;
};

const RECORDS_COLLAPSED_KEY = "totd-attendance-records-collapsed";

/** 기본은 접힘. 펼친 상태("0")가 저장된 경우에만 펼쳐서 보여준다. */
function loadRecordsCollapsed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(RECORDS_COLLAPSED_KEY) !== "0";
  } catch {
    return true;
  }
}

function saveRecordsCollapsed(collapsed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECORDS_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* ignore */
  }
}

const SUMMARY_ITEMS: { kind: CalendarEventKind; label: string }[] = [
  { kind: "work_day", label: "일근" },
  { kind: "work_night", label: "야근" },
  { kind: "work_night_out", label: "야출" },
  { kind: "work_exam", label: "시험일" },
  { kind: "holiday", label: "휴무" },
  { kind: "annual_leave", label: "연차" },
  { kind: "substitute_holiday", label: "대휴" },
  { kind: "substitute_half", label: "대반" },
  { kind: "substitute_quarter", label: "대반반" },
];

const RECORD_ORDER: CalendarEventKind[] = [
  "work_exam",
  "work_night",
  "work_night_out",
  "work_day",
  "holiday",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "annual_leave",
  "half_day",
  "quarter_day",
  "other",
];

function slotText(event: CalendarEvent): string {
  return event.leaveSlot === "am"
    ? " 오전"
    : event.leaveSlot === "pm"
      ? " 오후"
      : "";
}

function eventKindLabel(kind: CalendarEventKind, title: string): string {
  if (kind === "other" && title.trim()) return title.trim();
  return EVENT_KIND_LABEL[kind];
}

/** 숫자만 큰 값으로 보여주기 위해 단위(일)를 떼어낸다 */
function dayNumberText(days: number): string {
  return formatLeaveDays(days).replace(/\s?일$/, "");
}

/** 두 시각 사이 근무 시간 — 예: "8시간 56분" */
function formatWorkedDuration(fromIso: string, toIso: string): string {
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const totalMin = Math.round(ms / 60000);
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours}시간 ${minutes}분` : `${hours}시간`;
  }
  return `${minutes}분`;
}

/** 실제 출퇴근 시각 표시 — 예: "08:42 → 17:38" + "8시간 56분" / "08:42 → 진행 중" */
function clockRange(
  log: DayClockLog | null,
  today: string,
): { range: string; duration: string } | null {
  if (!log) return null;
  if (log.clockInAt && log.clockOutAt) {
    return {
      range: `${formatKstClock(log.clockInAt)} → ${formatKstClock(log.clockOutAt)}`,
      duration: formatWorkedDuration(log.clockInAt, log.clockOutAt),
    };
  }
  if (log.clockInAt) {
    return {
      range: `${formatKstClock(log.clockInAt)} → ${
        log.date === today ? "진행 중" : "퇴근 미기록"
      }`,
      duration: "",
    };
  }
  if (log.clockOutAt) {
    return { range: `퇴근 ${formatKstClock(log.clockOutAt)}`, duration: "" };
  }
  return null;
}

type RecordRow = {
  key: string;
  date: string;
  kindOrder: number;
  event?: CalendarEvent;
  kindLabel: string;
  clockOnly?: boolean;
  workFormLabel?: string;
  clock: DayClockLog | null;
};

function gtelpSummaryText(summary: GtelpBulkSummary): string {
  const createdTotal =
    summary.examCreated + summary.nightOutCreated + summary.scoreCreated;
  const parts: string[] = [
    createdTotal > 0
      ? `새로 등록 — 시험일 ${summary.examCreated} · 야출 ${summary.nightOutCreated} · 점수발표 ${summary.scoreCreated}`
      : "이미 모두 등록되어 있어요",
  ];
  const skipped =
    summary.examSkipped + summary.nightOutSkipped + summary.scoreSkipped;
  if (skipped > 0) parts.push(`이미 있어 건너뜀 ${skipped}건`);
  if (summary.nightOutHolidaySkipped > 0) {
    const dates = summary.nightOutHolidayDates
      .map((date) => date.slice(5).replace("-", "."))
      .join(", ");
    parts.push(`공휴일 야출 제외 ${summary.nightOutHolidaySkipped}회 (${dates})`);
  }
  if (summary.failures.length > 0) {
    parts.push(`실패 ${summary.failures.length}건 (${summary.failures[0]})`);
  }
  return parts.join(" · ");
}

export function AttendanceTab({
  year,
  month,
  monthPrefix,
  today,
  events,
  balance,
  applicantName,
  onApplicantNameChange,
  hireDate,
  onHireDateChange,
  examKeyword,
  onExamKeywordChange,
  clockLogs,
  busy,
  onOpenPdfImport,
  onDeleteEvent,
  onGoDay,
  onBulkRegisterGtelp2027,
}: Props) {
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [recordsCollapsed, setRecordsCollapsed] = useState(() =>
    loadRecordsCollapsed(),
  );
  const [gtelpOpen, setGtelpOpen] = useState(false);
  const [gtelpBusy, setGtelpBusy] = useState(false);
  const [gtelpSummary, setGtelpSummary] = useState<GtelpBulkSummary | null>(
    null,
  );

  function toggleRecords() {
    setRecordsCollapsed((prev) => {
      const next = !prev;
      saveRecordsCollapsed(next);
      return next;
    });
  }

  /** 입사일이 있으면 1년 미만 월차를 자동 적립·차감해 연차 잔여를 계산 */
  const accrual = useMemo(
    () =>
      computeFirstYearAccrual({
        hireDate,
        asOf: today,
        usedAnnual: balance?.usedAnnual ?? 0,
      }),
    [hireDate, today, balance?.usedAnnual],
  );
  const nextAccrualLabel = accrual ? formatNextAccrualLabel(accrual) : null;

  const monthEvents = useMemo(
    () =>
      events
        .filter((e) => e.date.startsWith(monthPrefix))
        .sort((a, b) => {
          const byDate = a.date.localeCompare(b.date);
          if (byDate !== 0) return byDate;
          return RECORD_ORDER.indexOf(a.kind) - RECORD_ORDER.indexOf(b.kind);
        }),
    [events, monthPrefix],
  );

  /** 근무/휴무 기록 행 — 실제 출퇴근 기록이 있으면 시각을 붙이고, 근무 칩 없이 출퇴근만 있는 날도 포함 */
  const recordRows = useMemo(() => {
    const logsByDate = new Map<string, DayClockLog>();
    for (const log of clockLogs) {
      if (log.date.startsWith(monthPrefix)) logsByDate.set(log.date, log);
    }
    const workDates = new Set(
      monthEvents
        .filter((event) => event.kind.startsWith("work_"))
        .map((event) => event.date),
    );
    const attachedDates = new Set<string>();
    const rows: RecordRow[] = monthEvents.map((event) => {
      let clock: DayClockLog | null = null;
      if (event.kind.startsWith("work_")) {
        clock = logsByDate.get(event.date) ?? null;
        if (clock) attachedDates.add(clock.date);
      }
      return {
        key: event.id,
        date: event.date,
        kindOrder: RECORD_ORDER.indexOf(event.kind),
        event,
        kindLabel: `${eventKindLabel(event.kind, event.title)}${slotText(event)}`,
        clock,
      };
    });
    for (const log of logsByDate.values()) {
      if (workDates.has(log.date) || attachedDates.has(log.date)) continue;
      rows.push({
        key: `clock:${log.date}`,
        date: log.date,
        kindOrder: 99,
        kindLabel: "출퇴근 기록",
        clockOnly: true,
        workFormLabel: WORK_FORM_LABEL[log.workForm] ?? "",
        clock: log,
      });
    }
    rows.sort(
      (a, b) => a.date.localeCompare(b.date) || a.kindOrder - b.kindOrder,
    );
    return rows;
  }, [monthEvents, clockLogs, monthPrefix]);

  const counts = useMemo(() => {
    const map = new Map<CalendarEventKind, number>();
    for (const e of monthEvents) {
      map.set(e.kind, (map.get(e.kind) ?? 0) + 1);
    }
    return map;
  }, [monthEvents]);

  /** 원근무일 → 대체휴무 이벤트 (페어링 표시용) */
  const linkedSourceByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent>();
    for (const e of monthEvents) {
      if (e.sourceDay && e.kind.startsWith("substitute_")) {
        map.set(e.sourceDay, e);
      }
    }
    return map;
  }, [monthEvents]);

  /** 2027 지텔프 25회 미리보기 — 공휴일이라 야출을 건너뛰는 월요일 계산 */
  const gtelpExamDays = useMemo(() => gtelp2027ExamDays(), []);
  const gtelpScoreDays = useMemo(() => gtelp2027ScoreDays(), []);
  const gtelpSkippedMondays = useMemo(
    () => gtelpExamDays.filter((day) => day.nightOutSkipped),
    [gtelpExamDays],
  );
  const gtelpNightOutCount = gtelpExamDays.length - gtelpSkippedMondays.length;

  const gtelpMonths = useMemo(() => {
    const map = new Map<
      string,
      { exam: string[]; nightOut: string[]; score: string[] }
    >();
    const bucket = (monthKey: string) => {
      let entry = map.get(monthKey);
      if (!entry) {
        entry = { exam: [], nightOut: [], score: [] };
        map.set(monthKey, entry);
      }
      return entry;
    };
    for (const row of GTELP_2027_ROUNDS) {
      bucket(row.examDate.slice(0, 7)).exam.push(
        `${Number(row.examDate.slice(5, 7))}.${row.examDate.slice(8)}`,
      );
      bucket(row.scoreDate.slice(0, 7)).score.push(
        `${Number(row.scoreDate.slice(5, 7))}.${row.scoreDate.slice(8)}`,
      );
      const examDay = gtelpExamDays.find((day) => day.round === row.round);
      if (examDay && !examDay.nightOutSkipped) {
        const nightOutDate = examDay.nightOutDate;
        // 시험일이 달 끝이면 다음 날(월요일)은 다음 달에 속한다
        bucket(nightOutDate.slice(0, 7)).nightOut.push(
          `${Number(nightOutDate.slice(5, 7))}.${nightOutDate.slice(8)}`,
        );
      }
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [gtelpExamDays]);

  async function onGtelpRegister() {
    if (gtelpBusy || busy) return;
    setGtelpBusy(true);
    try {
      const summary = await onBulkRegisterGtelp2027();
      setGtelpSummary(summary);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "일괄 등록에 실패했어요",
      );
    } finally {
      setGtelpBusy(false);
    }
  }

  function showToast(message: string) {
    setToast(message);
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  }

  async function onCopyComment(event: CalendarEvent) {
    const kind = leaveCommentKindFromEventKind(event.kind);
    if (!kind) return;
    const text = buildLeaveComment({
      kind,
      applyDate: event.date,
      sourceDate: event.sourceDay,
      leaveSlot: event.leaveSlot,
      name: applicantName,
    });
    const ok = await copyTextToClipboard(text);
    showToast(ok ? "복사됨!" : "복사 실패");
  }

  const remaining = balance?.remaining;
  const balanceCards: {
    label: string;
    value: string;
    unit: string;
    hint: string;
    sub?: string;
  }[] = [
    accrual
      ? {
          label: "연차",
          value: dayNumberText(accrual.remaining),
          unit: "일",
          hint: `적립 ${formatLeaveDays(accrual.earned)} − 사용 ${formatLeaveDays(accrual.used)}`,
          sub:
            nextAccrualLabel ??
            (accrual.capped ? "1년 미만 월차 11일 적립 완료" : undefined),
        }
      : {
          label: "연차",
          value: remaining ? dayNumberText(remaining.annual) : "—",
          unit: remaining ? "일" : "",
          hint:
            balance?.usedAnnual != null
              ? `사용 ${formatLeaveDays(balance.usedAnnual)}`
              : "",
        },
    {
      label: "대체휴무 8H",
      value: remaining ? String(remaining.sub.full) : "—",
      unit: remaining ? "건" : "",
      hint: balance
        ? `적립 ${balance.earned.full} − 사용 ${balance.usedSub?.full ?? 0}`
        : "",
    },
    {
      label: "대체반차 4H",
      value: remaining ? String(remaining.sub.half) : "—",
      unit: remaining ? "건" : "",
      hint: balance
        ? `적립 ${balance.earned.half} − 사용 ${balance.usedSub?.half ?? 0}`
        : "",
    },
    {
      label: "대체반반차 2H",
      value: remaining ? String(remaining.sub.quarter) : "—",
      unit: remaining ? "건" : "",
      hint: balance
        ? `적립 ${balance.earned.quarter} − 사용 ${balance.usedSub?.quarter ?? 0}`
        : "",
    },
  ];

  return (
    <div className="totd-zoom min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-2 pt-1">
        {/* ── 1행: 이름 · 담당 시험 · 입사일 · PDF 올리기 (한 줄 툴바) */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--totd-surface)] px-2 py-1.5">
          <input
            type="text"
            value={applicantName}
            onChange={(event) => onApplicantNameChange(event.target.value)}
            placeholder="내 이름"
            aria-label="내 이름 (양식·근무표에 쓸 이름)"
            title="양식·근무표에 쓸 이름 — 이 브라우저에만 저장돼요"
            className="h-8 min-w-[80px] flex-1 rounded-lg bg-[var(--totd-gray-100)] px-2 text-[12px] font-medium text-[var(--foreground)] outline-none placeholder:text-[var(--totd-muted)] focus-visible:shadow-[inset_0_0_0_1px_var(--totd-accent)]"
          />
          <div className="flex shrink-0 items-center gap-1">
            <label
              htmlFor="attendance-exam-keyword"
              className="shrink-0 text-[11px] font-medium text-[var(--totd-muted)]"
            >
              담당 시험
            </label>
            <div className="relative flex items-center">
              <input
                id="attendance-exam-keyword"
                type="text"
                value={examKeyword}
                onChange={(event) =>
                  onExamKeywordChange(event.target.value)
                }
                placeholder="예: 지텔프"
                aria-label="담당 시험 키워드 (다른 시험·점수발표 공지 숨김)"
                title="담당 시험 — 이 브라우저에만 저장돼요. 입력하면 다른 시험일·점수발표 공지는 달력에서 숨겨요"
                className="h-8 w-[96px] rounded-lg bg-[var(--totd-gray-100)] px-2 pr-6 text-[12px] font-medium text-[var(--foreground)] outline-none placeholder:text-[var(--totd-muted)] focus-visible:shadow-[inset_0_0_0_1px_var(--totd-accent)]"
              />
              {examKeyword ? (
                <button
                  type="button"
                  onClick={() => onExamKeywordChange("")}
                  aria-label="담당 시험 지우기"
                  title="담당 시험 지우기"
                  className="absolute right-0.5 grid size-6 place-items-center rounded-md text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
                >
                  <X className="size-3" />
                </button>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <label
              htmlFor="attendance-hire-date"
              className="shrink-0 text-[11px] font-medium text-[var(--totd-muted)]"
            >
              입사일
            </label>
            <input
              id="attendance-hire-date"
              type="date"
              value={hireDate}
              onChange={(event) => onHireDateChange(event.target.value)}
              aria-label="입사일 (1년 미만 월차 자동 계산)"
              title="입사일 — 이 브라우저에만 저장돼요"
              className="h-8 w-[122px] rounded-lg bg-[var(--totd-gray-100)] px-1.5 text-[12px] font-medium tabular-nums text-[var(--foreground)] outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--totd-accent)] dark:[color-scheme:dark]"
            />
            {hireDate ? (
              <button
                type="button"
                onClick={() => onHireDateChange("")}
                aria-label="입사일 지우기"
                title="입사일 지우기"
                className="grid size-7 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onOpenPdfImport}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--totd-accent)] px-2.5 text-[12px] font-semibold text-[var(--totd-on-accent)] hover:bg-[var(--totd-blue-press)]"
          >
            <FileUp className="size-3.5" />
            PDF 올리기
          </button>
        </div>

        {/* ── 2행: 4열 KPI 스트립 */}
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {balanceCards.map((card) => (
            <div
              key={card.label}
              className="min-w-0 rounded-xl bg-[var(--totd-surface)] px-3 py-2.5"
            >
              <p className="text-[11px] font-semibold text-[var(--totd-muted)]">
                {card.label}
              </p>
              <p className="mt-1 flex items-baseline gap-0.5 text-[22px] font-semibold leading-none tabular-nums text-[var(--foreground)]">
                {card.value}
                {card.unit ? (
                  <span className="text-[12px] font-medium text-[var(--totd-muted)]">
                    {card.unit}
                  </span>
                ) : null}
              </p>
              {card.hint ? (
                <p className="mt-1.5 truncate text-[11px] font-medium text-[var(--totd-muted)]">
                  {card.hint}
                </p>
              ) : null}
              {card.sub ? (
                <p className="truncate text-[11px] font-medium text-[var(--totd-accent-ink)]">
                  {card.sub}
                </p>
              ) : null}
            </div>
          ))}
        </div>
        {balance && balance.warnings.length > 0 ? (
          <ul className="rounded-xl bg-[var(--totd-danger-soft)] px-3 py-1.5">
            {balance.warnings.map((w) => (
              <li
                key={w}
                className="text-[12px] font-medium leading-relaxed text-[var(--totd-danger-ink)]"
              >
                · {w}
              </li>
            ))}
          </ul>
        ) : null}

        {/* ── 3행: 이번 달 근태 요약 — 한 줄 인라인 스트립 + 2027 시험일 일괄 등록 */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-[var(--totd-surface)] px-3 py-2">
          <span className="text-[11px] font-semibold text-[var(--totd-muted)]">
            {year}년 {month}월
          </span>
          {SUMMARY_ITEMS.map((item) => {
            const n = counts.get(item.kind) ?? 0;
            return (
              <span
                key={item.kind}
                className="inline-flex items-baseline gap-1 text-[11px] font-medium text-[var(--totd-muted)]"
              >
                <span aria-hidden className="text-[var(--totd-gray-400)]">
                  ·
                </span>
                {item.label}
                <span
                  className={cn(
                    "text-[12px] font-semibold tabular-nums",
                    n > 0
                      ? "text-[var(--foreground)]"
                      : "text-[var(--totd-muted)]",
                  )}
                >
                  {n}
                </span>
              </span>
            );
          })}
          <button
            type="button"
            onClick={() => setGtelpOpen((prev) => !prev)}
            aria-expanded={gtelpOpen}
            aria-controls="gtelp-2027-panel"
            className="ml-auto inline-flex h-7 shrink-0 items-center rounded-lg bg-[var(--totd-accent-wash-2)] px-2 text-[11px] font-semibold text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-soft)]"
          >
            2027 시험일 일괄 등록
          </button>
        </div>

        {gtelpOpen ? (
          <div
            id="gtelp-2027-panel"
            className="rounded-xl bg-[var(--totd-surface)] px-3 py-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[var(--foreground)]">
                2027 지텔프 정기시험 25회 일괄 등록
              </p>
              <button
                type="button"
                onClick={() => setGtelpOpen(false)}
                aria-label="2027 시험일 일괄 등록 닫기"
                className="grid size-7 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <ul className="mt-2 space-y-1 text-[12px] font-medium leading-relaxed text-[var(--foreground)]">
              <li>
                · 시험일(일요일){" "}
                <span className="font-semibold tabular-nums">
                  {GTELP_2027_ROUNDS.length}회
                </span>{" "}
                · {GTELP_2027_EXAM_SHIFT.start}–{GTELP_2027_EXAM_SHIFT.end}{" "}
                시험일 근무
              </li>
              <li>
                · 월요일 야출{" "}
                <span className="font-semibold tabular-nums">
                  {gtelpNightOutCount}회
                </span>{" "}
                · {GTELP_2027_NIGHT_OUT_SHIFT.start}–
                {GTELP_2027_NIGHT_OUT_SHIFT.end} (공휴일{" "}
                {gtelpSkippedMondays.length}회 제외
                {gtelpSkippedMondays.length > 0
                  ? `: ${gtelpSkippedMondays
                      .map((day) => {
                        const holiday = getKoreanHoliday(day.nightOutDate);
                        const date = day.nightOutDate
                          .slice(5)
                          .replace("-", ".");
                        return holiday ? `${date} ${holiday.name}` : date;
                      })
                      .join(", ")}`
                  : ""}
                )
              </li>
              <li>
                · 점수발표일(금요일){" "}
                <span className="font-semibold tabular-nums">
                  {gtelpScoreDays.length}회
                </span>{" "}
                · 지텔프 점수발표 공지
              </li>
            </ul>
            <details className="mt-2 rounded-lg bg-[var(--totd-gray-100)] px-2 py-1.5">
              <summary className="cursor-pointer text-[12px] font-semibold text-[var(--totd-accent-ink)]">
                월별 내역 보기
              </summary>
              <ul className="mt-1 max-h-44 space-y-1 overflow-y-auto">
                {gtelpMonths.map(([monthKey, entry]) => (
                  <li
                    key={monthKey}
                    className="text-[12px] font-medium tabular-nums text-[var(--totd-muted)]"
                  >
                    <span className="font-semibold text-[var(--foreground)]">
                      {Number(monthKey.slice(5, 7))}월
                    </span>{" "}
                    시험 {entry.exam.join(", ")}
                    {entry.nightOut.length > 0
                      ? ` · 야출 ${entry.nightOut.join(", ")}`
                      : ""}{" "}
                    · 점발 {entry.score.join(", ")}
                  </li>
                ))}
              </ul>
            </details>
            <p className="mt-2 text-[11px] font-medium leading-relaxed text-[var(--totd-muted)]">
              이미 등록된 날짜는 건너뛰고 새 날짜만 등록해요. 다음 날 월요일이
              공휴일(예: 2027-08-16 대체공휴일)이면 야출은 넣지 않아요.
            </p>
            {gtelpSummary ? (
              <p
                role="status"
                className="mt-1.5 rounded-lg bg-[var(--totd-good-soft)] px-2 py-1.5 text-[12px] font-semibold leading-relaxed text-[var(--totd-good-ink)]"
              >
                {gtelpSummaryText(gtelpSummary)}
              </p>
            ) : null}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={gtelpBusy}
                onClick={() => setGtelpOpen(false)}
                className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[var(--totd-hover)] px-3 text-[12px] font-semibold text-[var(--totd-muted)] transition-colors hover:text-[var(--foreground)] disabled:opacity-40"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={gtelpBusy || busy}
                onClick={() => void onGtelpRegister()}
                className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[var(--totd-accent)] px-3 text-[12px] font-semibold text-[var(--totd-on-accent)] transition-colors hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
              >
                {gtelpBusy ? "등록 중…" : "일괄 등록"}
              </button>
            </div>
          </div>
        ) : null}

        {/* ── 4행: 근무/휴무 기록 (접기/펼치기) — 읽기 편한 13/14px 행 */}
        <div className="rounded-xl bg-[var(--totd-surface)] px-3 py-1">
          <button
            type="button"
            onClick={toggleRecords}
            aria-expanded={!recordsCollapsed}
            aria-controls="attendance-records-list"
            className="flex min-h-10 w-full items-center justify-between gap-2 text-left"
          >
            <span className="text-[13px] font-semibold text-[var(--totd-muted)]">
              근무/휴무 기록 ({recordRows.length}건)
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-[var(--totd-muted)] transition-transform",
                !recordsCollapsed && "rotate-180",
              )}
            />
          </button>
          {recordsCollapsed ? null : recordRows.length === 0 ? (
            <p className="pb-2 text-[13px] font-medium text-[var(--totd-muted)]">
              없음
            </p>
          ) : (
            <ul
              id="attendance-records-list"
              className="divide-y divide-[var(--totd-gray-200)] pb-1"
            >
              {recordRows.map((row) => {
                const event = row.event;
                const commentKind = event
                  ? leaveCommentKindFromEventKind(event.kind)
                  : null;
                const linkedSub = linkedSourceByDate.get(row.date);
                const sourceEvent =
                  event?.sourceDay
                    ? monthEvents.find(
                        (e) =>
                          e.date === event.sourceDay &&
                          e.kind.startsWith("work_"),
                      )
                    : undefined;
                const linkText =
                  event && event.kind.startsWith("substitute_") && event.sourceDay
                    ? `근무일 ${formatFormDate(event.sourceDay)}${
                        sourceEvent
                          ? ` · ${eventKindLabel(sourceEvent.kind, sourceEvent.title)}`
                          : ""
                      } ↔ ${formatFormDate(event.date)} ${EVENT_KIND_LABEL[event.kind]}`
                    : linkedSub
                      ? `${formatFormDate(linkedSub.date)} ${EVENT_KIND_LABEL[linkedSub.kind]}${slotText(linkedSub)} 로 대체 사용`
                      : "";
                const clock = clockRange(row.clock, today);
                const baseline =
                  event && event.kind.startsWith("work_") && !clock
                    ? shiftBaselineLabel(event.kind, event.date)
                    : "";
                return (
                  <li
                    key={row.key}
                    className="flex min-h-10 min-w-0 items-center gap-2 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onGoDay(row.date)}
                      title="달력에서 이 날 보기"
                      className="shrink-0 rounded-md px-1 text-[13px] font-semibold tabular-nums text-[var(--foreground)] hover:text-[var(--totd-accent-ink)]"
                    >
                      {formatFormDate(row.date)}
                    </button>
                    {row.clockOnly ? (
                      <span className="shrink-0 text-[13px] font-medium text-[var(--totd-muted)]">
                        {row.kindLabel}
                        {row.workFormLabel ? (
                          <span className="ml-1 text-[12px] font-medium text-[var(--totd-muted)]">
                            · {row.workFormLabel}
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="shrink-0 text-[13px] font-semibold text-[var(--foreground)]">
                        {row.kindLabel}
                      </span>
                    )}
                    {clock ? (
                      <span className="flex shrink-0 items-baseline gap-1">
                        <span className="text-[13px] font-semibold tabular-nums text-[var(--foreground)]">
                          {clock.range}
                        </span>
                        {clock.duration ? (
                          <span className="text-[12px] font-medium tabular-nums text-[var(--totd-muted)]">
                            · {clock.duration}
                          </span>
                        ) : null}
                      </span>
                    ) : baseline ? (
                      <span className="shrink-0 text-[12px] font-medium tabular-nums text-[var(--totd-muted)]">
                        기준 {baseline}
                      </span>
                    ) : null}
                    {linkText ? (
                      <span
                        title={linkText}
                        className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--totd-muted)]"
                      >
                        {linkText}
                      </span>
                    ) : (
                      <span className="flex-1" />
                    )}
                    {event && commentKind ? (
                      <button
                        type="button"
                        onClick={() => void onCopyComment(event)}
                        aria-label={`${formatKoreanDate(event.date)} ${row.kindLabel} 양식 복사`}
                        title="양식 복사"
                        className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-wash-2)]"
                      >
                        <Copy className="size-3" />
                        복사
                      </button>
                    ) : null}
                    {event ? (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`${formatKoreanDate(event.date)} ${row.kindLabel} 삭제`}
                        title="삭제"
                        onClick={() => onDeleteEvent(event.id)}
                        className="grid size-8 shrink-0 place-items-center rounded-md text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-danger-soft)] hover:text-[var(--totd-danger-ink)] disabled:opacity-40"
                      >
                        <X className="size-4" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-[var(--foreground)] px-3 py-2 text-[12px] font-semibold text-[var(--background)]"
        >
          <Check className="size-3.5" />
          {toast}
        </div>
      ) : null}
    </div>
  );
}
