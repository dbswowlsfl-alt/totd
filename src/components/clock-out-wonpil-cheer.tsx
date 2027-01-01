"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  WONPIL_BIRTHDAY_MESSAGE,
  isWonpilBirthday,
  pickWonpilQuote,
} from "@/lib/wonpil-quotes";

type Props = {
  doneCount: number;
  className?: string;
};

/** 완료한 일 개수 → 「이만~~~큼」 막대 길이 (귀여운 과장 포함) */
function cheerBarPercent(doneCount: number): number {
  if (doneCount <= 0) return 22;
  return Math.min(100, 34 + doneCount * 14);
}

export function ClockOutWonpilCheer({ doneCount, className }: Props) {
  const bar = cheerBarPercent(doneCount);
  // 모달이 열려 처음 렌더될 때 한 번만 멘트를 고른다.
  const [quote] = useState(() => pickWonpilQuote());
  const [birthday] = useState(() => isWonpilBirthday());

  return (
    <div
      className={cn(
        "rounded-2xl bg-gradient-to-br from-[#FFF5F7] via-[#FFF0F5] to-[#FFEBF3] px-4 py-3.5 ring-1 ring-[#FFD6E4]/80",
        "dark:from-[#2A1A22] dark:via-[#261820] dark:to-[#22141C] dark:ring-[#5C3048]/50",
        className,
      )}
    >
      <p className="text-center text-[13px] leading-snug font-extrabold tracking-tight text-[#E91E8C] dark:text-[#FF8BC4]">
        원필이가 짤랑이를 칭찬합니다!!!
      </p>

      <div className="mt-3">
        <div
          className="relative h-3 overflow-hidden rounded-full bg-white/90 shadow-inner dark:bg-[#1A1216]/80"
          aria-hidden
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#FF9EC8] via-[#FF6BA9] to-[#F25C9B] transition-[width] duration-500 ease-out"
            style={{ width: `${bar}%` }}
          />
        </div>
        <p className="mt-2.5 text-center text-[14px] leading-snug font-bold text-[#191F28] dark:text-[#FCE7F0]">
          <span className="text-[#F25C9B] dark:text-[#FF8BC4]">이만</span>
          <span className="mx-0.5 tracking-widest text-[#FF6BA9]">~~~</span>
          <span className="text-[#F25C9B] dark:text-[#FF8BC4]">큼</span>
          이나 했다구?
        </p>
      </div>

      {birthday ? (
        <p className="mt-2 text-center text-[11px] leading-snug font-medium text-[#B85A8A] dark:text-[#FFB3D4]">
          {WONPIL_BIRTHDAY_MESSAGE}
        </p>
      ) : null}
      <p
        className={cn(
          "text-center text-[13px] font-semibold leading-relaxed whitespace-pre-line break-keep text-[#6B4B58] dark:text-[#E8B4C8]",
          birthday ? "mt-1" : "mt-2",
        )}
      >
        {quote}
      </p>
    </div>
  );
}