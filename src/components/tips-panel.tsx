"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchTips } from "@/lib/client-api";
import { formatKoreanDate } from "@/lib/time";
import type { Tip } from "@/lib/types";

type Props = {
  refreshKey: number;
  setError: (message: string | null) => void;
};

export function TipsPanel({ refreshKey, setError }: Props) {
  const [tips, setTips] = useState<Tip[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchTips()
      .then((rows) => {
        if (!cancelled) setTips(rows);
      })
      .catch((error) => {
        if (!cancelled) {
          setError(
            error instanceof Error ? error.message : "Tips를 불러오지 못했어요.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, setError]);

  const byDate = useMemo(() => {
    const map = new Map<string, Tip[]>();
    for (const tip of tips) {
      const list = map.get(tip.date) ?? [];
      list.push(tip);
      map.set(tip.date, list);
    }
    return [...map.entries()];
  }, [tips]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="px-5 pt-2 pb-3">
        <p className="text-[20px] font-extrabold tracking-tight text-[#191F28]">
          Tips
        </p>
        <p className="mt-1 text-[13px] text-[#8B95A1]">
          배운 걸 키워드로 다듬어 모아봐요
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">
        {loading ? (
          <p className="px-1 text-[13px] text-[#8B95A1]">불러올게요…</p>
        ) : tips.length === 0 ? (
          <div className="rounded-2xl bg-[#F9FAFB] px-4 py-10 text-center">
            <p className="text-[14px] font-semibold text-[#191F28]">
              아직 저장된 Tip이 없어요
            </p>
            <p className="mt-1.5 text-[12px] leading-5 text-[#8B95A1]">
              오늘 탭에서 “배운 것”을 하나씩 추가하면
              <br />
              여기에 키워드로 쌓여요.
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {byDate.map(([date, items]) => (
              <li key={date}>
                <p className="mb-2 px-1 text-[12px] font-semibold text-[#3182F6]">
                  {formatKoreanDate(date)}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {items.map((tip) => (
                    <span
                      key={tip.id}
                      title={tip.body}
                      className="inline-flex max-w-full items-center rounded-full bg-[#E8F3FF] px-3 py-1.5 text-[13px] font-semibold text-[#1B64DA]"
                    >
                      <span className="truncate">{tip.tip}</span>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
