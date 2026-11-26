"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import type { LedgerEntry } from "@/lib/ledger-types";
import { todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function formatCompactAmount(amount: number): string {
  if (amount <= 0) return "";
  if (amount >= 100_000_000) {
    return `${(amount / 100_000_000).toFixed(1).replace(/\.0$/, "")}억`;
  }
  if (amount >= 10_000) {
    const man = amount / 10_000;
    return man >= 100
      ? `${Math.round(man)}만`
      : `${man.toFixed(1).replace(/\.0$/, "")}만`;
  }
  if (amount >= 1_000) {
    return `${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}천`;
  }
  return String(amount);
}

type Props = {
  monthKey: string;
  entries: LedgerEntry[];
  selectedDate: string | null;
  open: boolean;
  onToggleOpen: () => void;
  onSelectDate: (dateKey: string | null) => void;
};

export function LedgerMiniCalendar({
  monthKey,
  entries,
  selectedDate,
  open,
  onToggleOpen,
  onSelectDate,
}: Props) {
  const today = todayKeyKst();

  const { cells, dailyTotals, maxExpense, spendDays } = useMemo(() => {
    const [yearStr, monthStr] = monthKey.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

    const totals = new Map<
      string,
      { expense: number; income: number; hasPhoto: boolean }
    >();
    for (const e of entries) {
      const cur = totals.get(e.entryDate) ?? {
        expense: 0,
        income: 0,
        hasPhoto: false,
      };
      if (e.kind === "income") cur.income += e.amount;
      else cur.expense += e.amount;
      if (e.photoUrl) cur.hasPhoto = true;
      totals.set(e.entryDate, cur);
    }

    let peak = 0;
    let countDays = 0;
    for (const v of totals.values()) {
      if (v.expense > 0) {
        countDays += 1;
        if (v.expense > peak) peak = v.expense;
      }
    }

    const grid: (string | null)[] = [];
    for (let i = 0; i < firstDow; i++) grid.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      grid.push(
        `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      );
    }
    while (grid.length % 7 !== 0) grid.push(null);

    return {
      cells: grid,
      dailyTotals: totals,
      maxExpense: peak,
      spendDays: countDays,
    };
  }, [monthKey, entries]);

  return (
    <div className="rounded-[22px] bg-white px-3.5 py-3.5 ring-1 ring-black/[0.05] sm:px-4 sm:py-4 dark:bg-[#171A21] dark:ring-white/[0.07]">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-0.5 text-left"
      >
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
            일별 지출
          </span>
          {spendDays > 0 ? (
            <span className="rounded-full bg-[#EBF4FF] px-2.5 py-0.5 text-[11px] font-bold text-[#3182F6] dark:bg-[#1A2740] dark:text-[#7BB0FF]">
              {spendDays}일
            </span>
          ) : null}
        </div>
        <ChevronDown
          className={cn(
            "size-[18px] text-[#8B95A1] transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity,margin] duration-220 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
          open
            ? "mt-3 grid-rows-[1fr] opacity-100"
            : "pointer-events-none mt-0 grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="overflow-hidden">
          <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-[12px] font-semibold text-[#8B95A1]">
            {WEEKDAYS.map((w, idx) => (
              <span
                key={w}
                className={cn(
                  idx === 0 && "text-[#F04452] dark:text-[#FF6B78]",
                  idx === 6 && "text-[#3182F6] dark:text-[#60A5FA]",
                )}
              >
                {w}
              </span>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((dateKey, idx) => {
              if (!dateKey) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="h-[58px] sm:h-[64px]"
                  />
                );
              }
              const dayNum = Number(dateKey.slice(8, 10));
              const stat = dailyTotals.get(dateKey);
              const expense = stat?.expense ?? 0;
              const income = stat?.income ?? 0;
              const hasPhoto = stat?.hasPhoto ?? false;
              const isToday = dateKey === today;
              const isSelected = dateKey === selectedDate;
              const col = idx % 7;
              const isSun = col === 0;
              const isSat = col === 6;
              const intensity =
                maxExpense > 0 && expense > 0 ? expense / maxExpense : 0;

              const heatBg = isSelected
                ? "bg-[#3182F6] text-white dark:bg-[#4B8FFF]"
                : intensity >= 0.7
                  ? "bg-[#DCEBFF] dark:bg-[#1E3357]"
                  : intensity >= 0.35
                    ? "bg-[#EBF4FF] dark:bg-[#192844]"
                    : intensity > 0
                      ? "bg-[#F5F9FF] dark:bg-[#152035]"
                      : "bg-transparent hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]";

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => onSelectDate(isSelected ? null : dateKey)}
                  className={cn(
                    "relative flex h-[58px] flex-col items-center justify-start rounded-2xl px-0.5 pt-1.5 pb-1 transition-all active:scale-95 sm:h-[64px]",
                    heatBg,
                  )}
                >
                  <span
                    className={cn(
                      "grid size-[26px] place-items-center rounded-full text-[13px] leading-none font-bold tabular-nums sm:size-[28px] sm:text-[13.5px]",
                      isSelected
                        ? isToday
                          ? "bg-white text-[#3182F6] dark:bg-white dark:text-[#1B64DA]"
                          : "text-white"
                        : isToday
                          ? "bg-[#3182F6] text-white dark:bg-[#4B8FFF]"
                          : isSun
                            ? "text-[#F04452] dark:text-[#FF6B78]"
                            : isSat
                              ? "text-[#3182F6] dark:text-[#60A5FA]"
                              : "text-[#4E5968] dark:text-[#C9CDD2]",
                    )}
                  >
                    {dayNum}
                  </span>

                  {hasPhoto ? (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute top-1.5 right-1.5 size-1.5 rounded-full",
                        isSelected
                          ? "bg-white/90"
                          : "bg-[#3182F6] dark:bg-[#60A5FA]",
                      )}
                    />
                  ) : null}

                  <div className="mt-1 flex max-w-full flex-col items-center leading-none">
                    {expense > 0 ? (
                      <span
                        className={cn(
                          "max-w-full truncate text-[10.5px] font-bold tracking-tight tabular-nums sm:text-[11px]",
                          isSelected
                            ? "text-white"
                            : "text-[#191F28] dark:text-[#E5ECF6]",
                        )}
                      >
                        {formatCompactAmount(expense)}
                      </span>
                    ) : income > 0 ? (
                      <span
                        className={cn(
                          "max-w-full truncate text-[10.5px] font-bold tracking-tight tabular-nums sm:text-[11px]",
                          isSelected
                            ? "text-white"
                            : "text-[#3182F6] dark:text-[#60A5FA]",
                        )}
                      >
                        +{formatCompactAmount(income)}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
