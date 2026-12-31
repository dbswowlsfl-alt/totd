"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Copy, X } from "lucide-react";
import { CompOffRecommendCard } from "@/components/calendar/comp-off-recommend-card";
import {
  evaluateLeaveRequest,
  leaveRequestBlockMessage,
  listUnusedEarnedShiftsForKind,
  overallLeaveSeverity,
  type CompOffRecommendation,
  type CompOffRuleSeverity,
  type EarnedCompOffSource,
  type LeaveRequestKind,
} from "@/lib/comp-off-rules";
import { getKoreanHoliday } from "@/lib/korean-holidays";
import {
  buildLeaveComment,
  copyTextToClipboard,
  leaveCommentKindFromWorkForm,
} from "@/lib/leave-comment-template";
import { needsLeaveSlot, workFormToEventKind } from "@/lib/schedule";
import { formatHm, formatKoreanDateShort } from "@/lib/time";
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

type LeaveFormChoice =
  | "annual"
  | "half"
  | "sub_full"
  | "sub_half"
  | "sub_quarter";

const LEAVE_FORM_CHOICES: { id: LeaveFormChoice; label: string }[] = [
  { id: "annual", label: "연차" },
  { id: "half", label: "반차" },
  { id: "sub_full", label: "대휴(8H)" },
  { id: "sub_half", label: "대반(4H)" },
  { id: "sub_quarter", label: "대반반(2H)" },
];

/** 근무 1클릭 칩 — 클릭하면 그날 근무를 바꾸고, 활성 칩을 다시 누르면 지운다 */
const WORK_CHIPS: { kind: CalendarEventKind; label: string }[] = [
  { kind: "work_day", label: "일근" },
  { kind: "work_night", label: "야근" },
  { kind: "work_exam", label: "시험일" },
  { kind: "holiday", label: "휴무" },
];

const WORK_CHIP_KINDS = new Set<CalendarEventKind>(
  WORK_CHIPS.map((chip) => chip.kind),
);

const SEVERITY_TEXT: Record<Exclude<CompOffRuleSeverity, "ok">, string> = {
  warn: "text-[var(--totd-danger-ink)]",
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
  /** 근무 칩 1클릭 — 같은 근무면 지우고, 다른 근무면 바꿔 등록한다 */
  onToggleWorkShift: (input: {
    date: string;
    kind: CalendarEventKind;
  }) => Promise<boolean>;
  /** 대휴(8H)·대반(4H)·대반반(2H) 칩을 고른 동안에만 달력에 추천 점을 보여준다 */
  onCompOffPickChange?: (picked: boolean) => void;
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
  const slot =
    event.leaveSlot === "am" ? " 오전" : event.leaveSlot === "pm" ? " 오후" : "";
  const time = event.startTime ? `${formatHm(event.startTime)} ` : "";
  return `${time}${titled}${slot}`;
}

function isSyntheticEvent(id: string): boolean {
  return id.startsWith("exam-program:") || id.startsWith("exam-night-out:");
}

function sourceWorkName(source: EarnedCompOffSource): string {
  if (source.kind === "work_exam") return "시험일";
  if (source.kind === "work_night") {
    return source.fridayNightHalf ? "금 야근" : "야근";
  }
  return "일근";
}

