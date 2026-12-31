"use client";

import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  busy?: boolean;
  onBegin: () => void;
  onDecline: () => void;
};

/** 출근 직후 — 자동 배치 없이 오늘 런스루 할지 묻기 */
export function PlanRunPrompt({ open, busy, onBegin, onDecline }: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-run-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-[var(--card)]">
        <p
          id="plan-run-title"
          className="text-[17px] font-extrabold leading-snug text-[#191F28] dark:text-[#E8ECF2]"
        >
          오늘 업무, 한번 정리할까요?
        </p>
        <p className="mt-2 text-[13px] leading-relaxed text-[#6B7684]">
          타임블록은 자동으로 채우지 않아요. 왼쪽 할 일을 오른쪽 타임라인에 직접
          올리며 오늘 일을 런스루해 보세요.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onBegin}
            className={cn(
              "min-h-[48px] rounded-xl bg-[var(--totd-accent)] text-[15px] font-bold text-white",
              busy && "opacity-60",
            )}
          >
            런스루 시작 (타임블록 탭)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDecline}
            className="min-h-[44px] rounded-xl text-[14px] font-semibold text-[#8B95A1] hover:bg-[var(--totd-gray-100)] dark:hover:bg-white/10"
          >
            나중에 · 오늘은 리스트만
          </button>
        </div>
      </div>
    </div>
  );
}