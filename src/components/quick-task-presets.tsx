"use client";

import { useMemo } from "react";
import { Check, Plus } from "lucide-react";
import type { ChecklistTemplate, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  todayTasks: Task[];
  templates: ChecklistTemplate[];
  onQuickAdd: (template: ChecklistTemplate) => void;
};

export function QuickTaskPresets({
  todayTasks,
  templates,
  onQuickAdd,
}: Props) {
  const todayTitleSet = useMemo(
    () => new Set(todayTasks.map((t) => t.title.trim())),
    [todayTasks],
  );

  if (templates.length === 0) return null;

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 px-5 pb-2"
      aria-label="자주 하는 일 빠른 추가"
    >
      {templates.map((t) => {
        const alreadyToday = todayTitleSet.has(t.label.trim());
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onQuickAdd(t)}
            title={`클릭해서 '${t.label}' 바로 추가`}
            className={cn(
              "inline-flex h-7 max-w-full items-center gap-1 rounded-full border px-3 text-[12px] font-semibold transition-all active:scale-95",
              alreadyToday
                ? "border-[#D4E7FF] bg-[#EDF5FF] text-[#1B64DA] hover:bg-[#E1EEFF] dark:border-[#2B4160] dark:bg-[#1E2C40] dark:text-[#7BB4FF]"
                : "border-[#E5E8EB] bg-white text-[#333D4B] hover:border-[#3182F6]/40 hover:bg-[#F7FAFF] dark:border-white/10 dark:bg-[#1E232B] dark:text-[#D5DCE4]",
            )}
          >
            {alreadyToday ? (
              <Check className="size-3 shrink-0 text-[#3182F6]" />
            ) : (
              <Plus className="size-3 shrink-0 text-[#8B95A1]" />
            )}
            <span className="truncate">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
