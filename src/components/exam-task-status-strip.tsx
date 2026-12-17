"use client";

import { useEffect, useId, useRef, useState } from "react";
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const addId = useId();
  const log = task.examStatusLog ?? [];
  const labels = log.map((e) => chipNameById.get(e.chipId) ?? "?");
  const currentLabel = labels.length > 0 ? labels[labels.length - 1]! : null;

  useEffect(() => {
    if (!addOpen) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      const el = rootRef.current;
      if (!el || !(e.target instanceof Node) || el.contains(e.target)) return;
      setAddOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
    };
  }, [addOpen]);

  if (statusChips.length === 0 && labels.length === 0) return null;

  async function appendChip(chipId: string) {
    await patchExamTaskLogStatus(task.id, chipId);
    setAddOpen(false);
    await onUpdated();
  }

  return (
    <div ref={rootRef} className="relative mt-1 flex flex-wrap items-center gap-1">
      {currentLabel ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setHistoryOpen((v) => !v)}
          className={cn(
            "inline-flex max-w-full items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold",
            "bg-[#EDF5FF] text-[#3182F6] ring-1 ring-[#3182F6]/20",
          )}
          aria-expanded={historyOpen}
        >
          <span className="truncate">{currentLabel}</span>
          {labels.length > 1 ? (
            <ChevronDown
              className={cn(
                "size-3 shrink-0 opacity-70 transition-transform",
                historyOpen && "rotate-180",
              )}
            />
          ) : null}
        </button>
      ) : (
        <span className="text-[10px] font-semibold text-[#C4CAD2]">기록 없음</span>
      )}

      {statusChips.length > 0 ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setAddOpen((v) => !v);
            setHistoryOpen(false);
          }}
          className={cn(
            "grid size-6 place-items-center rounded-md text-[#6E44FF]",
            addOpen
              ? "bg-[#F3EEFF] ring-1 ring-[#6E44FF]/25"
              : "bg-[#F9FAFB] ring-1 ring-[#E5E8EB] hover:bg-[#F3EEFF]",
          )}
          aria-expanded={addOpen}
          aria-controls={addId}
          title="기록 추가"
        >
          <Plus className="size-3.5" strokeWidth={2.5} />
        </button>
      ) : null}

      {historyOpen && labels.length > 0 ? (
        <div className="flex w-full flex-wrap items-center gap-1 py-0.5">
          {labels.map((name, i) => {
            const isCurrent = i === labels.length - 1;
            return (
              <span key={`${task.id}-hist-${i}`} className="inline-flex items-center">
                {i > 0 ? (
                  <span className="mx-0.5 text-[9px] text-[#D1D6DB]">→</span>
                ) : null}
                <span
                  className={cn(
                    "rounded-md px-1.5 py-0.5 text-[10px] font-semibold break-words",
                    isCurrent
                      ? "bg-[#EDF5FF] text-[#3182F6] ring-1 ring-[#3182F6]/15"
                      : "bg-[#F2F4F6] text-[#8B95A1]",
                  )}
                >
                  {name}
                </span>
              </span>
            );
          })}
        </div>
      ) : null}

      {addOpen ? (
        <div
          id={addId}
          className="absolute top-full left-0 z-30 mt-1 w-[min(calc(100vw-2.5rem),220px)] rounded-xl bg-white p-1.5 shadow-[0_8px_24px_rgba(25,31,40,0.12)] ring-1 ring-[#F2F4F6]"
        >
          <p className="mb-1 px-0.5 text-[9px] font-bold text-[#B0B8C1]">
            탭하면 바로 추가
          </p>
          <div className="grid grid-cols-2 gap-0.5">
            {statusChips.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={disabled}
                onClick={() => void appendChip(c.id)}
                className="min-h-[28px] rounded-lg bg-[#FAFAFC] px-1 py-0.5 text-[10px] leading-tight font-semibold break-words text-[#4E5968] hover:bg-[#F3EEFF] hover:text-[#6E44FF] disabled:opacity-40"
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}