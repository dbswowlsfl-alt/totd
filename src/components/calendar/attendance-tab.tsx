"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Copy, FileUp, Trash2 } from "lucide-react";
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
  events: CalendarEvent[];
  balance: AttendanceBalance;
  applicantName: string;
  onApplicantNameChange: (name: string) => void;
  busy: boolean;
  onOpenPdfImport: () => void;
  onDeleteEvent: (id: string) => void;
  onGoDay: (date: string) => void;
};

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
  return event.leaveSlot === "am" ? " 오전" : event.leaveSlot === "pm" ? " 오후" : "";
}

function eventKindLabel(kind: CalendarEventKind, title: string): string {
  if (kind === "other" && title.trim()) return title.trim();
  return EVENT_KIND_LABEL[kind];
}

export function AttendanceTab({
  year,
  month,
  monthPrefix,
  events,
  balance,
  applicantName,
  onApplicantNameChange,
  busy,
  onOpenPdfImport,
  onDeleteEvent,
  onGoDay,
}: Props) {
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const monthEvents = useMemo(
    () =>
      events
        .filter((e) => e.date.startsWith(monthPrefix))
        .sort((a, b) => {
          const byDate = a.date.localeCompare(b.date);
          if (byDate !== 0) return byDate;
          return (
            RECORD_ORDER.indexOf(a.kind) - RECORD_ORDER.indexOf(b.kind)
          );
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
  const balanceCards: { label: string; value: string; hint: string }[] = [
    {
      label: "연차",
      value: remaining ? formatLeaveDays(remaining.annual) : "—",
      hint: balance?.usedAnnual != null ? `사용 ${formatLeaveDays(balance.usedAnnual)}` : "",
    },
    {
      label: "대체휴무 8H",
      value: remaining ? `${remaining.sub.full}건` : "—",
      hint: balance
        ? `발생 ${balance.earned.full} · ${
            balance.usedSub ? `사용 ${balance.usedSub.full}` : "연결된 대휴"
          }`
        : "",
    },
    {
      label: "대체반차 4H",
      value: remaining ? `${remaining.sub.half}건` : "—",
      hint: balance
        ? `발생 ${balance.earned.half}${
            balance.usedSub ? ` · 사용 ${balance.usedSub.half}` : ""
          }`
        : "",
    },
    {
      label: "대체반반차 2H",
      value: remaining ? `${remaining.sub.quarter}건` : "—",
      hint: balance
        ? `발생 ${balance.earned.quarter}${
            balance.usedSub ? ` · 사용 ${balance.usedSub.quarter}` : ""
          }`
        : "",
    },
  ];

  return (
    <div className="totd-zoom min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      <div className="mx-auto w-full max-w-[880px] space-y-3 pt-1">
        {/* ── 내 이름 + 근무표 PDF */}
        <div className="rounded-2xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[140px] flex-1">
              <span className="block text-[11px] font-semibold text-[var(--totd-muted)]">
                내 이름 (이 브라우저에만 저장)
              </span>
              <input
                type="text"
                value={applicantName}
                onChange={(event) => onApplicantNameChange(event.target.value)}
                placeholder="양식·근무표에 쓸 이름"
                className="mt-1 h-9 w-full rounded-xl border border-[var(--totd-border)] bg-[var(--totd-surface)] px-3 text-[13px] font-medium text-[var(--foreground)] outline-none placeholder:text-[var(--totd-muted)] focus-visible:border-[var(--totd-accent)]"
              />
            </label>
            <button
              type="button"
              onClick={onOpenPdfImport}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--totd-accent)] px-3 text-[12px] font-semibold text-[var(--totd-on-accent)] hover:bg-[var(--totd-blue-press)]"
            >
              <FileUp className="size-4" />
              근무표 PDF 올리기
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--totd-muted)]">
            이름은 공개 저장소나 서버에 저장되지 않고, 양식 복사와 PDF 분석에만
            쓰여요.
          </p>
        </div>

        {/* ── 남은 휴무 잔여 */}
        <div>
          <h3 className="px-1 text-[12px] font-semibold text-[var(--totd-muted)]">
            {year}년 {month}월 · 남은 휴무 잔여
          </h3>
          <div className="mt-1.5 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {balanceCards.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl bg-[var(--totd-accent-wash-2)] p-3"
              >
                <p className="text-[11px] font-semibold text-[var(--totd-muted)]">
                  {card.label}
                </p>
                <p className="mt-1 text-[22px] font-semibold leading-none tabular-nums text-[var(--foreground)]">
                  {card.value}
                </p>
                {card.hint ? (
                  <p className="mt-1.5 text-[11px] font-medium text-[var(--totd-muted)]">
                    {card.hint}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          {balance && balance.warnings.length > 0 ? (
            <ul className="mt-2 space-y-1 rounded-2xl bg-[var(--totd-warm-soft)] px-3 py-2">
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
        </div>

        {/* ── 월간 근태 요약 */}
        <div className="rounded-2xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-3">
          <h3 className="text-[12px] font-semibold text-[var(--totd-muted)]">
            이번 달 근무·휴무 요약
          </h3>
          <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-9">
            {SUMMARY_ITEMS.map((item) => {
              const n = counts.get(item.kind) ?? 0;
              return (
                <div
                  key={item.kind}
                  className={cn(
                    "rounded-xl px-2 py-2 text-center",
                    n > 0
                      ? "bg-[var(--totd-hover)]"
                      : "bg-[var(--totd-surface)] ring-1 ring-[var(--totd-border)]",
                  )}
                >
                  <p
                    className={cn(
                      "text-[16px] font-semibold leading-none tabular-nums",
                      n > 0
                        ? "text-[var(--foreground)]"
                        : "text-[var(--totd-muted)]",
                    )}
                  >
                    {n}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[var(--totd-muted)]">
                    {item.label}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── 이번 달 근무·휴무 기록 */}
        <div className="rounded-2xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-3">
          <h3 className="text-[12px] font-semibold text-[var(--totd-muted)]">
            근무·휴무 기록 ({monthEvents.length}건)
          </h3>
          {monthEvents.length === 0 ? (
            <p className="mt-2 text-[12px] leading-relaxed text-[var(--totd-muted)]">
              이번 달 기록이 없어요. 달력 탭에서 도장을 찍거나 근무표 PDF를
              올려 보세요.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {monthEvents.map((event) => {
                const commentKind = leaveCommentKindFromEventKind(event.kind);
                const linkedSub = linkedSourceByDate.get(event.date);
                const sourceEvent = event.sourceDay
                  ? monthEvents.find(
                      (e) =>
                        e.date === event.sourceDay && e.kind.startsWith("work_"),
                    )
                  : undefined;
                return (
                  <li
                    key={event.id}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-[var(--totd-hover)] px-2 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onGoDay(event.date)}
                      className="min-h-8 shrink-0 rounded-lg px-1 text-left text-[12px] font-semibold tabular-nums text-[var(--foreground)] hover:text-[var(--totd-accent-ink)]"
                      title="달력에서 이 날 보기"
                    >
                      {formatFormDate(event.date)}
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-[var(--foreground)]">
                        {eventKindLabel(event.kind, event.title)}
                        {slotText(event)}
                      </span>
                      {event.kind.startsWith("substitute_") && event.sourceDay ? (
                        <span className="mt-0.5 block text-[11px] font-medium text-[var(--totd-muted)]">
                          근무일 {formatFormDate(event.sourceDay)}
                          {sourceEvent
                            ? ` · ${eventKindLabel(sourceEvent.kind, sourceEvent.title)}`
                            : ""}{" "}
                          ↔ {formatFormDate(event.date)} {EVENT_KIND_LABEL[event.kind]}
                        </span>
                      ) : linkedSub ? (
                        <span className="mt-0.5 block text-[11px] font-medium text-[var(--totd-muted)]">
                          {formatFormDate(linkedSub.date)} {EVENT_KIND_LABEL[linkedSub.kind]}
                          {slotText(linkedSub)} 로 대체 사용
                        </span>
                      ) : null}
                    </span>
                    {commentKind ? (
                      <button
                        type="button"
                        onClick={() => void onCopyComment(event)}
                        className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--totd-accent-wash-2)] px-2.5 text-[11px] font-semibold text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)]"
                      >
                        <Copy className="size-3.5" />
                        양식 복사
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${formatKoreanDate(event.date)} ${eventKindLabel(event.kind, event.title)} 삭제`}
                      onClick={() => onDeleteEvent(event.id)}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] hover:bg-[var(--totd-danger-soft)] hover:text-[var(--totd-danger-ink)] disabled:opacity-40"
                    >
                      <Trash2 className="size-3.5" />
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
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-xl bg-[var(--foreground)] px-3 py-2 text-[12px] font-semibold text-[var(--background)] shadow-lg"
        >
          <Check className="size-3.5" />
          {toast}
        </div>
      ) : null}
    </div>
  );
}
