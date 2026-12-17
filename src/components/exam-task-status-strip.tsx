"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { patchExamTaskLogStatus } from "@/lib/client-api";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type Chip = { id: string; name: string };

type Props = {
  task: Task;
  statusChips: Chip[];
  chipNameById: Map<string, string>;
  disabled?: boolean;
  onUpdated: () => void | Promise<void>;
};

export function ExamTaskStatusStrip({
  task,
  statusChips,
  chipNameById,
  disabled,
  onUpdated,
}: Props) {
  const [open, setOpen] = useState(false);
  const log = task.examStatusLog ?? [];
  const labels = log.map((e) => chipNameById.get(e.chipId) ?? "?");

  if (statusChips.length === 0 && labels.length === 0) return null;

  return (
    <div className="mt-2 border-t border-dashed border-[#E5E8EB] pt-2">
      {labels.length > 0 ? (
        <div className="mb-2 overflow-x-auto rounded-lg bg-[#F9FAFB] px-2 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex min-w-min items-center gap-1.5">
            <span className="shrink-0 text-[11px] font-bold text-[#8B95A1]">
              기록
            </span>
            {labels.map((name, i) => (
              <span
                key={`${task.id}-log-${i}`}
                className="inline-flex shrink-0 items-center gap-1.5"
              >
                {i > 0 ? (
                  <span className="text-[#C4CAD2]" aria-hidden>
                    →
                  </span>
                ) : null}
                <span className="rounded-full bg-[#F3EEFF] px-2.5 py-1 text-[11px] font-semibold text-[#6E44FF]">
                  {name}
                </span>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {statusChips.length > 0 ? (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg py-1 text-left text-[12px] font-bold text-[#6E44FF]"
          >
            상태 기록 추가
            <ChevronDown
              className={cn(
                "size-4 text-[#8B95A1] transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
          {open ? (
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {statusChips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    void patchExamTaskLogStatus(task.id, c.id).then(onUpdated)
                  }
                  className="min-h-[36px] rounded-xl bg-white px-2 py-1.5 text-[12px] font-semibold text-[#6E44FF] ring-1 ring-[#6E44FF]/20 hover:bg-[#F3EEFF] disabled:opacity-40"
                >
                  {c.name}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}