"use client";

import { patchExamTaskLogStatus } from "@/lib/client-api";
import type { Task } from "@/lib/types";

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
  const log = task.examStatusLog ?? [];
  const labels = log.map((e) => chipNameById.get(e.chipId) ?? "?");

  if (statusChips.length === 0 && labels.length === 0) return null;

  return (
    <div className="mt-2 space-y-1.5 border-t border-dashed border-[#E5E8EB] pt-2">
      {labels.length > 0 ? (
        <p className="flex flex-wrap items-center gap-1 text-[10.5px] leading-snug font-medium text-[#6B7684]">
          <span className="shrink-0 font-bold text-[#8B95A1]">기록</span>
          {labels.map((name, i) => (
            <span key={`${task.id}-log-${i}`} className="inline-flex items-center gap-1">
              {i > 0 ? <span className="text-[#C4CAD2]">→</span> : null}
              <span className="rounded-full bg-[#F3EEFF] px-2 py-0.5 font-semibold text-[#6E44FF]">
                {name}
              </span>
            </span>
          ))}
        </p>
      ) : null}
      {statusChips.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {statusChips.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={disabled}
              onClick={() => void patchExamTaskLogStatus(task.id, c.id).then(onUpdated)}
              className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-bold text-[#6E44FF] ring-1 ring-[#6E44FF]/25 hover:bg-[#F3EEFF] disabled:opacity-40"
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}