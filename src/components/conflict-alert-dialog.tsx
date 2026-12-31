"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  message: string | null;
  onClose: () => void;
};

/** 일정·근무 충돌 팝업 경고 — Enter 또는 Esc로 바로 닫힘 */
export function ConflictAlertDialog({ message, onClose }: Props) {
  useEffect(() => {
    if (!message) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-[#191F28]/40 px-5 backdrop-blur-[1px]"
      role="alertdialog"
      aria-modal="true"
      aria-label="일정 충돌 안내"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[320px] rounded-[22px] bg-white p-5 shadow-[0_12px_36px_rgba(25,31,40,0.22)] ring-1 ring-black/[0.06]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-[var(--totd-warm-soft-2)] text-[var(--totd-warm-ink)]">
            <AlertTriangle className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold text-[#191F28]">
              시간이 겹칠 수 있어요
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#4E5968]">
              {message}
            </p>
          </div>
        </div>
        <Button
          type="button"
          autoFocus
          onClick={onClose}
          className="mt-4 h-10 w-full rounded-xl bg-[#191F28] text-[13px] font-semibold text-white hover:bg-[#333D4B]"
        >
          확인 (Enter)
        </Button>
      </div>
    </div>
  );
}
