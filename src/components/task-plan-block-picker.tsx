"use client";

import { useState } from "react";
import { Timer } from "lucide-react";
import { PLAN_BLOCK_PRESETS } from "@/lib/plan-blocks";
import { cn } from "@/lib/utils";

export function PlanBlockChips({
  blocks,
  className,
}: {
  blocks: number | null | undefined;
  className?: string;
}) {
  const n = blocks ?? 0;
  if (n <= 0) return null;
  const full = Math.floor(n);
  const half = n - full >= 0.5;
  return (
    <span
      className={cn("inline-flex items-end gap-0.5", className)}
      title={`${n}블록`}
      aria-hidden
    >
      {Array.from({ length: full }).map((_, i) => (
        <span
          key={`f-${i}`}
          className="w-[7px] rounded-[2px] bg-[#3182F6] opacity-90"
          style={{ height: 12 }}
        />
      ))}
      {half ? (
        <span
          className="w-[7px] rounded-[2px] border border-dashed border-[#3182F6] bg-[#EBF4FF]"
          style={{ height: 6 }}
        />
      ) : null}
    </span>
  );
}

type PickerProps = {
  blocks: number | null | undefined;
  disabled?: boolean;
  onPick: (blocks: number | null) => void | Promise<void>;
};

export function TaskPlanBlockPicker({ blocks, disabled, onPick }: PickerProps) {
  const [open, setOpen] = useState(false);
  const has = (blocks ?? 0) > 0;

  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-[5px]",
          has || open
            ? "text-[#3182F6] hover:bg-[#EBF4FF]"
            : "text-[#B0B8C1] hover:bg-black/[0.04] hover:text-[#4E5968]",
        )}
        title={has ? `실행 ${blocks}블록` : "실행 블록"}
        aria-label="실행 블록"
        aria-expanded={open}
      >
        <Timer className="size-3" />
      </button>
      {open ? (
        <div
          className="absolute top-full right-0 z-20 mt-1 w-[min(200px,calc(100vw-3rem))] rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-black/[0.06] dark:bg-[#1f242d]"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="mb-1 px-1 text-[9px] font-bold text-[#8B95A1]">
            30분 = 1블록
          </p>
          <div className="grid grid-cols-2 gap-0.5">
            {PLAN_BLOCK_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  void onPick(p.blocks);
                }}
                className={cn(
                  "rounded-lg py-1.5 text-[11px] font-bold",
                  blocks === p.blocks
                    ? "bg-[#3182F6] text-white"
                    : "bg-[#F9FAFB] text-[#4E5968] hover:bg-[#EBF4FF]",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          {has ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                void onPick(null);
              }}
              className="mt-1 w-full rounded-lg py-1 text-[10px] font-semibold text-[#8B95A1] hover:bg-[#F2F4F6]"
            >
              블록 해제
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}