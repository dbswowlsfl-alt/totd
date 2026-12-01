"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Check, Clock, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ChecklistTemplate, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type QuickAddPayload = {
  title: string;
  startTime: string;
  endTime: string;
};

type Props = {
  todayTasks: Task[];
  templates: ChecklistTemplate[];
  onQuickAdd: (payload: QuickAddPayload) => void;
  trailingAction?: ReactNode;
};

export function QuickTaskPresets({
  todayTasks,
  templates,
  onQuickAdd,
  trailingAction,
}: Props) {
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");

  const todayTitleSet = useMemo(
    () => new Set(todayTasks.map((t) => t.title.trim())),
    [todayTasks],
  );

  const picking = useMemo(
    () => templates.find((t) => t.id === pickingId) ?? null,
    [templates, pickingId],
  );

  if (templates.length === 0 && !trailingAction) return null;

  function handleBubbleClick(t: ChecklistTemplate) {
    if (t.askTime) {
      if (pickingId === t.id) {
        setPickingId(null);
      } else {
        setPickingId(t.id);
        setStartTime(t.startTime);
        setEndTime(t.endTime);
      }
      return;
    }
    onQuickAdd({
      title: t.taskTitle || t.label,
      startTime: t.startTime,
      endTime: t.endTime,
    });
  }

  function submitTimedBubble(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!picking) return;
    onQuickAdd({
      title: picking.taskTitle || picking.label,
      startTime,
      endTime: startTime ? endTime : "",
    });
    setPickingId(null);
    setStartTime("");
    setEndTime("");
  }

  return (
    <div className="space-y-1.5 px-5 pb-2">
      <div
        className="flex items-center justify-between gap-2"
        aria-label="자주 하는 일 빠른 추가"
      >
        <div className="flex flex-wrap items-center gap-1.5">
        {templates.map((t) => {
          const targetTitle = (t.taskTitle || t.label).trim();
          const alreadyToday = todayTitleSet.has(targetTitle);
          const isOpen = pickingId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleBubbleClick(t)}
              aria-expanded={t.askTime ? isOpen : undefined}
              title={
                t.askTime
                  ? `클릭해서 '${targetTitle}' 시간대 지정 후 추가`
                  : `클릭해서 '${targetTitle}' 바로 추가`
              }
              className={cn(
                "inline-flex h-7 max-w-full items-center gap-1 rounded-full border px-3 text-[12px] font-semibold transition-all active:scale-95",
                isOpen
                  ? "border-[#6E44FF] bg-[#6E44FF] text-white shadow-[0_1px_4px_rgba(110,68,255,0.28)]"
                  : alreadyToday
                    ? "border-[#D4E7FF] bg-[#EDF5FF] text-[#1B64DA] hover:bg-[#E1EEFF] dark:border-[#2B4160] dark:bg-[#1E2C40] dark:text-[#7BB4FF]"
                    : "border-[#E5E8EB] bg-white text-[#333D4B] hover:border-[#3182F6]/40 hover:bg-[#F7FAFF] dark:border-white/10 dark:bg-[#1E232B] dark:text-[#D5DCE4]",
              )}
            >
              {isOpen ? (
                <Clock className="size-3 shrink-0" />
              ) : alreadyToday ? (
                <Check className="size-3 shrink-0 text-[#3182F6]" />
              ) : t.askTime ? (
                <Clock className="size-3 shrink-0 text-[#6E44FF]" />
              ) : (
                <Plus className="size-3 shrink-0 text-[#8B95A1]" />
              )}
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
        </div>
        {trailingAction ? (
          <div className="shrink-0">{trailingAction}</div>
        ) : null}
      </div>

      {picking ? (
        <form
          onSubmit={submitTimedBubble}
          className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#F8F5FF] px-2.5 py-1.5 ring-1 ring-[#E4DAFF] dark:bg-[#231F32] dark:ring-white/10"
        >
          <span className="shrink-0 text-[11px] font-extrabold text-[#6E44FF]">
            {picking.taskTitle || picking.label}
          </span>
          <div className="flex items-center gap-1">
            <Input
              type="time"
              value={startTime}
              onChange={(event) => {
                const val = event.target.value;
                setStartTime(val);
                if (!val) setEndTime("");
              }}
              className="h-7 w-[6.2rem] rounded-lg border-0 bg-white px-1.5 text-[11px] tabular-nums text-[#191F28] shadow-none"
              aria-label={`${picking.label} 시작 시각`}
            />
            <span className="text-[11px] font-bold text-[#9B8AFB]">~</span>
            <Input
              type="time"
              value={endTime}
              disabled={!startTime}
              onChange={(event) => setEndTime(event.target.value)}
              className="h-7 w-[6.2rem] rounded-lg border-0 bg-white px-1.5 text-[11px] tabular-nums text-[#191F28] shadow-none disabled:opacity-40"
              aria-label={`${picking.label} 종료 시각`}
            />
          </div>
          <Button
            type="submit"
            className="ml-auto h-7 rounded-lg bg-[#6E44FF] px-2.5 text-[11px] font-bold text-white hover:bg-[#5B32E6]"
          >
            추가
          </Button>
          <button
            type="button"
            onClick={() => setPickingId(null)}
            aria-label="닫기"
            className="grid size-6 shrink-0 place-items-center rounded-full text-[#8B95A1] hover:bg-white"
          >
            <X className="size-3.5" />
          </button>
        </form>
      ) : null}
    </div>
  );
}
