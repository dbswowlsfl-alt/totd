"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  Copy,
  Stamp,
  Trash2,
  TriangleAlert,
} from "lucide-react";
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
  { id: "fridayNight", label: "금 야근(4H)" },
  { id: "exam", label: "시험일" },
  { id: "holiday", label: "휴무" },
  { id: "erase", label: "지우기" },
];

const STAMP_HINTS: Record<StampTool, string> = {
  day: "일근 도장 — 주말은 재택으로 찍혀요.",
  night: "야근 도장 — 일요일 야근이면 월요일 야출이 자동 등록돼요.",
  fridayNight: "금요일 야근(4H) 도장 — 금요일에만 찍혀요.",
  exam: "시험일 도장이에요.",
  holiday: "휴무 도장이에요.",
  erase: "지우기 도장 — 누른 날의 근무·휴무 기록을 지워요.",
};

type LeaveFormChoice = "annual" | "half" | "sub_full" | "sub_half" | "sub_quarter";

const LEAVE_FORM_CHOICES: { id: LeaveFormChoice; label: string }[] = [
  { id: "annual", label: "연차" },
  { id: "half", label: "반차" },
  { id: "sub_full", label: "대체휴무" },
  { id: "sub_half", label: "대체반차" },
  { id: "sub_quarter", label: "대체반반차" },
];

