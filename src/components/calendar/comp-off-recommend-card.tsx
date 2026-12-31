"use client";

import { ChevronRight, Sparkles } from "lucide-react";
import type { CompOffRecommendation } from "@/lib/comp-off-rules";
import { formatFormDate } from "@/lib/leave-forms";
import { cn } from "@/lib/utils";

type Props = {
  recommendations: CompOffRecommendation[];
  onPick: (date: string) => void;
};

/** 월·금 추천 대체휴무 (골든스팟) 컴팩트 카드 */
export function CompOffRecommendCard({ recommendations, onPick }: Props) {
  return (
    <div className="rounded-2xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--foreground)]">
          <Sparkles className="size-4 text-[var(--totd-good-ink)]" />
          월·금 추천 대체휴무
        </h3>
        <span className="rounded-full bg-[var(--totd-good-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--totd-good-ink)]">
          골든스팟
        </span>
      </div>
      {recommendations.length === 0 ? (
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--totd-muted)]">
          추천할 수 있는 평일이 없거나 남은 대체휴무가 없어요.
        </p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {recommendations.map((rec, idx) => (
            <li key={rec.date}>
              <button
                type="button"
                onClick={() => onPick(rec.date)}
                className={cn(
                  "flex min-h-8 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors",
                  idx === 0
                    ? "bg-[var(--totd-good-soft)] hover:bg-[var(--totd-good-soft-2)]"
                    : "bg-[var(--totd-hover)] hover:bg-[var(--totd-accent-wash-2)]",
                )}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "text-[12px] font-semibold tabular-nums",
                        idx === 0
                          ? "text-[var(--totd-good-ink)]"
                          : "text-[var(--foreground)]",
                      )}
                    >
                      {formatFormDate(rec.date)}
                    </span>
                    {rec.golden ? (
                      <span className="rounded-md bg-[var(--totd-good-soft-2)] px-1.5 text-[11px] font-semibold leading-4 text-[var(--totd-good-ink)]">
                        추천
                      </span>
                    ) : null}
                    <span className="text-[11px] font-medium text-[var(--totd-muted)]">
                      {rec.pool === "full"
                        ? "8H"
                        : rec.pool === "half"
                          ? "4H"
                          : "2H"}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] font-medium text-[var(--totd-muted)]">
                    {rec.reasons[0]}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-[var(--totd-muted)]" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--totd-muted)]">
        날짜를 누르면 아래에서 원근무일(8H·4H·2H)과 연결해 양식을 바로 복사할 수 있어요.
      </p>
    </div>
  );
}
