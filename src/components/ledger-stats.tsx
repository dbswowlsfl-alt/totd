"use client";

import { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight, PieChart } from "lucide-react";
import {
  CATEGORY_LABEL,
  formatKrw,
  PAYMENT_LABEL,
  type LedgerCategory,
  type LedgerEntry,
  type LedgerPayment,
} from "@/lib/ledger-types";
import { cn } from "@/lib/utils";

// 깔끔하고 구분감이 좋은 핀테크 쿨톤 팔레트
const CHART_PALETTE = [
  "#3182F6",
  "#5E72E4",
  "#0EA5E9",
  "#14B8A6",
  "#8B5CF6",
  "#64748B",
  "#94A3B8",
  "#CBD5E1",
];

type Props = {
  monthKey: string;
  entries: LedgerEntry[];
  totalExpense: number;
  totalIncome: number;
  prevMonthExpense: number;
  onSelectCategory: (category: LedgerCategory) => void;
  onSelectWeek: (weekIndex: number) => void;
};

export function LedgerStats({
  monthKey,
  entries,
  totalExpense,
  totalIncome,
  prevMonthExpense,
  onSelectCategory,
  onSelectWeek,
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

  const donutSegments = useMemo(() => {
    const r = 54;
    const c = 2 * Math.PI * r;
    let offset = 0;
    return stats.categories.map((item, idx) => {
      const share = totalExpense > 0 ? item.amount / totalExpense : 0;
      const len = share * c;
      const seg = {
        ...item,
        color: CHART_PALETTE[idx % CHART_PALETTE.length]!,
        dashArray: `${Math.max(0, len - 2.5)} ${c}`,
        dashOffset: -offset,
      };
      offset += len;
      return seg;
    });
  }, [stats.categories, totalExpense]);

  const momDiff = totalExpense - prevMonthExpense;
  const momPct =
    prevMonthExpense > 0
      ? Math.round((Math.abs(momDiff) / prevMonthExpense) * 100)
      : null;

  if (stats.expenseCount === 0 && totalIncome === 0) {
    return (
      <div className="rounded-[24px] bg-white px-5 py-12 text-center ring-1 ring-black/[0.05] dark:bg-[#171A21] dark:ring-white/[0.07]">
        <PieChart className="mx-auto size-7 text-[#8B95A1]" />
        <p className="mt-2.5 text-[14px] font-bold text-[#4E5968] dark:text-[#C9CDD2]">
          {Number(monthKey.slice(5))}월 소비 내역이 아직 없어요
        </p>
        <p className="mt-1 text-[12px] text-[#8B95A1]">
          가계부에 기록이 쌓이면 항목별 비중과 전월 비교가 나타나요.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 전월 대비 + 도넛 요약 카드 */}
      <div className="rounded-[24px] bg-white p-4 ring-1 ring-black/[0.05] dark:bg-[#171A21] dark:ring-white/[0.07]">
        {/* 전월 대비 인사이트 한 줄 */}
        <div className="mb-3.5 flex items-center justify-between gap-2 rounded-2xl bg-[#F4F5F7] px-3 py-2 dark:bg-[#1C212B]">
          {prevMonthExpense > 0 ? (
            <>
              <div className="flex min-w-0 items-center gap-1.5 text-[12px]">
                {momDiff <= 0 ? (
                  <ArrowDownRight className="size-4 shrink-0 text-[#3182F6] dark:text-[#60A5FA]" />
                ) : (
                  <ArrowUpRight className="size-4 shrink-0 text-[#F04452]" />
                )}
                <span className="truncate font-semibold text-[#4E5968] dark:text-[#C9CDD2]">
                  {momDiff === 0 ? (
                    "지난달과 지출이 같아요"
                  ) : (
                    <>
                      지난달보다{" "}
                      <strong
                        className={cn(
                          "font-extrabold tabular-nums",
                          momDiff < 0
                            ? "text-[#3182F6] dark:text-[#60A5FA]"
                            : "text-[#F04452]",
                        )}
                      >
                        {formatKrw(Math.abs(momDiff))}
                      </strong>{" "}
                      {momDiff < 0 ? "덜 썼어요" : "더 썼어요"}
                    </>
                  )}
                </span>
              </div>
              {momPct !== null && momDiff !== 0 ? (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums",
                    momDiff < 0
                      ? "bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#7BB0FF]"
                      : "bg-[#FFF1F1] text-[#F04452] dark:bg-[#3A1E24] dark:text-[#FF7A85]",
                  )}
                >
                  {momDiff < 0 ? `-${momPct}%` : `+${momPct}%`}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-[12px] font-semibold text-[#8B95A1]">
              지난달 지출 기록이 없어 이번 달 기준으로 분석 중이에요
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          <div className="relative size-[130px] shrink-0">
            <svg viewBox="0 0 136 136" className="size-full -rotate-90">
              <circle
                cx="68"
                cy="68"
                r="54"
                fill="none"
                className="stroke-[#F0F2F5] dark:stroke-[#232936]"
                strokeWidth="15"
              />
              {donutSegments.map((seg) => (
                <circle
                  key={seg.category}
                  cx="68"
                  cy="68"
                  r="54"
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="15"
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
              <span className="mt-0.5 text-[12.5px] font-extrabold tracking-tight text-[#191F28] tabular-nums dark:text-[#F2F4F6]">
                {formatKrw(totalExpense)}
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="rounded-2xl bg-[#F7F8FA] px-3 py-2 dark:bg-[#1C212B]">
              <p className="text-[10px] font-semibold text-[#8B95A1]">
                가장 큰 지출
              </p>
              <p className="mt-0.5 truncate text-[13px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                {stats.categories[0]
                  ? `${CATEGORY_LABEL[stats.categories[0].category]} · ${stats.categories[0].pct}%`
                  : "-"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-2xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#1C212B]">
                <p className="text-[10px] font-semibold text-[#8B95A1]">
                  소비일 평균
                </p>
                <p className="mt-0.5 truncate text-[12px] font-extrabold text-[#3182F6] tabular-nums dark:text-[#60A5FA]">
                  {formatKrw(stats.avgPerSpendDay)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#F7F8FA] px-2.5 py-2 dark:bg-[#1C212B]">
                <p className="text-[10px] font-semibold text-[#8B95A1]">
                  지출 건수
                </p>
                <p className="mt-0.5 text-[12px] font-extrabold text-[#191F28] tabular-nums dark:text-[#F2F4F6]">
                  {stats.expenseCount}건
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 카테고리별 지출 순위 */}
      <div className="rounded-[24px] bg-white p-4 ring-1 ring-black/[0.05] dark:bg-[#171A21] dark:ring-white/[0.07]">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
            항목별 지출
          </h3>
          <span className="text-[11px] font-medium text-[#8B95A1]">
            누르면 내역 필터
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
                    <span className="truncate font-bold text-[#191F28] group-hover:text-[#3182F6] dark:text-[#F2F4F6] dark:group-hover:text-[#60A5FA]">
                      {CATEGORY_LABEL[item.category]}
                    </span>
                    <span className="text-[11px] text-[#8B95A1]">
                      {item.count}건 · {item.pct}%
                    </span>
                  </div>
                  <span className="shrink-0 font-extrabold text-[#191F28] tabular-nums dark:text-[#F2F4F6]">
                    {formatKrw(item.amount)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F2F4F6] dark:bg-[#232936]">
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

      {/* 주차별 지출 추이 */}
      <div className="rounded-[24px] bg-white p-4 ring-1 ring-black/[0.05] dark:bg-[#171A21] dark:ring-white/[0.07]">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
            주차별 지출
          </h3>
          <span className="text-[11px] font-medium text-[#8B95A1]">
            누르면 내역 필터
          </span>
        </div>
        <div className="mt-3 grid grid-cols-5 items-end gap-2 pt-1">
          {stats.weeks.map((amount, idx) => {
            const pct = Math.round((amount / stats.maxWeek) * 100);
            const isPeak = amount > 0 && amount === stats.maxWeek;
            const startDay = idx * 7 + 1;
            const endDay = Math.min(31, (idx + 1) * 7);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectWeek(idx)}
                title={`${idx + 1}주차 (${startDay}~${endDay}일) 내역 보기`}
                className="group flex flex-col items-center gap-1.5 rounded-xl p-0.5 transition-transform active:scale-95"
              >
                <span className="text-[10px] font-bold text-[#8B95A1] tabular-nums group-hover:text-[#3182F6] dark:group-hover:text-[#60A5FA]">
                  {amount > 0
                    ? amount >= 10_000
                      ? `${(amount / 10_000).toFixed(1).replace(/\.0$/, "")}만`
                      : `${Math.round(amount / 1000)}천`
                    : "-"}
                </span>
                <div className="flex h-16 w-full items-end justify-center rounded-xl bg-[#F4F5F7] p-1 transition-colors group-hover:bg-[#EBF4FF] dark:bg-[#1C212B] dark:group-hover:bg-[#1A2740]">
                  <div
                    className={cn(
                      "w-full rounded-lg transition-all duration-500",
                      isPeak
                        ? "bg-[#3182F6] dark:bg-[#4B8FFF]"
                        : amount > 0
                          ? "bg-[#A8CCFD] group-hover:bg-[#3182F6] dark:bg-[#29497D] dark:group-hover:bg-[#4B8FFF]"
                          : "bg-transparent",
                    )}
                    style={{
                      height: amount > 0 ? `${Math.max(14, pct)}%` : "0%",
                    }}
                  />
                </div>
                <span className="text-[11px] font-semibold text-[#6B7684] group-hover:text-[#3182F6] dark:text-[#8B95A1] dark:group-hover:text-[#60A5FA]">
                  {idx + 1}주
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 결제수단별 */}
      {stats.payments.length > 0 ? (
        <div className="rounded-[24px] bg-white p-4 ring-1 ring-black/[0.05] dark:bg-[#171A21] dark:ring-white/[0.07]">
          <h3 className="text-[13px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
            결제수단
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {stats.payments.map((p) => (
              <div
                key={p.payment}
                className="rounded-2xl bg-[#F7F8FA] px-3 py-2.5 dark:bg-[#1C212B]"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#4E5968] dark:text-[#C9CDD2]">
                    {PAYMENT_LABEL[p.payment]}
                  </span>
                  <span className="font-bold text-[#3182F6] dark:text-[#60A5FA]">
                    {p.pct}%
                  </span>
                </div>
                <p className="mt-1 text-[13px] font-extrabold text-[#191F28] tabular-nums dark:text-[#F2F4F6]">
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
