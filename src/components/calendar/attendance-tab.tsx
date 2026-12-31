"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Copy, FileUp, X } from "lucide-react";
import {
  computeFirstYearAccrual,
  formatNextAccrualLabel,
} from "@/lib/annual-leave-accrual";
import {
  buildLeaveComment,
  copyTextToClipboard,
  leaveCommentKindFromEventKind,
} from "@/lib/leave-comment-template";
import { formatLeaveDays } from "@/lib/leave-balance";
import { formatFormDate } from "@/lib/leave-forms";
import { formatKoreanDate } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  type CalendarEvent,
  type CalendarEventKind,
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
  busy: boolean;
  onOpenPdfImport: () => void;
  onDeleteEvent: (id: string) => void;
  onGoDay: (date: string) => void;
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
  busy,
  onOpenPdfImport,
  onDeleteEvent,
  onGoDay,
}: Props) {
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [recordsCollapsed, setRecordsCollapsed] = useState(() =>
    loadRecordsCollapsed(),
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
        {/* ── 1행: 이름 · 입사일 · PDF 올리기 (한 줄 툴바) */}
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
          <ul className="rounded-xl bg-[var(--totd-warm-soft)] px-3 py-1.5">
            {balance.warnings.map((w) => (
              <li
                key={w}
                className="text-[11px] font-medium leading-relaxed text-[var(--totd-warm-ink)]"
              >
                · {w}
              </li>
            ))}
          </ul>
        ) : null}

        {/* ── 3행: 이번 달 근태 요약 — 한 줄 인라인 스트립 */}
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
        </div>

        {/* ── 4행: 근무/휴무 기록 (접기/펼치기) — 슬림 1줄 행 */}
        <div className="rounded-xl bg-[var(--totd-surface)] px-3 py-1">
          <button
            type="button"
            onClick={toggleRecords}
            aria-expanded={!recordsCollapsed}
            aria-controls="attendance-records-list"
            className="flex min-h-8 w-full items-center justify-between gap-2 text-left"
          >
            <span className="text-[12px] font-semibold text-[var(--totd-muted)]">
              근무/휴무 기록 ({monthEvents.length}건)
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-[var(--totd-muted)] transition-transform",
                !recordsCollapsed && "rotate-180",
              )}
            />
          </button>
          {recordsCollapsed ? null : monthEvents.length === 0 ? (
            <p className="pb-2 text-[12px] font-medium text-[var(--totd-muted)]">
              없음
            </p>
          ) : (
            <ul
              id="attendance-records-list"
              className="divide-y divide-[var(--totd-gray-200)] pb-1"
            >
              {monthEvents.map((event) => {
                const commentKind = leaveCommentKindFromEventKind(event.kind);
                const linkedSub = linkedSourceByDate.get(event.date);
                const sourceEvent = event.sourceDay
                  ? monthEvents.find(
                      (e) =>
                        e.date === event.sourceDay &&
                        e.kind.startsWith("work_"),
                    )
                  : undefined;
                const linkText =
                  event.kind.startsWith("substitute_") && event.sourceDay
                    ? `근무일 ${formatFormDate(event.sourceDay)}${
                        sourceEvent
                          ? ` · ${eventKindLabel(sourceEvent.kind, sourceEvent.title)}`
                          : ""
                      } ↔ ${formatFormDate(event.date)} ${EVENT_KIND_LABEL[event.kind]}`
                    : linkedSub
                      ? `${formatFormDate(linkedSub.date)} ${EVENT_KIND_LABEL[linkedSub.kind]}${slotText(linkedSub)} 로 대체 사용`
                      : "";
                const kindLabel = `${eventKindLabel(event.kind, event.title)}${slotText(event)}`;
                return (
                  <li
                    key={event.id}
                    className="flex min-h-8 min-w-0 items-center gap-2 py-1"
                  >
                    <button
                      type="button"
                      onClick={() => onGoDay(event.date)}
                      title="달력에서 이 날 보기"
                      className="shrink-0 rounded-md px-1 text-[12px] font-semibold tabular-nums text-[var(--foreground)] hover:text-[var(--totd-accent-ink)]"
                    >
                      {formatFormDate(event.date)}
                    </button>
                    <span className="shrink-0 text-[12px] font-semibold text-[var(--foreground)]">
                      {kindLabel}
                    </span>
                    {linkText ? (
                      <span
                        title={linkText}
                        className="min-w-0 flex-1 truncate text-[11px] font-medium text-[var(--totd-muted)]"
                      >
                        {linkText}
                      </span>
                    ) : (
                      <span className="flex-1" />
                    )}
                    {commentKind ? (
                      <button
                        type="button"
                        onClick={() => void onCopyComment(event)}
                        aria-label={`${formatKoreanDate(event.date)} ${kindLabel} 양식 복사`}
                        title="양식 복사"
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-wash-2)]"
                      >
                        <Copy className="size-3" />
                        복사
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${formatKoreanDate(event.date)} ${kindLabel} 삭제`}
                      title="삭제"
                      onClick={() => onDeleteEvent(event.id)}
                      className="grid size-7 shrink-0 place-items-center rounded-md text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-danger-soft)] hover:text-[var(--totd-danger-ink)] disabled:opacity-40"
                    >
                      <X className="size-3.5" />
                    </button>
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
