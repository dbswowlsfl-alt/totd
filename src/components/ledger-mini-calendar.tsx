"use client";

import { useMemo } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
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

    const totals = new Map<string, { expense: number; income: number }>();
    for (const e of entries) {
      const cur = totals.get(e.entryDate) ?? { expense: 0, income: 0 };
      if (e.kind === "income") cur.income += e.amount;
      else cur.expense += e.amount;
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
    <div className="rounded-[24px] bg-white p-3.5 ring-1 ring-[#E8EEF6]">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-1.5">
          <CalendarDays className="size-3.5 text-[#3182F6]" />
          <span className="text-[12px] font-bold text-[#191F28]">
            일별 지출 캘린더
          </span>
          {spendDays > 0 ? (
            <span className="rounded-full bg-[#EDF5FF] px-2 py-0.5 text-[10px] font-bold text-[#3182F6]">
              {spendDays}일 소비
            </span>
          ) : null}
        </div>
        <ChevronDown
          className={cn(
            "size-4 text-[#8B95A1] transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div className="mt-2.5">
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#8B95A1]">
            {WEEKDAYS.map((w, idx) => (
              <span
                key={w}
                className={cn(
                  idx === 0 && "text-[#F04452]/80",
                  idx === 6 && "text-[#3182F6]/80",
                )}
              >
                {w}
              </span>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((dateKey, idx) => {
              if (!dateKey) {
                return <div key={`empty-${idx}`} className="h-[46px]" />;
              }
              const dayNum = Number(dateKey.slice(8, 10));
              const stat = dailyTotals.get(dateKey);
              const expense = stat?.expense ?? 0;
              const income = stat?.income ?? 0;
              const isToday = dateKey === today;
              const isSelected = dateKey === selectedDate;
              const intensity =
                maxExpense > 0 && expense > 0 ? expense / maxExpense : 0;

              const heatBg = isSelected
                ? "bg-[#3182F6] text-white ring-2 ring-[#3182F6]/30"
                : intensity >= 0.7
                  ? "bg-[#D5E7FF] text-[#14479C]"
                  : intensity >= 0.35
                    ? "bg-[#E7F2FF] text-[#1B64DA]"
                    : intensity > 0
                      ? "bg-[#F3F8FF] text-[#3B6FB8]"
                      : "bg-transparent text-[#4E5968] hover:bg-[#F7F9FC]";

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => onSelectDate(isSelected ? null : dateKey)}
                  className={cn(
                    "flex h-[46px] flex-col items-center justify-start rounded-xl px-0.5 pt-1 transition-all active:scale-95",
                    heatBg,
                  )}
                >
                  <span
                    className={cn(
                      "grid size-[18px] place-items-center rounded-full text-[10px] leading-none font-bold tabular-nums",
                      isToday && !isSelected && "bg-[#3182F6] text-white",
                      isToday && isSelected && "bg-white text-[#3182F6]",
                    )}
                  >
                    {dayNum}
                  </span>
                  <div className="mt-0.5 flex flex-col items-center leading-none">
                    {expense > 0 ? (
                      <span
                        className={cn(
                          "max-w-full truncate text-[9px] font-extrabold tracking-tight tabular-nums",
                          isSelected ? "text-white" : "text-[#191F28]",
                        )}
                      >
                        -{formatCompactAmount(expense)}
                      </span>
                    ) : null}
                    {income > 0 ? (
                      <span
                        className={cn(
                          "max-w-full truncate text-[8.5px] font-bold tracking-tight tabular-nums",
                          isSelected ? "text-white/90" : "text-[#3182F6]",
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
      ) : null}
    </div>
  );
}
