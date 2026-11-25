"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { pickCheer, type Cheer } from "@/lib/cheers";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  /** 반차 등 보조 한 줄 (있으면 캡션 위에 작게) */
  note?: string | null;
  meta?: string | null;
};

export function CheerCard({ className, note, meta }: Props) {
  const [cheer, setCheer] = useState<Cheer>(() => pickCheer());

  function reshuffle() {
    setCheer((prev) => pickCheer(prev.id));
  }

  return (
    <div className={cn("flex items-start gap-3", className)}>
      <div className="relative w-[112px] shrink-0 overflow-hidden rounded-2xl bg-[#EBF4FF]">
        <div className="relative aspect-square">
          {cheer.src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cheer.src}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 px-2 text-center">
              <div className="size-8 rounded-full bg-white/70 ring-1 ring-black/[0.04]" />
              <p className="text-[10px] font-medium text-[#B0B8C1]">사진</p>
            </div>
          )}
          <button
            type="button"
            onClick={reshuffle}
            className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-white/90 text-[#8B95A1] shadow-[0_1px_2px_rgba(25,31,40,0.06)] ring-1 ring-black/[0.04] transition-colors hover:text-[#3182F6]"
            aria-label="다른 사진"
          >
            <RefreshCw className="size-3" />
          </button>
        </div>
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        {note ? (
          <p className="mb-0.5 text-[11px] font-semibold text-[#3182F6]">{note}</p>
        ) : null}
        <p className="text-[15px] leading-5 font-bold tracking-tight text-[#191F28]">
          {cheer.caption}
        </p>
        {meta ? (
          <p className="mt-1 text-[12px] leading-4 text-[#8B95A1]">{meta}</p>
        ) : null}
      </div>
    </div>
  );
}
