"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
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
  const [addOpen, setAddOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(true);
  const log = task.examStatusLog ?? [];
  const labels = log.map((e) => chipNameById.get(e.chipId) ?? "?");

  if (statusChips.length === 0 && labels.length === 0) return null;

  return (
    <div className="mt-1.5 border-t border-dashed border-[#E5E8EB]/80 pt-1.5">
      {labels.length > 0 ? (
        <div className="mb-1">
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="mb-1 flex w-full items-center justify-between text-[10px] font-bold text-[#B0B8C1]"
          >
            <span>기록 {labels.length}</span>
            <ChevronDown
              className={cn(
                "size-3 transition-transform",
                !logOpen && "-rotate-90",
              )}
            />
          </button>
          {logOpen ? (
            <ol className="space-y-0.5 pl-0.5">
              {labels.map((name, i) => (
                <li
                  key={`${task.id}-log-${i}`}
                  className="flex gap-1.5 text-[11px] leading-snug text-[#4E5968]"
                >
                  <span className="shrink-0 font-bold tabular-nums text-[#B0B8C1]">
                    {i + 1}.
                  </span>
                  <span className="min-w-0 break-words font-semibold text-[#6E44FF]">
                    {name}
                  </span>
                  {i < labels.length - 1 ? (
                    <span className="sr-only">다음 단계</span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[11px] leading-snug text-[#8B95A1]">
              {labels.slice(-3).join(" → ")}
              {labels.length > 3 ? " …" : ""}
            </p>
          )}
        </div>
      ) : null}

      {statusChips.length > 0 ? (
        <>
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md py-0.5 text-[11px] font-bold text-[#6E44FF]"
          >
            <Plus className="size-3" />
            기록 추가
            <ChevronDown
              className={cn(
                "size-3 text-[#B0B8C1] transition-transform",
                addOpen && "rotate-180",
              )}
            />
          </button>
          {addOpen ? (
            <div className="mt-1 grid grid-cols-2 gap-1">
              {statusChips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    void patchExamTaskLogStatus(task.id, c.id).then(onUpdated)
                  }
                  className="min-h-[32px] rounded-lg bg-white px-1.5 py-1 text-[11px] font-semibold break-words text-[#6E44FF] ring-1 ring-[#6E44FF]/15 hover:bg-[#F3EEFF] disabled:opacity-40"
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