function sourceOptionLabel(source: EarnedCompOffSource): string {
  return `${source.workLabel} · ${sourceWorkName(source)} · ${source.hours}H`;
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
  onToggleWorkShift,
  onCompOffPickChange,
}: Props) {
  const [leaveForm, setLeaveForm] = useState<LeaveFormChoice>("annual");
  const [leaveSlot, setLeaveSlot] = useState<LeaveSlot | null>(null);
  const [sourceDay, setSourceDay] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [stampOpen, setStampOpen] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const [prevSelected, setPrevSelected] = useState<string | null>(selected);

  // 날짜가 바뀌면 선택 상태를 초기화한다. 대휴 칩을 이미 고른 상태에서 추천일로
  // 이동하면 그 추천 풀(8H·4H·2H)로 맞추고, 칩을 고르지 않았으면 건드리지 않는다.
  if (prevSelected !== selected) {
    setPrevSelected(selected);
    setLeaveSlot(null);
    setSourceDay("");
    const rec = recommendations.find((r) => r.date === selected);
    if (rec && leaveForm.startsWith("sub_")) {
      setLeaveForm(formForPool(rec.pool));
    }
  }

  useEffect(() => {
    return () => {
      if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const requestKind = requestKindFor(leaveForm);
  const isSubstitute = leaveForm.startsWith("sub_");
  const slotNeeded = needsLeaveSlot(leaveForm as WorkForm);

  useEffect(() => {
    onCompOffPickChange?.(isSubstitute);
  }, [isSubstitute, onCompOffPickChange]);

  useEffect(() => {
    return () => onCompOffPickChange?.(false);
  }, [onCompOffPickChange]);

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

  /** 가장 먼저 생긴(오래된) 미사용 원근무일을 자동 선택, 드롭다운으로 바꿀 수 있다 */
  const bestSource = sources[0] ?? null;
  const effectiveSourceDay = sources.some((s) => s.workDate === sourceDay)
    ? sourceDay
    : (bestSource?.workDate ?? "");

  const holiday = selected ? getKoreanHoliday(selected) : null;

  const activeWorkKind =
    selectedEvents.find((event) => WORK_CHIP_KINDS.has(event.kind))?.kind ??
    null;
  const isNightOutAuto = selectedEvents.some(
    (event) => event.kind === "work_night_out",
  );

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

  function pickRecommendation(date: string) {
    const rec = recommendations.find((r) => r.date === date);
    if (rec) {
      setLeaveSlot(null);
      setSourceDay("");
      setLeaveForm(formForPool(rec.pool));
    }
    onSelectDate(date);
  }

  return (
    <section className="relative flex flex-col gap-3 p-4">
      {/* ── 연속 입력(도장) — 기본 접힘, 한 달 몰아찍기용 옵션 */}
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setStampOpen((prev) => !prev)}
            aria-expanded={stampOpen}
            className="inline-flex min-h-7 items-center gap-1 rounded-lg px-1 text-[11px] font-medium text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
          >
            <ChevronRight
              className={cn(
                "size-3 shrink-0 transition-transform",
                stampOpen && "rotate-90",
              )}
            />
            연속 입력
            {stampTool ? (
              <span className="text-[11px] font-semibold text-[var(--totd-accent)]">
                켜짐
              </span>
            ) : null}
          </button>
          {stampTool ? (
            <button
              type="button"
              onClick={() => onStampToolChange(null)}
              className="inline-flex min-h-7 items-center rounded-lg px-1 text-[11px] font-medium text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
            >
              해제
            </button>
          ) : null}
        </div>
        {stampOpen ? (
          <div
            role="group"
            aria-label="도장 선택"
            className="grid grid-cols-3 gap-1"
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
                    "inline-flex min-h-7 items-center justify-center whitespace-nowrap rounded-lg px-1 text-[11px] transition-colors",
                    active
                      ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                      : "bg-[var(--totd-hover)] font-medium text-[var(--totd-muted)] hover:text-[var(--foreground)]",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* ── 선택한 날짜 카드 — 헤더 · 근무 · 휴무 신청 */}
      {selected ? (
        <div className="flex flex-col gap-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="shrink-0 text-[14px] font-semibold tracking-[-0.01em] tabular-nums text-[var(--foreground)]">
              {formatKoreanDateShort(selected)}
            </h3>
            {holiday ? (
              <span
                title={holiday.name}
                className="min-w-0 truncate rounded bg-[var(--totd-danger-soft)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--totd-danger-ink)]"
              >
                {holiday.name}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => onWeekView(selected)}
              className="ml-auto inline-flex min-h-7 shrink-0 items-center rounded-lg px-1.5 text-[11px] font-medium text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-wash-2)]"
            >
              주간 보기
            </button>
          </div>

          {/* 이 날 이미 등록된 근무·휴무 — 작은 한 줄 토큰 + 삭제 */}
          {selectedEvents.length > 0 ? (
            <ul className="flex flex-wrap gap-1">
              {selectedEvents.map((event) => (
                <li
                  key={event.id}
                  title={
                    event.sourceDay
                      ? `${eventSummary(event)} · 근무일 ${event.sourceDay}`
                      : eventSummary(event)
                  }
                  className="inline-flex min-h-6 min-w-0 items-center gap-1 rounded-md bg-[var(--totd-hover)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--foreground)]"
                >
                  <span className="max-w-[150px] truncate">
                    {eventSummary(event)}
                  </span>
                  {event.sourceDay ? (
                    <span className="shrink-0 text-[var(--totd-muted)]">
                      ↔ {event.sourceDay.slice(5).replace("-", ".")}
                    </span>
                  ) : null}
                  {isSyntheticEvent(event.id) ? null : (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${eventSummary(event)} 삭제`}
                      onClick={() => onDeleteEvent(event.id)}
                      className="grid size-5 shrink-0 place-items-center rounded text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-danger-soft)] hover:text-[var(--totd-danger-ink)] disabled:opacity-40"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}

          {/* 2. 근무 — 1클릭 토글 칩 */}
          <div className="space-y-1.5">
            <p className="px-0.5 text-[11px] font-semibold text-[var(--totd-muted)]">
              근무
            </p>
            <div
              role="group"
              aria-label="근무 선택"
              className="flex flex-wrap gap-1"
            >
              {WORK_CHIPS.map((chip) => {
                const active = activeWorkKind === chip.kind;
                return (
                  <button
                    key={chip.kind}
                    type="button"
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() =>
                      void onToggleWorkShift({
                        date: selected,
                        kind: chip.kind,
                      })
                    }
                    className={cn(
                      "inline-flex h-8 min-w-0 flex-1 basis-12 items-center justify-center whitespace-nowrap rounded-lg px-2 text-[12px] transition-colors disabled:opacity-40",
                      active
                        ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                        : "bg-[var(--totd-hover)] font-medium text-[var(--foreground)] hover:bg-[var(--totd-accent-wash-2)]",
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
            {isNightOutAuto && activeWorkKind == null ? (
              <p className="px-0.5 text-[11px] font-medium text-[var(--totd-muted)]">
                야출 — 전날 야근으로 자동 등록
              </p>
            ) : null}
          </div>

          {/* 3. 휴무 신청 — 1클릭 칩 + 자동 원근무일 + 규정 1줄 + 등록/양식 복사 */}
          <div className="space-y-1.5">
            <p className="px-0.5 text-[11px] font-semibold text-[var(--totd-muted)]">
              휴무 신청
            </p>
            <div
              role="group"
              aria-label="휴무 종류"
              className="flex flex-wrap gap-1"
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
                      "inline-flex h-8 min-w-0 items-center justify-center whitespace-nowrap rounded-lg px-2 text-[12px] transition-colors",
                      active
                        ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                        : "bg-[var(--totd-hover)] font-medium text-[var(--foreground)] hover:bg-[var(--totd-accent-wash-2)]",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {slotNeeded ? (
              <div className="flex items-center gap-1">
                <span className="px-0.5 text-[11px] font-medium text-[var(--totd-muted)]">
                  시간
                </span>
                {(["am", "pm"] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={leaveSlot === slot}
                    onClick={() => setLeaveSlot(slot)}
                    className={cn(
                      "inline-flex h-7 items-center rounded-lg px-2.5 text-[11px] transition-colors",
                      leaveSlot === slot
                        ? "bg-[var(--totd-accent)] font-semibold text-[var(--totd-on-accent)]"
                        : "bg-[var(--totd-hover)] font-medium text-[var(--totd-muted)] hover:text-[var(--foreground)]",
                    )}
                  >
                    {slot === "am" ? "오전" : "오후"}
                  </button>
                ))}
              </div>
            ) : null}

            {isSubstitute ? (
              sources.length === 0 ? (
                <p className="px-0.5 text-[11px] font-medium text-[var(--totd-danger-ink)]">
                  연결할 원근무일이 없어요
                </p>
              ) : sources.length === 1 ? (
                <p className="truncate px-0.5 text-[11px] font-medium text-[var(--totd-muted)]">
                  원근무일{" "}
                  <span className="font-semibold text-[var(--foreground)]">
                    {sourceOptionLabel(sources[0]!)}
                  </span>
                </p>
              ) : (
                <label className="flex min-w-0 items-center gap-1.5 px-0.5 text-[11px] font-medium text-[var(--totd-muted)]">
                  <span className="shrink-0">원근무일</span>
                  <select
                    value={effectiveSourceDay}
                    onChange={(event) => setSourceDay(event.target.value)}
                    aria-label="원근무일 선택"
                    className="h-7 min-w-0 flex-1 rounded-lg bg-[var(--totd-hover)] px-1.5 text-[11px] font-medium text-[var(--foreground)] outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--totd-accent)]"
                  >
                    {sources.map((source) => (
                      <option
                        key={`${source.workDate}-${source.pool}`}
                        value={source.workDate}
                      >
                        {sourceOptionLabel(source)}
                      </option>
                    ))}
                  </select>
                </label>
              )
            ) : null}

            {issues.length === 0 ? (
              <p className="flex items-center gap-1.5 px-0.5 text-[11px] font-medium text-[var(--totd-good-ink)]">
                <span className="size-1 shrink-0 rounded-full bg-current" />
                규정 5항목 통과
              </p>
            ) : (
              <ul className="space-y-0.5">
                {issues.map((check) => (
                  <li
                    key={check.id}
                    className={cn(
                      "rounded-lg bg-[var(--totd-danger-soft)] px-1.5 py-1 text-[12px] font-medium leading-snug",
                      SEVERITY_TEXT[check.severity],
                    )}
                  >
                    · {check.message}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => void onCopyComment()}
                className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--totd-accent-wash-2)] px-2 text-[12px] font-semibold text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-soft)]"
              >
                <Copy className="size-3.5" />
                양식 복사
              </button>
              <button
                type="button"
                disabled={!canRegister}
                onClick={() => void onRegister()}
                className={cn(
                  "inline-flex min-h-8 flex-1 items-center justify-center rounded-lg px-2 text-[12px] font-semibold transition-colors disabled:cursor-not-allowed disabled:bg-[var(--totd-hover)] disabled:text-[var(--totd-muted)]",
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

      {/* ── 4. 월·금 추천 대체휴무 — 평평한 3줄 목록 */}
      <CompOffRecommendCard
        recommendations={recommendations}
        onPick={pickRecommendation}
      />

      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-[var(--foreground)] px-3 py-2 text-[12px] font-semibold text-[var(--background)]"
        >
          <Check className="size-3.5" />
          {toast}
        </div>
      ) : null}
    </section>
  );
}
