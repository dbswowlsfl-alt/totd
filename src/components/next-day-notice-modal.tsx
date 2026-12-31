"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  buildWonpilNextDayCopy,
  type NextDayNotice,
} from "@/lib/next-day-notice";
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
  if (form && form !== "other") return "#3DDC97";
  return "#8B95A1";
}

function shiftColorForNotice(
  notice: NextDayNotice,
  colors: ReturnType<typeof getWorkShiftColors>,
): string {
  if (notice.tone === "work" && notice.form) {
    return barColorForForm(notice.form, colors);
  }
  if (notice.tone === "rest") return "#3DDC97";
  if (notice.tone === "partial") return "#F6C945";
  return "#8B95A1";
}

export function NextDayNoticeModal({
  open,
  notice,
  busy,
  onClose,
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

  const copy = useMemo(
    () => (rendered ? buildWonpilNextDayCopy(rendered) : null),
    [rendered],
  );

  const shiftColor = useMemo(() => {
    if (!rendered) return "var(--totd-accent)";
    return shiftColorForNotice(rendered, shiftColors);
  }, [rendered, shiftColors]);

  if (!rendered || !copy) return null;

  const clockInColor = "var(--totd-accent)";
  const clockOutColor = "#F25C9B";

  return (
    <div
      className={cn(
        "fixed inset-0 z-[75] flex items-center justify-center p-5",
        "transition-opacity duration-200 ease-out",
        visible ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <div
        className={cn(
          "absolute inset-0 bg-[#191F28]/40 backdrop-blur-[3px] transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        aria-hidden
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="wonpil-next-day-message"
        className={cn(
          "relative z-[1] w-full max-w-[340px] rounded-[20px] bg-white px-6 py-7 text-center shadow-[0_12px_40px_rgba(0,0,0,0.12)]",
          "transition-all duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
          "dark:bg-[var(--card)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.45)]",
          visible ? "scale-100 opacity-100" : "scale-[0.97] opacity-0",
        )}
      >
        <p className="text-[14px] font-bold tracking-tight text-[#8B95A1] dark:text-[#A3AEB9]">
          앙딱정오브투마로우...
        </p>
        <p className="mt-1 text-[11px] font-medium tabular-nums text-[#B0B8C1]">
          {formatKoreanDateShort(rendered.tomorrowKey)}
        </p>

        <div
          id="wonpil-next-day-message"
          className="mt-6 space-y-4 text-[16px] leading-snug font-bold text-[#6B7684] dark:text-[#A3AEB9]"
        >
          <p>{copy.intro}</p>

          {copy.shiftLabel ? (
            <p
              className="text-[28px] leading-tight font-extrabold tracking-tight"
              style={{ color: shiftColor }}
            >
              {copy.shiftLabel}
            </p>
          ) : null}

          {copy.clockInTime ? (
            <p className="text-[17px] font-extrabold text-[#333D4B] dark:text-[#E5E8EB]">
              <span className="tabular-nums" style={{ color: clockInColor }}>
                {copy.clockInTime}
              </span>{" "}
              출근해서
            </p>
          ) : null}

          {copy.clockOutTime ? (
            <p className="text-[17px] font-extrabold text-[#333D4B] dark:text-[#E5E8EB]">
              <span className="tabular-nums" style={{ color: clockOutColor }}>
                {copy.clockOutTime}
              </span>{" "}
              퇴근이야!
            </p>
          ) : null}

          {copy.middleLine ? (
            <p className="text-[16px] font-bold">{copy.middleLine}</p>
          ) : null}
        </div>

        <Button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="mt-8 h-12 w-full rounded-2xl bg-[#191F28] text-[15px] font-bold text-white hover:bg-[#333D4B] dark:bg-[#F2F4F6] dark:text-[#191F28] dark:hover:bg-white"
        >
          네알겟어요
        </Button>
      </div>
    </div>
  );
}