"use client";

import { useMemo } from "react";
import { PieChart } from "lucide-react";
import {
  CATEGORY_LABEL,
  formatKrw,
  PAYMENT_LABEL,
  type LedgerCategory,
  type LedgerEntry,
  type LedgerPayment,
} from "@/lib/ledger-types";
import { cn } from "@/lib/utils";

const CHART_PALETTE = [
  "#3182F6",
  "#60A5FA",
  "#38BDF8",
  "#22A7D0",
  "#8BB8F9",
  "#547AA5",
  "#A9CCF9",
  "#94A3B8",
  "#CBD5E1",
];

type Props = {
  monthKey: string;
  entries: LedgerEntry[];
  totalExpense: number;
  totalIncome: number;
  onSelectCategory: (category: LedgerCategory) => void;
};

export function LedgerStats({
  monthKey,
  entries,
  totalExpense,
  totalIncome,
  onSelectCategory,
}: Props) {
  const stats = useMemo(() => {
    const expenseEntries = entries.filter((e) => e.kind === "expense");
    const catMap = new Map<
      LedgerCategory,
      { amount: number; count: number }
    >();
    const payMap = new Map<LedgerPayment, { amount: number; count: number }>();
    const weekMap = [0, 0, 0, 0, 0];
    const daySet = new Set<string>();

    for (const e of expenseEntries) {
      daySet.add(e.entryDate);
      const curCat = catMap.get(e.category) ?? { amount: 0, count: 0 };
      curCat.amount += e.amount;
      curCat.count += 1;
      catMap.set(e.category, curCat);

      const curPay = payMap.get(e.payment) ?? { amount: 0, count: 0 };
      curPay.amount += e.amount;
      curPay.count += 1;
      payMap.set(e.payment, curPay);

      const dayNum = Number(e.entryDate.slice(8, 10));
      const wIdx = Math.min(4, Math.floor((dayNum - 1) / 7));
      weekMap[wIdx] = (weekMap[wIdx] ?? 0) + e.amount;
    }

    const categories = Array.from(catMap.entries())
      .map(([category, v]) => ({
        category,
        amount: v.amount,
        count: v.count,
        pct:
          totalExpense > 0
            ? Math.round((v.amount / totalExpense) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const payments = Array.from(payMap.entries())
      .map(([payment, v]) => ({
        payment,
        amount: v.amount,
        count: v.count,
        pct:
          totalExpense > 0
            ? Math.round((v.amount / totalExpense) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const activeDays = daySet.size;
    const avgPerSpendDay =
      activeDays > 0 ? Math.round(totalExpense / activeDays) : 0;
    const maxWeek = Math.max(1, ...weekMap);

    return {
      expenseCount: expenseEntries.length,
      categories,
      payments,
      weeks: weekMap,
      maxWeek,
      activeDays,
      avgPerSpendDay,
    };
  }, [entries, totalExpense]);

  // SVG 도넛 차트 계산
  const donutSegments = useMemo(() => {
    const r = 56;
    const c = 2 * Math.PI * r;
    let offset = 0;
    return stats.categories.map((item, idx) => {
      const share = totalExpense > 0 ? item.amount / totalExpense : 0;
      const len = share * c;
      const seg = {
        ...item,
        color: CHART_PALETTE[idx % CHART_PALETTE.length]!,
        dashArray: `${Math.max(0, len - 2)} ${c}`,
        dashOffset: -offset,
      };
      offset += len;
      return seg;
    });
  }, [stats.categories, totalExpense]);

  if (stats.expenseCount === 0 && totalIncome === 0) {
    return (
      <div className="rounded-[26px] bg-[#F7F9FC] px-5 py-12 text-center ring-1 ring-[#E8EFF8]">
        <PieChart className="mx-auto size-8 text-[#9BB8DF]" />
        <p className="mt-2.5 text-[14px] font-bold text-[#4E5968]">
          {monthKey.slice(5)}월 지출 내역이 아직 없어요
        </p>
        <p className="mt-1 text-[12px] text-[#8B95A1]">
          가계부에 기록을 남기면 카테고리별 통계가 자동으로 분석돼요.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* 도넛 차트 + 핵심 요약 카드 */}
      <div className="rounded-[26px] bg-white p-4 ring-1 ring-[#E8EEF6]">
        <div className="flex items-center gap-4">
          <div className="relative size-[138px] shrink-0">
            <svg viewBox="0 0 140 140" className="size-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r="56"
                fill="none"
                stroke="#EEF3FA"
                strokeWidth="16"
              />
              {donutSegments.map((seg) => (
                <circle
                  key={seg.category}
                  cx="70"
                  cy="70"
                  r="56"
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="16"
                  strokeLinecap="butt"
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                  className="transition-all duration-500"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-semibold text-[#8B95A1]">
                총 지출
              </span>
              <span className="mt-0.5 text-[13px] font-extrabold tracking-tight text-[#191F28] tabular-nums">
                {formatKrw(totalExpense)}
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="rounded-2xl bg-[#F7F9FC] px-3 py-2">
              <p className="text-[10px] font-semibold text-[#8B95A1]">
                가장 많이 쓴 항목
              </p>
              <p className="mt-0.5 truncate text-[13px] font-extrabold text-[#191F28]">
                {stats.categories[0]
                  ? `${CATEGORY_LABEL[stats.categories[0].category]} · ${stats.categories[0].pct}%`
                  : "-"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-2xl bg-[#F7F9FC] px-2.5 py-2">
                <p className="text-[10px] font-semibold text-[#8B95A1]">
                  소비일 평균
                </p>
                <p className="mt-0.5 truncate text-[12px] font-extrabold text-[#3182F6] tabular-nums">
                  {formatKrw(stats.avgPerSpendDay)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#F7F9FC] px-2.5 py-2">
                <p className="text-[10px] font-semibold text-[#8B95A1]">
                  지출 건수
                </p>
                <p className="mt-0.5 text-[12px] font-extrabold text-[#191F28] tabular-nums">
                  {stats.expenseCount}건
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 카테고리별 지출 순위 */}
      <div className="rounded-[26px] bg-white p-4 ring-1 ring-[#E8EEF6]">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-extrabold text-[#191F28]">
            카테고리별 지출
          </h3>
          <span className="text-[11px] font-medium text-[#8B95A1]">
            누르면 내역 보기
          </span>
        </div>

        <ul className="mt-3 space-y-2.5">
          {donutSegments.map((item) => (
            <li key={item.category}>
              <button
                type="button"
                onClick={() => onSelectCategory(item.category)}
                className="group w-full text-left"
              >
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate font-bold text-[#191F28] group-hover:text-[#3182F6]">
                      {CATEGORY_LABEL[item.category]}
                    </span>
                    <span className="text-[11px] text-[#8B95A1]">
                      {item.count}건 · {item.pct}%
                    </span>
                  </div>
                  <span className="shrink-0 font-extrabold text-[#191F28] tabular-nums">
                    {formatKrw(item.amount)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#F1F5FA]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(4, item.pct)}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* 주차별 지출 막대 그래프 */}
      <div className="rounded-[26px] bg-white p-4 ring-1 ring-[#E8EEF6]">
        <h3 className="text-[13px] font-extrabold text-[#191F28]">
          주차별 지출 추이
        </h3>
        <div className="mt-3 grid grid-cols-5 items-end gap-2 pt-2">
          {stats.weeks.map((amount, idx) => {
            const pct = Math.round((amount / stats.maxWeek) * 100);
            const isPeak = amount > 0 && amount === stats.maxWeek;
            return (
              <div key={idx} className="flex flex-col items-center gap-1.5">
                <span className="text-[10px] font-bold text-[#6B7684] tabular-nums">
                  {amount > 0
                    ? amount >= 10_000
                      ? `${(amount / 10_000).toFixed(1).replace(/\.0$/, "")}만`
                      : `${Math.round(amount / 1000)}천`
                    : "-"}
                </span>
                <div className="flex h-20 w-full items-end justify-center rounded-xl bg-[#F4F7FC] p-1">
                  <div
                    className={cn(
                      "w-full rounded-lg transition-all duration-500",
                      isPeak
                        ? "bg-[#3182F6]"
                        : amount > 0
                          ? "bg-[#93C0FD]"
                          : "bg-transparent",
                    )}
                    style={{ height: amount > 0 ? `${Math.max(12, pct)}%` : "0%" }}
                  />
                </div>
                <span className="text-[11px] font-bold text-[#6B7684]">
                  {idx + 1}주
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 결제수단별 비중 */}
      {stats.payments.length > 0 ? (
        <div className="rounded-[26px] bg-white p-4 ring-1 ring-[#E8EEF6]">
          <h3 className="text-[13px] font-extrabold text-[#191F28]">
            결제수단별 지출
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {stats.payments.map((p) => (
              <div
                key={p.payment}
                className="rounded-2xl bg-[#F7F9FC] px-3 py-2.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#4E5968]">
                    {PAYMENT_LABEL[p.payment]}
                  </span>
                  <span className="font-bold text-[#3182F6]">{p.pct}%</span>
                </div>
                <p className="mt-1 text-[13px] font-extrabold text-[#191F28] tabular-nums">
                  {formatKrw(p.amount)}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
