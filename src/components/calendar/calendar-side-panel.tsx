"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Trash2 } from "lucide-react";
import { CompOffRecommendCard } from "@/components/calendar/comp-off-recommend-card";
import {
  evaluateLeaveRequest,
  leaveRequestBlockMessage,
  listUnusedEarnedShiftsForKind,
  overallLeaveSeverity,
  type CompOffRecommendation,
  type CompOffRuleSeverity,
  type LeaveRequestKind,
} from "@/lib/comp-off-rules";
import {
  buildLeaveComment,
  copyTextToClipboard,
  leaveCommentKindFromWorkForm,
} from "@/lib/leave-comment-template";
import { formatFormDate } from "@/lib/leave-forms";
import { needsLeaveSlot, workFormToEventKind } from "@/lib/schedule";
import { formatKoreanDate, formatHm } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  type CalendarEvent,
  type CalendarEventKind,
  type LeaveSlot,
  type WorkForm,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export type StampTool =
  | "day"
  | "night"
  | "fridayNight"
  | "exam"
  | "holiday"
  | "erase";

export const STAMP_TOOLS: { id: StampTool; label: string }[] = [
  { id: "day", label: "일근" },
  { id: "night", label: "야근" },
  { id: "fridayNight", label: "금 야근" },
  { id: "exam", label: "시험일" },
  { id: "holiday", label: "휴무" },
  { id: "erase", label: "지우기" },
];

type LeaveFormChoice = "annual" | "half" | "sub_full" | "sub_half" | "sub_quarter";

const LEAVE_FORM_CHOICES: { id: LeaveFormChoice; label: string }[] = [
  { id: "annual", label: "연차" },
  { id: "half", label: "반차" },
  { id: "sub_full", label: "대체휴무" },
  { id: "sub_half", label: "대체반차" },
  { id: "sub_quarter", label: "대체반반차" },
];

const SEVERITY_TEXT: Record<Exclude<CompOffRuleSeverity, "ok">, string> = {
  warn: "text-[var(--totd-warm-ink)]",
  block: "text-[var(--totd-danger-ink)]",
};

export type SidePanelBalance = {
  remaining: {
    annual: number;
    sub: { full: number; half: number; quarter: number };
  };
  earned: { full: number; half: number; quarter: number };
  warnings: string[];
} | null;

type Props = {
  selected: string | null;
  selectedEvents: CalendarEvent[];
  events: CalendarEvent[];
  balance: SidePanelBalance;
  applicantName: string;
  stampTool: StampTool | null;
  onStampToolChange: (tool: StampTool | null) => void;
  busy: boolean;
  recommendations: CompOffRecommendation[];
  onSelectDate: (date: string) => void;
  onDeleteEvent: (id: string) => void;
  onWeekView: (date: string) => void;
  onRegisterLeave: (input: {
    date: string;
    kind: CalendarEventKind;
    leaveSlot: LeaveSlot | null;
    sourceDay: string | null;
    title: string;
  }) => Promise<boolean>;
};

function requestKindFor(form: LeaveFormChoice): LeaveRequestKind {
  switch (form) {
    case "annual":
      return "annual_leave";
    case "half":
      return "half_day";
    case "sub_full":
      return "substitute_holiday";
    case "sub_half":
      return "substitute_half";
    case "sub_quarter":
      return "substitute_quarter";
  }
}

function formForPool(pool: CompOffRecommendation["pool"]): LeaveFormChoice {
  if (pool === "half") return "sub_half";
  if (pool === "quarter") return "sub_quarter";
  return "sub_full";
}

function eventSummary(event: CalendarEvent): string {
  const base = EVENT_KIND_LABEL[event.kind];
  const titled =
    event.kind === "other" && event.title.trim() ? event.title.trim() : base;
  const slot = event.leaveSlot === "am" ? " 오전" : event.leaveSlot === "pm" ? " 오후" : "";
  const time = event.startTime ? `${formatHm(event.startTime)} ` : "";
  return `${time}${titled}${slot}`;
}

function stampKindLabel(kind: CalendarEventKind): string {
  return EVENT_KIND_LABEL[kind] ?? "근무";
}