const CHECK_TONE: Record<CompOffRuleSeverity, string> = {
  ok: "bg-[var(--totd-good-soft)] text-[var(--totd-good-ink)]",
  warn: "bg-[var(--totd-warm-soft)] text-[var(--totd-warm-ink)]",
  block: "bg-[var(--totd-danger-soft)] text-[var(--totd-danger-ink)]",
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
  const warnMessages = checks
    .filter((c) => c.severity === "warn")
    .map((c) => c.message);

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
    <section className="relative space-y-3 p-4">
      {/* ── 도장(스탬프) 빠른 입력 */}
      <div className="rounded-2xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--foreground)]">
            <Stamp className="size-4 text-[var(--totd-accent)]" />
            도장(스탬프)
          </h3>
          {stampTool ? (
            <button
              type="button"
              onClick={() => onStampToolChange(null)}
              className="min-h-8 rounded-lg px-2 text-[11px] font-medium text-[var(--totd-muted)] hover:bg-[var(--totd-hover)]"
            >
              해제
            </button>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {STAMP_TOOLS.map((opt) => {
            const active = stampTool === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onStampToolChange(active ? null : opt.id)}
                className={cn(
                  "inline-flex min-h-8 items-center rounded-lg px-2.5 text-[12px] font-semibold transition-colors",
                  active
                    ? "bg-[var(--totd-accent)] text-[var(--totd-on-accent)]"
                    : "bg-[var(--totd-hover)] text-[var(--foreground)] hover:bg-[var(--totd-accent-wash-2)]",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--totd-muted)]">
          {stampTool
            ? `${STAMP_HINTS[stampTool]} 달력 날짜를 누르면 바로 찍히고, 같은 도장을 다시 누르면 지워져요.`
            : "도장을 고른 뒤 달력 날짜를 누르면 바로 찍혀요. 주말 일근은 재택, 일요일 야근은 월요일 야출이 자동 등록돼요."}
        </p>
      </div>

      {/* ── 선택한 날 상세 + 휴무 페어링 + 양식 복사 */}
      {selected ? (
        <div className="rounded-2xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[var(--foreground)]">
              {formatKoreanDate(selected)}
            </h3>
            <button
              type="button"
              onClick={() => onWeekView(selected)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-wash-2)]"
            >
              <CalendarDays className="size-3.5" />
              주간 보기
            </button>
          </div>

          {selectedEvents.length === 0 ? (
            <p className="mt-2 text-[12px] text-[var(--totd-muted)]">
              이 날 근무·휴무 기록이 없어요.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {selectedEvents.map((event) => (
                <li
                  key={event.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--totd-hover)] px-2 py-1.5"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-semibold text-[var(--foreground)]">
                      {eventSummary(event)}
                    </span>
                    {event.sourceDay ? (
                      <span className="mt-0.5 block text-[11px] font-medium text-[var(--totd-muted)]">
                        근무일 {formatFormDate(event.sourceDay)} ↔ {stampKindLabel(event.kind)}
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`${eventSummary(event)} 삭제`}
                    onClick={() => onDeleteEvent(event.id)}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] hover:bg-[var(--totd-danger-soft)] hover:text-[var(--totd-danger-ink)] disabled:opacity-40"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 border-t border-[var(--totd-border)] pt-3">
            <p className="text-[12px] font-semibold text-[var(--foreground)]">
              휴무 신청 · 양식
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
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
                      "inline-flex min-h-8 items-center rounded-lg px-2.5 text-[12px] font-semibold transition-colors",
                      active
                        ? "bg-[var(--totd-accent)] text-[var(--totd-on-accent)]"
                        : "bg-[var(--totd-hover)] text-[var(--foreground)] hover:bg-[var(--totd-accent-wash-2)]",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {slotNeeded ? (
              <div className="mt-2 flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-[var(--totd-muted)]">
                  시간
                </span>
                {(["am", "pm"] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={leaveSlot === slot}
                    onClick={() => setLeaveSlot(slot)}
                    className={cn(
                      "min-h-8 rounded-lg px-2.5 text-[12px] font-semibold transition-colors",
                      leaveSlot === slot
                        ? "bg-[var(--foreground)] text-[var(--background)]"
                        : "bg-[var(--totd-hover)] text-[var(--foreground)]",
                    )}
                  >
                    {slot === "am" ? "오전" : "오후"}
                  </button>
                ))}
              </div>
            ) : null}

            {isSubstitute ? (
              <div className="mt-2">
                <p className="text-[11px] font-medium text-[var(--totd-muted)]">
                  어느 날 근무의 대체인가요? (8H · 4H · 2H)
                </p>
                {sources.length === 0 ? (
                  <p className="mt-1 text-[11px] text-[var(--totd-muted)]">
                    연결할 수 있는 원근무일이 없어요. 주말·공휴일 8H 근무나 금요일
                    야근(4H)을 먼저 찍어 주세요.
                  </p>
                ) : (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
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
                            "inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-semibold transition-colors",
                            active
                              ? "bg-[var(--totd-accent)] text-[var(--totd-on-accent)]"
                              : "bg-[var(--totd-hover)] text-[var(--foreground)] hover:bg-[var(--totd-accent-wash-2)]",
                          )}
                        >
                          {s.workLabel} · {workName}
                          <span className="text-[11px] font-medium opacity-80">
                            {s.hours}H
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {checks.map((check) => (
                <span
                  key={check.id}
                  title={check.message}
                  className={cn(
                    "inline-flex min-h-6 items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                    CHECK_TONE[check.severity],
                  )}
                >
                  {check.label}
                </span>
              ))}
            </div>
            {blockMessage ? (
              <p className="mt-1.5 flex items-start gap-1 text-[11px] font-medium leading-relaxed text-[var(--totd-danger-ink)]">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                {blockMessage}
              </p>
            ) : warnMessages.length > 0 ? (
              <ul className="mt-1.5 space-y-0.5">
                {warnMessages.map((msg) => (
                  <li
                    key={msg}
                    className="text-[11px] font-medium leading-relaxed text-[var(--totd-warm-ink)]"
                  >
                    · {msg}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="mt-2.5 flex gap-1.5">
              <button
                type="button"
                onClick={() => void onCopyComment()}
                className="inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--totd-accent-wash-2)] px-2.5 text-[12px] font-semibold text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)]"
              >
                <Copy className="size-3.5" />
                양식 복사
              </button>
              <button
                type="button"
                disabled={!canRegister}
                onClick={() => void onRegister()}
                className={cn(
                  "inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold transition-colors disabled:opacity-40",
                  severity === "block"
                    ? "bg-[var(--totd-hover)] text-[var(--totd-muted)]"
                    : "bg-[var(--totd-accent)] text-[var(--totd-on-accent)] hover:bg-[var(--totd-blue-press)]",
                )}
              >
                {registering ? "등록 중…" : "등록"}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--totd-muted)]">
              {applicantName.trim()
                ? `양식 첫 줄에 [${applicantName.trim()}] 이름이 들어가요.`
                : "‘근태·연차’ 탭에서 내 이름을 넣으면 양식에 이름이 들어가요."}
            </p>
          </div>
        </div>
      ) : null}

      {/* ── 월·금 추천 대체휴무 */}
      <CompOffRecommendCard recommendations={recommendations} onPick={onSelectDate} />

      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-xl bg-[var(--foreground)] px-3 py-2 text-[12px] font-semibold text-[var(--background)] shadow-lg"
        >
          <Check className="size-3.5" />
          {toast}
        </div>
      ) : null}
    </section>
  );
}
