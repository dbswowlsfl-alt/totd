"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClockOutWonpilCheer } from "@/components/clock-out-wonpil-cheer";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  doneCount: number;
  busy?: boolean;
  onConfirm: () => void;
};

export function WonpilCheerModal({ open, doneCount, busy, onConfirm }: Props) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!open) {
      const raf = requestAnimationFrame(() => setVisible(false));
      return () => cancelAnimationFrame(raf);
    }
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onConfirm]);

  if (!open) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[79] flex items-center justify-center p-4 transition-all duration-200",
        visible ? "bg-[#191F28]/50 opacity-100 backdrop-blur-[4px]" : "opacity-0",
      )}
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="닫기"
        onClick={onConfirm}
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          "relative z-[1] w-full max-w-[380px] rounded-[24px] bg-white p-5 shadow-[0_20px_56px_rgba(0,0,0,0.16)] transition-all duration-200 dark:bg-[#1B1F26]",
          visible ? "scale-100 opacity-100" : "scale-[0.96] opacity-0",
        )}
      >
        <ClockOutWonpilCheer doneCount={doneCount} />
        <Button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="mt-4 h-[52px] w-full rounded-2xl bg-[#F25C9B] text-[16px] font-bold text-white hover:bg-[#E04A89]"
        >
          <Check className="mr-1.5 size-4 stroke-[2.5]" />
          고마워 원필이!
        </Button>
      </div>
    </div>
  );
}