export function CalendarSidePanel({
  selected,
  selectedEvents,
  events,
  balance,
  applicantName,
  stampTool,
  onStampToolChange,
  busy,
  recommendations,
  onSelectDate,
  onDeleteEvent,
  onWeekView,
  onRegisterLeave,
}: Props) {
  const [leaveForm, setLeaveForm] = useState<LeaveFormChoice>("annual");
  const [leaveSlot, setLeaveSlot] = useState<LeaveSlot | null>(null);
  const [sourceDay, setSourceDay] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const [prevSelected, setPrevSelected] = useState<string | null>(selected);

  // 날짜가 바뀌면 선택 상태를 초기화하고, 추천일이면 그 풀(8H·4H·2H)로 맞춘다
  if (prevSelected !== selected) {
    setPrevSelected(selected);
    setLeaveSlot(null);
    setSourceDay("");
    const rec = recommendations.find((r) => r.date === selected);
    if (rec) setLeaveForm(formForPool(rec.pool));
  }

  useEffect(() => {
    return () => {
      if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const requestKind = requestKindFor(leaveForm);
  const isSubstitute = leaveForm.startsWith("sub_");
  const slotNeeded = needsLeaveSlot(leaveForm as WorkForm);

  const checks = useMemo(() => {
    if (!selected) return [];
    return evaluateLeaveRequest({
      date: selected,
      kind: requestKind,
      events,
      remaining: balance
        ? { annual: balance.remaining.annual, sub: balance.remaining.sub }
        : null,
    });
  }, [selected, requestKind, events, balance]);
  const severity = overallLeaveSeverity(checks);
  const blockMessage = leaveRequestBlockMessage(checks);
  const issues = checks.filter(
    (c): c is typeof c & { severity: "warn" | "block" } =>
      c.severity !== "ok",
  );

  const sources = useMemo(() => {
    if (!selected || !isSubstitute) return [];
    return listUnusedEarnedShiftsForKind(events, requestKind);
  }, [selected, isSubstitute, events, requestKind]);

  /** 고른 원근무일이 아직 유효할 때만 사용한다 */
  const effectiveSourceDay = sources.some((s) => s.workDate === sourceDay)
    ? sourceDay
    : "";

  function showToast(message: string) {
    setToast(message);
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  }

  async function onCopyComment() {
    if (!selected) return;
    const kind = leaveCommentKindFromWorkForm(leaveForm as WorkForm);
    if (!kind) return;
    const text = buildLeaveComment({
      kind,
      applyDate: selected,
      sourceDate: isSubstitute ? effectiveSourceDay || null : null,
      leaveSlot: slotNeeded ? leaveSlot : null,
      name: applicantName,
    });
    const ok = await copyTextToClipboard(text);
    showToast(ok ? "복사됨!" : "복사 실패");
  }

  const canRegister =
    Boolean(selected) &&
    !busy &&
    !registering &&
    !blockMessage &&
    (!isSubstitute || effectiveSourceDay !== "") &&
    (!slotNeeded || leaveSlot != null);

  async function onRegister() {
    if (!selected || !canRegister) return;
    setRegistering(true);
    const kind = workFormToEventKind(leaveForm as WorkForm);
    const ok = await onRegisterLeave({
      date: selected,
      kind,
      leaveSlot: slotNeeded ? leaveSlot : null,
      sourceDay: isSubstitute ? effectiveSourceDay : null,
      title: EVENT_KIND_LABEL[kind],
    });
    setRegistering(false);
    if (ok) {
      showToast("등록됨!");
      setSourceDay("");
      setLeaveSlot(null);
    }
  }

  return (
    <section className="relative space-y-4 p-4">
      {/* ── 도장 — 한 줄 세그먼트 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <h3 className="text-[12px] font-semibold text-[var(--totd-muted)]">
            도장
          </h3>
          {stampTool ? (
            <button
              type="button"
              onClick={() => onStampToolChange(null)}
              className="inline-flex h-8 items-center rounded-lg px-2 text-[11px] font-medium text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
            >
              해제
            </button>
          ) : null}
        </div>
        <div
          role="group"
          aria-label="도장 선택"
          className="grid grid-cols-6 gap-1 rounded-xl bg-[var(--totd-hover)] p-1"
        >
          {STAMP_TOOLS.map((opt) => {
            const active = stampTool === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onStampToolChange(active ? null : opt.id)}
                className={cn(
                  "inline-flex min-h-8 items-center justify-center whitespace-nowrap rounded-lg px-1 text-[11px] transition-colors sm:text-[12px]",
                  active
                    ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                    : "font-medium text-[var(--totd-muted)] hover:bg-[var(--totd-surface)] hover:text-[var(--foreground)]",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── 선택한 날 상세 + 휴무 페어링 + 양식 복사 */}
      {selected ? (
        <div className="space-y-3 rounded-xl bg-[var(--totd-surface)] p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[var(--foreground)]">
              {formatKoreanDate(selected)}
            </h3>
            <button
              type="button"
              onClick={() => onWeekView(selected)}
              className="inline-flex h-8 items-center rounded-lg px-2 text-[11px] font-medium text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-wash-2)]"
            >
              주간 보기
            </button>
          </div>

          {selectedEvents.length === 0 ? (
            <p className="text-[12px] text-[var(--totd-muted)]">
              기록 없음
            </p>
          ) : (
            <ul className="space-y-1">
              {selectedEvents.map((event) => (
                <li
                  key={event.id}
                  className="flex min-h-9 items-center justify-between gap-2 rounded-lg bg-[var(--totd-hover)] px-3 py-1"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-semibold text-[var(--foreground)]">
                      {eventSummary(event)}
                    </span>
                    {event.sourceDay ? (
                      <span className="mt-1 block text-[11px] font-medium text-[var(--totd-muted)]">
                        근무일 {formatFormDate(event.sourceDay)} ↔ {stampKindLabel(event.kind)}
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`${eventSummary(event)} 삭제`}
                    onClick={() => onDeleteEvent(event.id)}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-danger-soft)] hover:text-[var(--totd-danger-ink)] disabled:cursor-not-allowed disabled:bg-transparent disabled:text-[var(--totd-muted)]"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-3 pt-1">
            <p className="text-[12px] font-semibold text-[var(--foreground)]">
              휴무 신청 · 양식
            </p>
            <div
              role="group"
              aria-label="휴무 종류"
              className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--totd-hover)] p-1 sm:grid-cols-5"
            >
              {LEAVE_FORM_CHOICES.map((opt) => {
                const active = leaveForm === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setLeaveForm(opt.id);
                      setLeaveSlot(null);
                      setSourceDay("");
                    }}
                    className={cn(
                      "inline-flex min-h-8 items-center justify-center rounded-lg px-1 text-[11px] whitespace-nowrap transition-colors",
                      active
                        ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                        : "font-medium text-[var(--totd-muted)] hover:bg-[var(--totd-surface)] hover:text-[var(--foreground)]",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {slotNeeded ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-[var(--totd-muted)]">
                  시간
                </span>
                <div className="inline-flex gap-1 rounded-lg bg-[var(--totd-hover)] p-1">
                  {(["am", "pm"] as const).map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      aria-pressed={leaveSlot === slot}
                      onClick={() => setLeaveSlot(slot)}
                      className={cn(
                        "inline-flex min-h-8 items-center rounded-lg px-3 text-[12px] transition-colors",
                        leaveSlot === slot
                          ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                          : "font-medium text-[var(--totd-muted)] hover:text-[var(--foreground)]",
                      )}
                    >
                      {slot === "am" ? "오전" : "오후"}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {isSubstitute ? (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[var(--totd-muted)]">
                  원근무일
                </p>
                {sources.length === 0 ? (
                  <p className="text-[11px] leading-relaxed text-[var(--totd-muted)]">
                    연결할 원근무일이 없어요. 주말·공휴일 근무나 금요일 야근을 먼저
                    찍어 주세요.
                  </p>
                ) : (
                  <div className="grid gap-1">
                    {sources.map((s) => {
                      const active = effectiveSourceDay === s.workDate;
                      const workName =
                        s.kind === "work_exam"
                          ? "시험일"
                          : s.kind === "work_night"
                            ? s.fridayNightHalf
                              ? "금 야근"
                              : "야근"
                            : "일근";
                      return (
                        <button
                          key={`${s.workDate}-${s.pool}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSourceDay(s.workDate)}
                          className={cn(
                            "flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-[12px] transition-colors",
                            active
                              ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                              : "bg-[var(--totd-hover)] font-medium text-[var(--foreground)] hover:bg-[var(--totd-accent-wash-2)]",
                          )}
                        >
                          <span className="truncate">
                            {s.workLabel} · {workName}
                          </span>
                          <span className="shrink-0 text-[11px] font-medium tabular-nums">
                            {s.hours}H
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {issues.length === 0 ? (
              <p className="flex items-center gap-2 text-[11px] font-medium text-[var(--totd-good-ink)]">
                <span className="size-1 shrink-0 rounded-full bg-current" />
                규정 5항목 통과
              </p>
            ) : (
              <ul className="space-y-1">
                {issues.map((check) => (
                  <li
                    key={check.id}
                    className={cn(
                      "flex items-start gap-2 text-[11px] font-medium leading-relaxed",
                      SEVERITY_TEXT[check.severity],
                    )}
                  >
                    <span className="mt-1 size-1 shrink-0 rounded-full bg-current" />
                    <span className="min-w-0">{check.message}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => void onCopyComment()}
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--totd-accent-wash-2)] px-2 text-[12px] font-semibold text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-soft)]"
              >
                <Copy className="size-3.5" />
                양식 복사
              </button>
              <button
                type="button"
                disabled={!canRegister}
                onClick={() => void onRegister()}
                className={cn(
                  "inline-flex min-h-9 flex-1 items-center justify-center rounded-lg px-2 text-[12px] font-semibold transition-colors disabled:cursor-not-allowed disabled:bg-[var(--totd-hover)] disabled:text-[var(--totd-muted)]",
                  severity === "block"
                    ? "bg-[var(--totd-hover)] text-[var(--totd-muted)]"
                    : "bg-[var(--totd-accent)] text-[var(--totd-on-accent)] hover:bg-[var(--totd-blue-press)]",
                )}
              >
                {registering ? "등록 중…" : "등록"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ── 월·금 추천 대체휴무 */}
      <CompOffRecommendCard recommendations={recommendations} onPick={onSelectDate} />

      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-[var(--foreground)] px-3 py-2 text-[12px] font-semibold text-[var(--background)] shadow-lg"
        >
          <Check className="size-3.5" />
          {toast}
        </div>
      ) : null}
    </section>
  );
}
