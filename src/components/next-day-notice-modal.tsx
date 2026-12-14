"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, X } from "lucide-react";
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

  const copy = useMemo(
    () => (rendered ? buildWonpilNextDayCopy(rendered) : null),
    [rendered],
  );

  const shiftColor = useMemo(() => {
    if (!rendered) return "#3182F6";
    return shiftColorForNotice(rendered, shiftColors);
  }, [rendered, shiftColors]);

  if (!rendered || !copy) return null;

  const clockInColor = "#3182F6";
  const clockOutColor = "#F25C9B";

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
        aria-labelledby="wonpil-next-day-message"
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
              <p className="text-[15px] font-extrabold text-[#F25C9B]">
                원필이가 알려줄게 🍓
              </p>
              <p className="mt-1 text-[13px] font-medium text-[#8B95A1]">
                {formatKoreanDateShort(rendered.tomorrowKey)} · 내일 일정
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
            id="wonpil-next-day-message"
            className="mt-5 rounded-[22px] bg-gradient-to-b from-[#FFF8FC] to-[#FFF5F8] px-5 py-6 text-center ring-1 ring-[#FFD6E4]/70 dark:from-[#2A1A22] dark:to-[#22141C] dark:ring-[#5C3048]/40"
          >
            <div className="space-y-3.5 text-[17px] leading-relaxed font-bold text-[#4E5968] dark:text-[#C9CDD2]">
              <p>{copy.intro}</p>

              {copy.shiftLabel ? (
                <p
                  className="text-[30px] leading-tight font-extrabold tracking-tight"
                  style={{ color: shiftColor }}
                >
                  {copy.shiftLabel}
                </p>
              ) : null}

              {copy.clockInTime ? (
                <p className="text-[18px] font-extrabold text-[#333D4B] dark:text-[#E5E8EB]">
                  <span
                    className="tabular-nums"
                    style={{ color: clockInColor }}
                  >
                    {copy.clockInTime}
                  </span>{" "}
                  출근해서
                </p>
              ) : null}

              {copy.clockOutTime ? (
                <p className="text-[18px] font-extrabold text-[#333D4B] dark:text-[#E5E8EB]">
                  <span
                    className="tabular-nums"
                    style={{ color: clockOutColor }}
                  >
                    {copy.clockOutTime}
                  </span>{" "}
                  퇴근이야!
                </p>
              ) : null}

              {copy.middleLine ? (
                <p className="text-[17px] font-bold text-[#6B7684] dark:text-[#A3AEB9]">
                  {copy.middleLine}
                </p>
              ) : null}

              <p className="pt-1 text-[18px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                {copy.closing}{" "}
                <span className="inline-block" aria-hidden>
                  {copy.closingEmoji}
                </span>
              </p>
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
                <CalendarDays className="mr-1.5 size-4 stroke-[2.25]" />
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