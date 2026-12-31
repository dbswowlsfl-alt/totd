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

/** 월·금 추천 대체휴무 — 점 1개 + 한 줄 행(1클릭 선택·연결) */
export function CompOffRecommendCard({ recommendations, onPick }: Props) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-1">
        <h3 className="text-[12px] font-semibold text-[var(--totd-muted)]">
          월·금 추천 대체휴무
        </h3>
        {recommendations.length > 0 ? (
          <span className="text-[11px] font-medium tabular-nums text-[var(--totd-muted)]">
            {recommendations.length}곳
          </span>
        ) : null}
      </div>
      {recommendations.length === 0 ? (
        <p className="px-1 text-[11px] leading-relaxed text-[var(--totd-muted)]">
          추천할 평일이 없거나 남은 대체휴무가 없어요.
        </p>
      ) : (
        <ul className="space-y-1">
          {recommendations.map((rec) => {
            const hours = hoursFor(rec.pool);
            return (
              <li key={rec.date}>
                <button
                  type="button"
                  onClick={() => onPick(rec.date)}
                  aria-label={`${shortDateLabel(rec.date)} ${hours}H 추천 대체휴무 연결`}
                  className="flex min-h-9 w-full items-center gap-2 rounded-lg bg-[var(--totd-surface)] px-3 py-1 text-left transition-colors hover:bg-[var(--totd-accent-wash-2)]"
                >
                  <span
                    className={cn(
                      "size-1 shrink-0 rounded-full",
                      rec.golden
                        ? "bg-[var(--totd-good-ink)]"
                        : "bg-[var(--totd-muted)]",
                    )}
                  />
                  <span className="text-[12px] font-semibold tabular-nums text-[var(--foreground)]">
                    {shortDateLabel(rec.date)}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--totd-muted)]">
                    ·
                  </span>
                  <span className="text-[12px] font-medium text-[var(--totd-muted)]">
                    {hours}H 가능
                  </span>
                  <span className="ml-auto shrink-0 text-[11px] font-medium text-[var(--totd-accent-ink)]">
                    연결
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
