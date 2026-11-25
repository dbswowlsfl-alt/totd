"use client";

import { cn } from "@/lib/utils";

type Props = {
  fill: number;
  className?: string;
};

/** Toss-like piggy: fill 0–1 rises as a soft blue liquid. */
export function PiggyBank({ fill, className }: Props) {
  const clamped = Math.min(1, Math.max(0, fill));
  const level = `${clamped * 100}%`;

  return (
    <div className={cn("relative mx-auto w-[148px]", className)} aria-hidden>
      <div className="relative aspect-square overflow-hidden rounded-[42%] border-[3px] border-[#E5E8EB] bg-[#F9FAFB] shadow-[inset_0_0_0_1px_rgba(25,31,40,0.04)]">
        <div
          className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1B64DA] via-[#3182F6] to-[#70A9FF] transition-[height] duration-700 ease-out"
          style={{ height: level }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_28%,rgba(255,255,255,0.55),transparent_42%)]" />
        <div className="absolute top-[18%] left-1/2 h-[18%] w-[38%] -translate-x-1/2 rounded-full bg-white/70" />
        <div className="absolute top-[42%] left-[22%] size-3 rounded-full bg-[#191F28]/15" />
        <div className="absolute top-[42%] right-[22%] size-3 rounded-full bg-[#191F28]/15" />
        <div className="absolute top-[58%] left-1/2 h-2 w-8 -translate-x-1/2 rounded-full bg-[#191F28]/12" />
      </div>
      <div className="absolute -top-1 left-1/2 h-3 w-10 -translate-x-1/2 rounded-t-full bg-[#D1D6DB]" />
      <p className="mt-3 text-center text-[12px] font-semibold tabular-nums text-[#3182F6]">
        {Math.round(clamped * 100)}% 채움
      </p>
    </div>
  );
}
