"use client";

import { useEffect, useState } from "react";
import { Lightbulb } from "lucide-react";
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

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="px-5 pt-5 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-xl bg-[#FFF6E5] text-[#F59E0B]">
            <Lightbulb className="size-4" />
          </div>
          <div>
            <p className="text-[16px] font-bold text-[#191F28]">Tips!</p>
            <p className="text-[12px] text-[#8B95A1]">
              날짜마다 적은 “오늘 배운 것”을 모아봐요
            </p>
          </div>
        </div>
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
              오늘 탭에서 “오늘 배운 것”을 적으면
              <br />
              여기에 차곡차곡 쌓여요.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {tips.map((tip) => (
              <li
                key={tip.date}
                className="rounded-2xl border border-[#F2F4F6] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(25,31,40,0.04)]"
              >
                <p className="text-[12px] font-semibold text-[#3182F6]">
                  {formatKoreanDate(tip.date)}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-5 text-[#191F28]">
                  {tip.learned}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
