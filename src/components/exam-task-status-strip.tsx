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

const LOG_COLLAPSE_AT = 4;

export function ExamTaskStatusStrip({
  task,
  statusChips,
  chipNameById,
  disabled,
  onUpdated,
}: Props) {
  const [addOpen, setAddOpen] = useState(false);
  const [logExpanded, setLogExpanded] = useState(false);
  const log = task.examStatusLog ?? [];
  const labels = log.map((e) => chipNameById.get(e.chipId) ?? "?");

  if (statusChips.length === 0 && labels.length === 0) return null;

  const needsLogCollapse = labels.length > LOG_COLLAPSE_AT;
  const visibleLabels =
    needsLogCollapse && !logExpanded ? labels.slice(-LOG_COLLAPSE_AT) : labels;
  const hiddenLogCount =
    needsLogCollapse && !logExpanded
      ? labels.length - LOG_COLLAPSE_AT
      : 0;

  return (
    <div className="mt-1.5 border-t border-dashed border-[#E5E8EB]/80 pt-1.5">
      {labels.length > 0 ? (
        <div className="mb-1">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-0.5 text-[10px] font-bold text-[#B0B8C1]">
              기록
            </span>
            {hiddenLogCount > 0 ? (
              <button
                type="button"
                onClick={() => setLogExpanded(true)}
                className="rounded-md bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-bold text-[#6B7684]"
              >
                +{hiddenLogCount}
              </button>
            ) : null}
            {visibleLabels.map((name, i) => (
              <span
                key={`${task.id}-log-${i}`}
                className="inline-flex max-w-full items-center gap-1"
              >
                {i > 0 || hiddenLogCount > 0 ? (
                  <span className="text-[10px] text-[#D1D6DB]" aria-hidden>
                    →
                  </span>
                ) : null}
                <span className="truncate rounded-md bg-[#F3EEFF] px-1.5 py-0.5 text-[10px] font-semibold text-[#6E44FF]">
                  {name}
                </span>
              </span>
            ))}
            {needsLogCollapse && logExpanded ? (
              <button
                type="button"
                onClick={() => setLogExpanded(false)}
                className="text-[10px] font-bold text-[#8B95A1] underline underline-offset-2"
              >
                접기
              </button>
            ) : null}
          </div>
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
                  className="min-h-[32px] rounded-lg bg-white px-1.5 py-1 text-[11px] font-semibold text-[#6E44FF] ring-1 ring-[#6E44FF]/15 hover:bg-[#F3EEFF] disabled:opacity-40"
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