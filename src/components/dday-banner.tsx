"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { fetchEvents } from "@/lib/client-api";
import {
  WORK_FORM_LABEL,
  eventKindToWorkForm,
  nextDateKey,
} from "@/lib/schedule";
import { formatHm, todayKeyKst } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  eventCategory,
  type CalendarEvent,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "totd-dday-dismissed";

type Props = {
  onGoToDate?: (date: string) => void;
};

export function DdayBanner({ onGoToDate }: Props) {
  const [today] = useState(() => todayKeyKst());
  const tomorrow = useMemo(() => nextDateKey(today), [today]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [dismissed, setDismissed] = useState(true);
  const [ready, setReady] = useState(false);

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

  const lines = useMemo(() => {
    const items: { key: string; text: string; tone: "work" | "personal" }[] =
      [];

    const tomorrowWork = events.find(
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
    );
    if (tomorrowWork) {
      const form = eventKindToWorkForm(tomorrowWork.kind, tomorrow);
      const label = form
        ? WORK_FORM_LABEL[form]
        : EVENT_KIND_LABEL[tomorrowWork.kind];
      const slot =
        tomorrowWork.leaveSlot === "am"
          ? " · 오전"
          : tomorrowWork.leaveSlot === "pm"
            ? " · 오후"
            : "";
      items.push({
        key: "tomorrow-work",
        text: `내일 ${label}${slot}`,
        tone: "work",
      });
    }

    const todayPersonal = events
      .filter((e) => e.date === today && eventCategory(e.kind) === "personal")
      .sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));
    for (const p of todayPersonal.slice(0, 2)) {
      items.push({
        key: p.id,
        text: `오늘 ${p.startTime ? `${formatHm(p.startTime)} ` : ""}${p.title || "개인 일정"}`,
        tone: "personal",
      });
    }

    return items;
  }, [events, today, tomorrow]);

  if (!ready || dismissed || lines.length === 0) return null;

  return (
    <div className="mx-2 mb-1 rounded-2xl bg-[#F2F8FF] px-3.5 py-2.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[11px] font-bold tracking-wide text-[#3182F6]">
            D-day
          </p>
          {lines.map((line) => (
            <button
              key={line.key}
              type="button"
              onClick={() => {
                if (line.key === "tomorrow-work") onGoToDate?.(tomorrow);
                else onGoToDate?.(today);
              }}
              className={cn(
                "block w-full text-left text-[13px] font-semibold",
                line.tone === "work" ? "text-[#191F28]" : "text-[#4E5968]",
              )}
            >
              {line.text}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="shrink-0 rounded-lg p-1 text-[#B0B8C1] hover:bg-white hover:text-[#191F28]"
          aria-label="오늘 하루 접어두기"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, today);
            setDismissed(true);
          }}
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
