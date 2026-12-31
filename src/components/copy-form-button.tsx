"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildLeaveApplicationForm,
  leaveFormTitle,
  type LeaveFormKind,
} from "@/lib/leave-forms";
import type { LeaveSlot } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  kind: LeaveFormKind;
  applyDate: string;
  sourceDate?: string | null;
  leaveSlot?: LeaveSlot | null;
  /** 근무 변경: 상대 근무일 */
  swapDate?: string | null;
  onSwapDateChange?: (value: string) => void;
  /** 근무 변경: 상대 이름 */
  swapWith?: string;
  onSwapWithChange?: (value: string) => void;
  className?: string;
};

export function CopyFormButton({
  kind,
  applyDate,
  sourceDate,
  leaveSlot,
  swapDate,
  onSwapDateChange,
  swapWith = "",
  onSwapWithChange,
  className,
}: Props) {
  const [copied, setCopied] = useState(false);
  const isSwap = kind === "work_swap";

  async function onCopy() {
    if (isSwap && !swapWith.trim()) return;
    const text = buildLeaveApplicationForm({
      kind,
      applyDate,
      sourceDate,
      swapDate,
      swapWith,
      leaveSlot,
    });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className={cn("space-y-2", className)}>
      {isSwap ? (
        <div className="space-y-1.5 rounded-xl bg-white px-3 py-2.5">
          <p className="text-[11px] font-semibold text-[#4E5968]">
            누구랑 근무 바꿀까요?
          </p>
          <Input
            value={swapWith}
            onChange={(e) => onSwapWithChange?.(e.target.value)}
            placeholder="대체자 이름 (예: 김원필)"
            className="h-9 rounded-xl border-0 bg-[var(--totd-gray-100)] text-[13px] shadow-none"
          />
          <p className="pt-1 text-[11px] font-semibold text-[#4E5968]">
            상대 근무일 (선택)
          </p>
          <Input
            type="date"
            value={swapDate ?? ""}
            onChange={(e) => onSwapDateChange?.(e.target.value)}
            className="h-9 rounded-xl border-0 bg-[var(--totd-gray-100)] text-[13px] shadow-none"
          />
        </div>
      ) : null}
      <Button
        type="button"
        disabled={isSwap && !swapWith.trim()}
        className="h-9 w-full gap-2 rounded-xl border border-[var(--totd-accent-border)] bg-[var(--totd-accent-wash-2)] text-[12px] font-semibold text-[var(--totd-blue-press)] hover:bg-[var(--totd-soft)] disabled:opacity-40"
        onClick={() => void onCopy()}
      >
        {copied ? (
          <Check className="size-3.5" />
        ) : (
          <Copy className="size-3.5" />
        )}
        {copied ? "복사됨" : `${leaveFormTitle(kind)} 복사`}
      </Button>
    </div>
  );
}
