"use client";

import type { CompOffRecommendation } from "@/lib/comp-off-rules";
import { cn } from "@/lib/utils";

type Props = {
  recommendations: CompOffRecommendation[];
  onPick: (date: string) => void;
};

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** `2027-01-08` → `1.08 (금)` */
function shortDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const weekday = WEEKDAY_KO[new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()];
  return `${m}.${String(d).padStart(2, "0")} (${weekday})`;
}

function hoursFor(pool: CompOffRecommendation["pool"]): number {
  if (pool === "half") return 4;
  if (pool === "quarter") return 2;
  return 8;
}

/**
 * 월·금 추천 대체휴무 — 상자 없이 평평한 3줄 목록.
 * 한 줄을 누르면 그 날짜로 이동하고 가장 여유 있는 풀(8H→4H→2H)을 미리 고른다.
 */
export function CompOffRecommendCard({ recommendations, onPick }: Props) {
  const lines = recommendations.slice(0, 3);
  return (
    <section className="space-y-1">
      <h3 className="px-1 text-[11px] font-semibold text-[var(--totd-muted)]">
        월·금 추천 대체휴무
      </h3>
      {lines.length === 0 ? (
        <p className="px-1 text-[11px] font-medium text-[var(--totd-muted)]">
          없음
        </p>
      ) : (
        <ul className="flex flex-col">
          {lines.map((rec) => {
            const hours = hoursFor(rec.pool);
            return (
              <li key={rec.date}>
                <button
                  type="button"
                  onClick={() => onPick(rec.date)}
                  aria-label={`${shortDateLabel(rec.date)} ${hours}H 추천 대체휴무 선택`}
                  className="flex min-h-8 w-full min-w-0 items-center gap-1.5 rounded-lg px-1 py-1 text-left transition-colors hover:bg-[var(--totd-hover)]"
                >
                  <span
                    className={cn(
                      "size-1 shrink-0 rounded-full",
                      rec.golden
                        ? "bg-[var(--totd-good-ink)]"
                        : "bg-[var(--totd-muted)]",
                    )}
                  />
                  <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--foreground)]">
                    {shortDateLabel(rec.date)}
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-[var(--totd-muted)]">
                    {hours}H
                  </span>
                  {rec.reasons[0] ? (
                    <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[var(--totd-muted)]">
                      {rec.reasons[0]}
                    </span>
                  ) : (
                    <span className="flex-1" />
                  )}
                  <span className="shrink-0 text-[11px] font-medium text-[var(--totd-accent-ink)]">
                    선택
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
