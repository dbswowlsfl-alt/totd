"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { fetchEvents } from "@/lib/client-api";
import {
  WORK_FORM_LABEL,
  eventKindToWorkForm,
  nextDateKey,
} from "@/lib/schedule";
import { formatHm, formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  eventCategory,
  type CalendarEvent,
  type CalendarEventKind,
} from "@/lib/types";
import {
  getWorkShiftColors,
  WORK_SHIFT_COLORS_EVENT,
  type WorkShiftColorKey,
} from "@/lib/work-shift-colors";

const DISMISS_KEY = "totd-dday-dismissed";

const LEAVE_OR_HOLIDAY_BG: Partial<Record<CalendarEventKind, string>> = {
  annual_leave: "#F5B942",
  substitute_holiday: "#3EC6E0",
  half_day: "#F6C945",
  quarter_day: "#F6C945",
  substitute_half: "#7DD3E8",
  substitute_quarter: "#7DD3E8",
  holiday: "#C5CDD6",
};

function shiftColorForKind(
  kind: CalendarEventKind,
  colors: ReturnType<typeof getWorkShiftColors>,
): string | null {
  const key: WorkShiftColorKey | null =
    kind === "work_day"
      ? "work_day"
      : kind === "work_night"
        ? "work_night"
        : kind === "work_night_out"
          ? "work_night_out"
          : kind === "work_exam"
            ? "work_exam"
            : null;
  if (key) return colors[key];
  return LEAVE_OR_HOLIDAY_BG[kind] ?? null;
}

type Props = {
  onGoToDate?: (date: string) => void;
};

export function DdayBanner({ onGoToDate }: Props) {
  const [today] = useState(() => todayKeyKst());
  const tomorrow = useMemo(() => nextDateKey(today), [today]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [dismissed, setDismissed] = useState(true);
  const [ready, setReady] = useState(false);
  const [shiftColors, setShiftColors] = useState(getWorkShiftColors);

  useEffect(() => {
    const stored = localStorage.getItem(DISMISS_KEY);
    setDismissed(stored === today);
    setReady(true);
    let cancelled = false;
    fetchEvents(today, tomorrow)
      .then((rows) => {
        if (!cancelled) setEvents(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [today, tomorrow]);

  useEffect(() => {
    const sync = () => setShiftColors(getWorkShiftColors());
    window.addEventListener(WORK_SHIFT_COLORS_EVENT, sync);
    return () => window.removeEventListener(WORK_SHIFT_COLORS_EVENT, sync);
  }, []);

  const tomorrowWork = useMemo(
    () =>
      events.find(
        (e) =>
          e.date === tomorrow &&
          (e.kind === "work_day" ||
            e.kind === "work_night" ||
            e.kind === "work_night_out" ||
            e.kind === "work_exam" ||
            e.kind === "annual_leave" ||
            e.kind === "substitute_holiday" ||
            e.kind === "half_day" ||
            e.kind === "quarter_day" ||
            e.kind === "substitute_half" ||
            e.kind === "substitute_quarter" ||
            e.kind === "holiday"),
      ),
    [events, tomorrow],
  );

  const todayPersonal = useMemo(
    () =>
      events
        .filter((e) => e.date === today && eventCategory(e.kind) === "personal")
        .sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""))
        .slice(0, 1),
    [events, today],
  );

  const tomorrowLabel = useMemo(() => {
    if (!tomorrowWork) return null;
    const form = eventKindToWorkForm(tomorrowWork.kind, tomorrow);
    const base = form
      ? WORK_FORM_LABEL[form]
      : EVENT_KIND_LABEL[tomorrowWork.kind];
    const slot =
      tomorrowWork.leaveSlot === "am"
        ? " · 오전"
        : tomorrowWork.leaveSlot === "pm"
          ? " · 오후"
          : "";
    return `${base}${slot}`;
  }, [tomorrowWork, tomorrow]);

  const barColor = tomorrowWork
    ? (shiftColorForKind(tomorrowWork.kind, shiftColors) ?? "#8B95A1")
    : null;

  const hasContent = Boolean(tomorrowWork || todayPersonal.length > 0);
  if (!ready || dismissed || !hasContent) return null;

  return (
    <div className="mx-5 mb-2 space-y-1.5">
      {tomorrowWork && tomorrowLabel ? (
        <div className="flex items-stretch gap-1">
          <button
            type="button"
            onClick={() => onGoToDate?.(tomorrow)}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl bg-[var(--totd-gray-50)] px-3 py-2.5 text-left ring-1 ring-[var(--totd-border)]/60 transition-colors hover:bg-[var(--totd-gray-100)] active:scale-[0.99]"
          >
            <span
              className="h-8 w-1 shrink-0 rounded-full"
              style={{ backgroundColor: barColor ?? undefined }}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold tracking-wide text-[#8B95A1]">
                내일 · {formatKoreanDateShort(tomorrow)}
              </p>
              <p className="truncate text-[14px] font-bold leading-snug text-[#191F28]">
                {tomorrowLabel}
              </p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-[#B0B8C1]" aria-hidden />
          </button>
          <button
            type="button"
            className="grid w-9 shrink-0 place-items-center self-stretch rounded-2xl bg-[var(--totd-gray-50)] text-[#B0B8C1] ring-1 ring-[var(--totd-border)]/60 hover:bg-[var(--totd-gray-100)] hover:text-[#4E5968]"
            aria-label="내일 안내 숨기기"
            onClick={() => {
              localStorage.setItem(DISMISS_KEY, today);
              setDismissed(true);
            }}
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      {todayPersonal.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onGoToDate?.(today)}
          className="flex w-full items-center gap-2 rounded-xl px-1 py-1 text-left text-[12px] text-[#6B7684] hover:text-[var(--totd-accent)]"
        >
          <span className="font-semibold text-[#8B95A1]">오늘</span>
          <span className="min-w-0 truncate">
            {p.startTime ? `${formatHm(p.startTime)} ` : ""}
            {p.title || "개인 일정"}
          </span>
        </button>
      ))}
    </div>
  );
}