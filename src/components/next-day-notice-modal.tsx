"use client";

import { useEffect, useMemo, useState } from "react";
import { Briefcase, CalendarDays, Check, Moon, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NextDayNotice } from "@/lib/next-day-notice";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  getWorkShiftColors,
  WORK_SHIFT_COLORS_EVENT,
  WORK_SHIFT_COLOR_LABEL,
  type WorkShiftColorKey,
} from "@/lib/work-shift-colors";
import type { WorkForm } from "@/lib/types";

type Props = {
  open: boolean;
  notice: NextDayNotice | null;
  busy?: boolean;
  onClose: () => void;
  onGoToTomorrow?: (date: string) => void;
};

function toneStyle(notice: NextDayNotice): {
  chip: string;
  chipText: string;
  surface: string;
  ring: string;
  iconWrap: string;
  icon: string;
} {
  switch (notice.tone) {
    case "rest":
      return {
        chip: "bg-[#E8F8F0] text-[#027A48] dark:bg-[#123A28] dark:text-[#6CE9A6]",
        chipText: "쉬는 날",
        surface: "bg-[#F0FAF6] dark:bg-[#152218]",
        ring: "ring-[#D1F0E0]/80 dark:ring-[#1E3D2E]",
        iconWrap: "bg-[#D1F0E0] text-[#027A48] dark:bg-[#1E3D2E] dark:text-[#6CE9A6]",
        icon: "moon",
      };
    case "partial":
      return {
        chip: "bg-[#FFF4E5] text-[#B45309] dark:bg-[#3A2A14] dark:text-[#FCD34D]",
        chipText: "짧은 하루",
        surface: "bg-[#FFFAF2] dark:bg-[#2A2214]",
        ring: "ring-[#FFE4B8]/90 dark:ring-[#4A3818]",
        iconWrap: "bg-[#FFE4B8] text-[#B45309] dark:bg-[#4A3818] dark:text-[#FCD34D]",
        icon: "sparkles",
      };
    case "work":
      return {
        chip: "bg-[#E8F3FF] text-[#1B64DA] dark:bg-[#1A2740] dark:text-[#8EB6FF]",
        chipText: "근무",
        surface: "bg-[#F2F8FF] dark:bg-[#151D2E]",
        ring: "ring-[#D4E7FF]/90 dark:ring-[#243552]",
        iconWrap: "bg-[#D4E7FF] text-[#1B64DA] dark:bg-[#243552] dark:text-[#8EB6FF]",
        icon: "briefcase",
      };
    default:
      return {
        chip: "bg-[#F2F4F6] text-[#4E5968] dark:bg-[#2A303C] dark:text-[#C9CDD2]",
        chipText: "일정",
        surface: "bg-[#F9FAFB] dark:bg-[#1C1F24]",
        ring: "ring-[#E5E8EB] dark:ring-[#343A44]",
        iconWrap: "bg-[#E5E8EB] text-[#4E5968] dark:bg-[#343A44] dark:text-[#C9CDD2]",
        icon: "calendar",
      };
  }
}

function shiftLabelForForm(form: WorkForm | null): string | null {
  if (!form) return null;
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
  return key ? WORK_SHIFT_COLOR_LABEL[key] : null;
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
  return "#3182F6";
}

