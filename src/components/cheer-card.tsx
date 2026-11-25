"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { pickCheer, type Cheer } from "@/lib/cheers";
import {
  CHEER_LIBRARY_EVENT,
  pickFromLibrary,
  refreshCheerPoolCache,
} from "@/lib/cheer-library";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  /** 반차 등 보조 한 줄 (있으면 캡션 위에 작게) */
  note?: string | null;
  meta?: string | null;
};

export function CheerCard({ className, note, meta }: Props) {
  const [cheer, setCheer] = useState<Cheer>(() => pickCheer());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void refreshCheerPoolCache()
      .then(() => {
        if (cancelled) return;
        setCheer(pickFromLibrary());
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });

    function onLib() {
      setCheer((prev) => pickFromLibrary(prev.id));
    }
    window.addEventListener(CHEER_LIBRARY_EVENT, onLib);
    return () => {
      cancelled = true;
      window.removeEventListener(CHEER_LIBRARY_EVENT, onLib);
    };
  }, []);

  function reshuffle() {
    setCheer((prev) => pickFromLibrary(prev.id));
  }

  return (
    <div className={cn("flex items-start gap-3", className)}>
      {/* 사진 + 바깥 우하단 새로고침 */}
      <div className="relative w-[112px] shrink-0 pb-3 pr-3">
        <div className="overflow-hidden rounded-2xl bg-[#EBF4FF]">
          <div className="relative aspect-square">
            {cheer.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cheer.src}
                alt=""
                className={cn(
                  "size-full object-cover transition-opacity",
                  ready ? "opacity-100" : "opacity-90",
                )}
              />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-1 px-2 text-center">
                <div className="size-8 rounded-full bg-white/70 ring-1 ring-black/[0.04]" />
                <p className="text-[10px] font-medium text-[#B0B8C1]">사진</p>
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={reshuffle}
          className="absolute right-0 bottom-0 z-10 grid size-7 place-items-center rounded-full bg-white text-[#8B95A1] shadow-[0_2px_8px_rgba(25,31,40,0.12)] ring-1 ring-black/[0.06] transition-colors hover:text-[#3182F6]"
          aria-label="다른 사진"
        >
          <RefreshCw className="size-3.5" />
        </button>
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
