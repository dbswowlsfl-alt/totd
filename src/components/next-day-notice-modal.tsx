"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Check, Moon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NextDayNotice } from "@/lib/next-day-notice";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  getWorkShiftColors,
  WORK_SHIFT_COLORS_EVENT,
  type WorkShiftColorKey,
} from "@/lib/work-shift-colors";

type Props = {
  open: boolean;
  notice: NextDayNotice | null;
  busy?: boolean;
  onClose: () => void;
  onGoToTomorrow?: (date: string) => void;
};

function accentForNotice(notice: NextDayNotice): {
  border: string;
  gradient: string;
  badge: string;
  badgeText: string;
  headline: string;
  bar: string;
} {
  switch (notice.tone) {
    case "rest":
      return {
        border: "#039855",
        gradient: "from-[#00A870] via-[#039855] to-[#12B76A]",
        badge: "bg-[#E8F8F0] text-[#027A48] dark:bg-[#123A28] dark:text-[#6CE9A6]",
        badgeText: "내일은 쉬는 날",
        headline: "text-[#027A48] dark:text-[#6CE9A6]",
        bar: "#3DDC97",
      };
    case "partial":
      return {
        border: "#D97706",
        gradient: "from-[#F59E0B] via-[#D97706] to-[#FBBF24]",
        badge: "bg-[#FFF8E8] text-[#9A6700] dark:bg-[#3A2E12] dark:text-[#FCD34D]",
        badgeText: "내일은 짧은 하루",
        headline: "text-[#9A6700] dark:text-[#FCD34D]",
        bar: "#F6C945",
      };
    case "work":
      return {
        border: "#3182F6",
        gradient: "from-[#5B8DEF] via-[#3182F6] to-[#1B64DA]",
        badge: "bg-[#EBF4FF] text-[#1B64DA] dark:bg-[#1A2740] dark:text-[#8EB6FF]",
        badgeText: "내일 근무",
        headline: "text-[#191F28] dark:text-[#F2F4F6]",
        bar: "#5B8DEF",
      };
    default:
      return {
        border: "#8B95A1",
        gradient: "from-[#B0B8C1] via-[#8B95A1] to-[#6B7684]",
        badge: "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#2A303C] dark:text-[#C9CDD2]",
        badgeText: "내일 일정",
        headline: "text-[#4E5968] dark:text-[#C9CDD2]",
        bar: "#8B95A1",
      };
  }
}

function barColorForForm(
  form: NextDayNotice["form"],
  colors: ReturnType<typeof getWorkShiftColors>,
): string {
  const key: WorkShiftColorKey | null =
    form === "day_remote" || form === "day_office"
      ? "work_day"
      : form === "night_remote"
        ? "work_night"
        : form === "night_out"
          ? "work_night_out"
          : form === "exam_day"
            ? "work_exam"
            : null;
  if (key) return colors[key];
  return "#5B8DEF";
}

export function NextDayNoticeModal({
  open,
  notice,
  busy,
  onClose,
  onGoToTomorrow,
}: Props) {
  const [rendered, setRendered] = useState<NextDayNotice | null>(notice);
  const [visible, setVisible] = useState(false);
  const [shiftColors, setShiftColors] = useState(getWorkShiftColors);

  useEffect(() => {
    const sync = () => setShiftColors(getWorkShiftColors());
    window.addEventListener(WORK_SHIFT_COLORS_EVENT, sync);
    return () => window.removeEventListener(WORK_SHIFT_COLORS_EVENT, sync);
  }, []);

  useEffect(() => {
    if (open && notice) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        setRendered(notice);
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    const raf = requestAnimationFrame(() => setVisible(false));
    const timer = window.setTimeout(() => setRendered(null), 220);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [open, notice]);

  useEffect(() => {
    if (open && notice) setRendered(notice);
  }, [notice, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!rendered) return null;

  const accent = accentForNotice(rendered);
  const bar =
    rendered.tone === "work" && rendered.form
      ? barColorForForm(rendered.form, shiftColors)
      : accent.bar;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[75] flex items-center justify-center p-4 transition-all duration-200 ease-out",
        visible
          ? "bg-[#0A1628]/65 opacity-100 backdrop-blur-[4px]"
          : "pointer-events-none bg-black/0 opacity-0 backdrop-blur-0",
      )}
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="내일 안내 닫기"
        onClick={onClose}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="next-day-notice-headline"
        className={cn(
          "relative z-[1] w-full max-w-[404px] overflow-hidden rounded-[28px] border-[3px] bg-white shadow-[0_24px_72px_rgba(49,130,246,0.35)] transition-all duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] dark:bg-[#141820]",
          visible
            ? "translate-y-0 scale-100 opacity-100"
            : "translate-y-3 scale-[0.94] opacity-0",
        )}
        style={{ borderColor: accent.border }}
      >
        <div
          className={cn("h-2 w-full bg-gradient-to-r", accent.gradient)}
          aria-hidden
        />

        <div className="px-6 pt-5 pb-6">
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-black tracking-wide",
                accent.badge,
              )}
            >
              {rendered.tone === "rest" ? (
                <Moon className="size-3.5 stroke-[2.5]" />
              ) : (
                <CalendarDays className="size-3.5 stroke-[2.5]" />
              )}
              {accent.badgeText}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] hover:text-[#191F28] dark:hover:bg-[#2A303C]"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-5 text-center">
            <p className="text-[15px] font-bold tabular-nums text-[#8B95A1]">
              {formatKoreanDateShort(rendered.tomorrowKey)}
            </p>
            <div
              className="mx-auto mt-3 h-1.5 w-14 rounded-full"
              style={{ backgroundColor: bar }}
              aria-hidden
            />
            <p
              id="next-day-notice-headline"
              className={cn(
                "mt-4 text-[26px] leading-[1.35] font-black tracking-tight break-keep sm:text-[30px]",
                accent.headline,
              )}
            >
              {rendered.headline}
            </p>
            {rendered.detail ? (
              <p className="mt-3 text-[14px] leading-snug font-semibold text-[#6B7684] dark:text-[#A3AEB9]">
                {rendered.detail}
              </p>
            ) : null}
          </div>

          <div className="mt-6 flex flex-col gap-2">
            {onGoToTomorrow ? (
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  onGoToTomorrow(rendered.tomorrowKey);
                  onClose();
                }}
                className="h-12 w-full rounded-2xl bg-[#3182F6] text-[15px] font-extrabold text-white shadow-[0_6px_18px_rgba(49,130,246,0.32)] hover:bg-[#1B64DA]"
              >
                <CalendarDays className="mr-1.5 size-4 stroke-[2.5]" />
                내일 일정 보기
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={onClose}
              className="h-11 w-full rounded-2xl bg-[#F2F4F6] text-[14px] font-bold text-[#191F28] hover:bg-[#E5E8EB] dark:bg-[#2A303C] dark:text-[#F2F4F6]"
            >
              <Check className="mr-1.5 size-4 stroke-[3]" />
              확인했어요
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}