function ToneIcon({ kind, className }: { kind: string; className?: string }) {
  if (kind === "moon") return <Moon className={className} />;
  if (kind === "sparkles") return <Sparkles className={className} />;
  if (kind === "briefcase") return <Briefcase className={className} />;
  return <CalendarDays className={className} />;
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

  const accent = useMemo(
    () => (rendered ? toneStyle(rendered) : null),
    [rendered],
  );

  const shiftBar = useMemo(() => {
    if (!rendered || !accent) return "#3182F6";
    if (rendered.tone === "work" && rendered.form) {
      return barColorForForm(rendered.form, shiftColors);
    }
    if (rendered.tone === "rest") return shiftColors.work_day;
    if (rendered.tone === "partial") return "#F6C945";
    return "#8B95A1";
  }, [rendered, accent, shiftColors]);

  if (!rendered || !accent) return null;

  const workShiftLabel = shiftLabelForForm(rendered.form);

  return (
    <div
      className={cn(
        "fixed inset-0 z-[75] flex items-end justify-center p-4 pb-8 sm:items-center sm:pb-4",
        "transition-all duration-220 ease-out",
        visible ? "pointer-events-auto" : "pointer-events-none",
      )}
    >
      <button
        type="button"
        className={cn(
          "absolute inset-0 transition-colors duration-220",
          visible ? "bg-[#191F28]/45 backdrop-blur-[6px]" : "bg-transparent",
        )}
        aria-label="내일 안내 닫기"
        onClick={onClose}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="next-day-notice-headline"
        className={cn(
          "relative z-[1] w-full max-w-[400px] overflow-hidden rounded-[24px] bg-white shadow-[0_16px_48px_rgba(0,0,0,0.14)]",
          "transition-all duration-220 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
          "dark:bg-[#1B1F26]",
          visible
            ? "translate-y-0 opacity-100 sm:scale-100"
            : "translate-y-6 opacity-0 sm:translate-y-2 sm:scale-[0.98]",
        )}
      >
        <div className="px-6 pt-6 pb-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[15px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                퇴근했어요
              </p>
              <p className="mt-1 text-[13px] font-medium leading-snug text-[#8B95A1]">
                내일 일정을 미리 확인해 보세요
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="grid size-9 shrink-0 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#F2F4F6] hover:text-[#4E5968] dark:hover:bg-[#2A303C] dark:hover:text-[#E5E8EB]"
            >
              <X className="size-[18px]" />
            </button>
          </div>

          <div
            className={cn(
              "mt-5 rounded-[20px] p-4 ring-1 ring-inset",
              accent.surface,
              accent.ring,
              rendered.tone === "work" ? "border-l-4" : "",
            )}
            style={
              rendered.tone === "work"
                ? { borderLeftColor: shiftBar }
                : undefined
            }
          >
            <div className="flex items-start gap-3.5">
              <div
                className={cn(
                  "grid size-11 shrink-0 place-items-center rounded-2xl",
                  accent.iconWrap,
                )}
              >
                <ToneIcon
                  kind={accent.icon}
                  className="size-5 stroke-[2.25]"
                />
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold tabular-nums text-[#6B7684] dark:text-[#A3AEB9]">
                    내일 · {formatKoreanDateShort(rendered.tomorrowKey)}
                  </span>
                  <span
                    className={cn(
                      "inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold tracking-tight",
                      accent.chip,
                    )}
                  >
                    {accent.chipText}
                  </span>
                </div>
                <p
                  id="next-day-notice-headline"
                  className="mt-2 text-[24px] leading-[1.32] font-extrabold tracking-tight break-keep text-[#191F28] dark:text-[#F2F4F6] sm:text-[26px]"
                >
                  {rendered.headline}
                </p>
                {rendered.detail ? (
                  <p className="mt-2 text-[14px] leading-relaxed font-medium text-[#6B7684] dark:text-[#A3AEB9]">
                    {rendered.detail}
                  </p>
                ) : null}
                {workShiftLabel ? (
                  <span
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white/90 px-2.5 py-1 text-[12px] font-bold text-[#191F28] dark:bg-[#141820]/80 dark:text-[#E5E8EB]"
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: shiftBar }}
                      aria-hidden
                    />
                    {workShiftLabel}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2.5">
            {onGoToTomorrow ? (
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  onGoToTomorrow(rendered.tomorrowKey);
                  onClose();
                }}
                className="h-[52px] w-full rounded-2xl bg-[#3182F6] text-[16px] font-bold text-white hover:bg-[#1B64DA] active:scale-[0.99]"
              >
                내일 일정 보기
              </Button>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl text-[15px] font-semibold text-[#6B7684] transition-colors hover:bg-[#F2F4F6] hover:text-[#191F28] disabled:opacity-40 dark:text-[#A3AEB9] dark:hover:bg-[#2A303C] dark:hover:text-[#F2F4F6]"
            >
              <Check className="size-4 stroke-[2.5]" />
              확인했어요
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}