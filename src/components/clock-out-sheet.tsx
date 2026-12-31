"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarArrowUp,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { nextDateKey } from "@/lib/schedule";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

type Step = "menu" | "pick_date";

type Props = {
  open: boolean;
  dayDate: string;
  openCount: number;
  busy: boolean;
  onClose: () => void;
  onClockOut: (opts: {
    rollover?: boolean;
    rolloverTo?: string;
    completeOpen?: boolean;
  }) => void;
};

function shortMd(dateKey: string): string {
  return `${Number(dateKey.slice(5, 7))}.${Number(dateKey.slice(8, 10))}`;
}

function weekdayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return "";
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
}

function shiftMonth(
  cursor: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  const dt = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
}

export function ClockOutSheet({
  open,
  dayDate,
  openCount,
  busy,
  onClose,
  onClockOut,
}: Props) {
  const tomorrow = useMemo(() => nextDateKey(dayDate), [dayDate]);
  const [step, setStep] = useState<Step>("menu");
  const [pickedDate, setPickedDate] = useState(tomorrow);
  const [cursor, setCursor] = useState(() => {
    const [y, m] = tomorrow.split("-").map(Number);
    return { year: y!, month: m! - 1 };
  });

  useEffect(() => {
    if (!open) return;
    setStep("menu");
    setPickedDate(tomorrow);
    const [y, m] = tomorrow.split("-").map(Number);
    if (y && m) setCursor({ year: y, month: m - 1 });
  }, [open, tomorrow]);

  const cells = useMemo(() => {
    const firstWeekday = new Date(
      Date.UTC(cursor.year, cursor.month, 1),
    ).getUTCDay();
    const lastDay = new Date(
      Date.UTC(cursor.year, cursor.month + 1, 0),
    ).getUTCDate();
    const monthStr = String(cursor.month + 1).padStart(2, "0");
    const blanks = Array.from(
      { length: firstWeekday },
      () => null as string | null,
    );
    const dates = Array.from(
      { length: lastDay },
      (_, idx) => `${cursor.year}-${monthStr}-${String(idx + 1).padStart(2, "0")}`,
    );
    return [...blanks, ...dates];
  }, [cursor]);

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#191F28]/35 p-4">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="닫기"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="퇴근하기"
        className="relative z-[1] w-full max-w-[420px] overflow-hidden rounded-[24px] bg-white px-5 py-4 shadow-[0_16px_48px_rgba(25,31,40,0.22)] ring-1 ring-black/[0.06]"
      >
        {step === "menu" ? (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[16px] font-extrabold text-[#191F28]">
                  미완료 할 일이 {openCount}건 남아 있어요
                </p>
                <p className="mt-0.5 text-[12px] text-[#8B95A1]">
                  어떻게 처리하고 퇴근할까요?
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-[#8B95A1]"
                onClick={onClose}
                aria-label="닫기"
              >
                <X />
              </Button>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep("pick_date")}
                className="flex w-full items-center gap-3 rounded-2xl bg-[var(--totd-accent)] px-4 py-3.5 text-left text-white transition-colors hover:bg-[var(--totd-blue-press)] active:scale-[0.99] disabled:opacity-40"
              >
                <CalendarArrowUp className="size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold">넘기고 퇴근</p>
                  <p className="text-[11px] text-white/80">
                    내일 또는 원하는 날짜로 옮겨요
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 opacity-80" />
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => onClockOut({ completeOpen: true })}
                className="flex w-full items-center gap-3 rounded-2xl bg-[#E8F8F0] px-4 py-3 text-left text-[#027A48] transition-colors hover:bg-[#D5F2E3] active:scale-[0.99] disabled:opacity-40"
              >
                <CheckCheck className="size-5 shrink-0 text-[#03B26C]" />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold">완료 처리하고 퇴근</p>
                  <p className="text-[11px] text-[#039855]">
                    남은 {openCount}건을 모두 완료로 체크해요
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => onClockOut({ rollover: false })}
                className="flex w-full items-center gap-3 rounded-2xl bg-[var(--totd-gray-50)] px-4 py-3 text-left text-[#4E5968] transition-colors hover:bg-[var(--totd-gray-100)] active:scale-[0.99] disabled:opacity-40"
              >
                <LogOut className="size-4 shrink-0 text-[#8B95A1]" />
                <span className="text-[13px] font-semibold">
                  그대로 두고 퇴근
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep("menu")}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#8B95A1] hover:text-[#191F28]"
              >
                <ArrowLeft className="size-3.5" />
                뒤로
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-[#8B95A1]"
                onClick={onClose}
                aria-label="닫기"
              >
                <X />
              </Button>
            </div>

            <div>
              <p className="text-[17px] font-extrabold text-[#191F28]">
                언제로 넘길까요?
              </p>
              <p className="mt-0.5 text-[12px] text-[#8B95A1]">
                미완료 {openCount}건을 고른 날짜로 옮기고 퇴근해요
              </p>
            </div>

            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                onClockOut({ rollover: true, rolloverTo: tomorrow })
              }
              className="h-11 w-full rounded-2xl bg-[var(--totd-accent)] text-[14px] font-bold text-white hover:bg-[var(--totd-blue-press)]"
            >
              내일로 ({shortMd(tomorrow)} {weekdayLabel(tomorrow)}) 바로 넘기기
            </Button>

            {/* 작은 날짜 선택 미니 캘린더 */}
            <div className="rounded-2xl bg-[var(--totd-gray-50)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setCursor((c) => shiftMonth(c, -1))}
                  className="grid size-7 place-items-center rounded-lg text-[#8B95A1] hover:bg-white hover:text-[#191F28]"
                  aria-label="이전 달"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <span className="text-[12px] font-bold text-[#191F28]">
                  {cursor.year}년 {cursor.month + 1}월
                </span>
                <button
                  type="button"
                  onClick={() => setCursor((c) => shiftMonth(c, 1))}
                  className="grid size-7 place-items-center rounded-lg text-[#8B95A1] hover:bg-white hover:text-[#191F28]"
                  aria-label="다음 달"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-[#8B95A1]">
                {WEEKDAYS.map((w, idx) => (
                  <div
                    key={w}
                    className={cn(
                      "py-0.5",
                      idx === 0 && "text-[#F04452] dark:text-[#FF6B78]",
                      idx === 6 && "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]",
                    )}
                  >
                    {w}
                  </div>
                ))}
              </div>

              <div className="mt-0.5 grid grid-cols-7 gap-1">
                {cells.map((date, idx) => {
                  if (!date) {
                    return <div key={`b-${idx}`} className="h-7" />;
                  }
                  const disabled = date <= dayDate;
                  const isSelected = date === pickedDate;
                  const isToday = date === dayDate;
                  const col = idx % 7;
                  const isSun = col === 0;
                  const isSat = col === 6;
                  return (
                    <button
                      key={date}
                      type="button"
                      disabled={disabled}
                      onClick={() => setPickedDate(date)}
                      className={cn(
                        "flex h-7 items-center justify-center rounded-lg text-[11px] font-semibold tabular-nums transition-colors",
                        isSelected
                          ? "bg-[var(--totd-accent)] font-bold text-white"
                          : disabled
                            ? isToday
                              ? cn(
                                  "bg-white/70 ring-1 ring-[#D1D6DB]",
                                  isSun
                                    ? "text-[#F04452]/50 dark:text-[#FF6B78]/50"
                                    : isSat
                                      ? "text-[var(--totd-accent)]/50 dark:text-[var(--totd-accent-light)]/50"
                                      : "text-[#B0B8C1]",
                                )
                              : isSun
                                ? "text-[#F04452]/35 dark:text-[#FF6B78]/35"
                                : isSat
                                  ? "text-[var(--totd-accent)]/35 dark:text-[var(--totd-accent-light)]/35"
                                  : "text-[#D1D6DB]"
                            : cn(
                                "bg-white hover:bg-[var(--totd-soft)]",
                                isSun
                                  ? "text-[#F04452] dark:text-[#FF6B78]"
                                  : isSat
                                    ? "text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]"
                                    : "text-[#191F28] hover:text-[var(--totd-accent)]",
                              ),
                      )}
                    >
                      {Number(date.slice(8))}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-1.5">
              <Button
                type="button"
                disabled={busy || pickedDate <= dayDate}
                onClick={() =>
                  onClockOut({ rollover: true, rolloverTo: pickedDate })
                }
                className="h-11 flex-1 rounded-2xl bg-[#191F28] text-[13px] font-bold text-white hover:bg-[#333D4B]"
              >
                {shortMd(pickedDate)}({weekdayLabel(pickedDate)})로 넘기고 퇴근
              </Button>
              <Button
                type="button"
                disabled={busy}
                variant="secondary"
                onClick={() => onClockOut({ completeOpen: true })}
                className="h-11 rounded-2xl bg-[#E8F8F0] px-3.5 text-[12px] font-bold text-[#027A48] hover:bg-[#D5F2E3]"
              >
                완료 처리
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
