"use client";

import { useMemo } from "react";
import {
  DEFAULT_PLAN_DAY_START,
  PLAN_SLOT_MINUTES,
  PLAN_TIMELINE_END,
  autoPlacePlanBlocks,
  hmToMinutes,
  minutesToHm,
  timelineTicks,
} from "@/lib/plan-blocks";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PlanBlockChips } from "@/components/task-plan-block-picker";

const PX_PER_SLOT = 28;

type Props = {
  tasks: Task[];
  viewDay: string;
};

export function TodayPlanBlocksPanel({ tasks, viewDay }: Props) {
  const { placements, fixed } = useMemo(
    () => autoPlacePlanBlocks(tasks, viewDay),
    [tasks, viewDay],
  );

  const dayStart = hmToMinutes(DEFAULT_PLAN_DAY_START);
  const dayEnd = hmToMinutes(PLAN_TIMELINE_END);
  const ticks = timelineTicks(DEFAULT_PLAN_DAY_START, "13:00");
  const laneHeight =
    ((dayEnd - dayStart) / PLAN_SLOT_MINUTES) * PX_PER_SLOT;

  function topForHm(hm: string): number {
    return ((hmToMinutes(hm) - dayStart) / PLAN_SLOT_MINUTES) * PX_PER_SLOT;
  }

  function heightForBlocks(blocks: number): number {
    return blocks * PX_PER_SLOT;
  }

  if (placements.length === 0 && fixed.length === 0) {
    return (
      <div className="mx-2 rounded-2xl bg-[#F9FAFB] px-4 py-8 text-center">
        <p className="text-[14px] font-semibold text-[#191F28]">
          실행 블록이 없어요
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-[#8B95A1]">
          <strong className="font-semibold text-[#4E5968]">리스트</strong> 탭에서
          할 일을 적고 시계 아이콘으로
          <br />
          15·30·45·60분을 넣으면 {DEFAULT_PLAN_DAY_START}부터 배치돼요.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-2 overflow-hidden rounded-2xl bg-white ring-1 ring-[#F2F4F6] dark:bg-[#171a21] dark:ring-white/[0.08]">
      <p className="border-b border-[#F2F4F6] px-3 py-2 text-[11px] text-[#8B95A1]">
        {DEFAULT_PLAN_DAY_START} 시작 · 고정 일정은 비켜 감 · 순위 순 자동 배치
      </p>
      <div className="max-h-[min(52vh,420px)] overflow-y-auto">
      <div className="grid grid-cols-[40px_1fr]">
        <div className="relative border-r border-[#F2F4F6]" style={{ height: laneHeight }}>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-1 text-[9px] font-semibold tabular-nums text-[#8B95A1]"
              style={{ top: topForHm(t) }}
            >
              {t}
            </span>
          ))}
        </div>
        <div
          className="relative bg-[repeating-linear-gradient(to_bottom,transparent,transparent_27px,#F2F4F6_27px,#F2F4F6_28px)]"
          style={{ height: laneHeight }}
        >
          {fixed.map((f) => (
            <div
              key={f.taskId}
              className="absolute right-1 left-1 rounded-lg border border-[#D4C4FF] bg-[#F3EEFF] px-2 py-1 text-[10px] font-semibold text-[#5B35D5]"
              style={{
                top: topForHm(minutesToHm(f.start)),
                height: Math.max(
                  18,
                  ((f.end - f.start) / PLAN_SLOT_MINUTES) * PX_PER_SLOT,
                ),
              }}
            >
              <span className="line-clamp-2">{f.title}</span>
              <span className="text-[9px] font-medium opacity-80">고정</span>
            </div>
          ))}
          {placements.map((p) => {
            const half = p.blocks % 1 >= 0.5;
            return (
              <div
                key={p.taskId}
                className={cn(
                  "absolute right-1 left-1 rounded-lg border px-2 py-1 text-[10px] font-semibold text-[#1B3A66]",
                  half && p.blocks < 1
                    ? "border-dashed border-[#C5DCFF] bg-[#EDF5FF]"
                    : "border-[#C5DCFF] bg-[#DCEBFF]",
                )}
                style={{
                  top: topForHm(p.startHm),
                  height: Math.max(16, heightForBlocks(p.blocks)),
                }}
              >
                <div className="flex items-start gap-1">
                  {p.listRank != null && p.listRank > 0 ? (
                    <span className="rounded bg-[#191F28] px-1 text-[9px] font-extrabold text-white tabular-nums">
                      {p.listRank}
                    </span>
                  ) : null}
                  <span className="line-clamp-2 min-w-0 flex-1">{p.title}</span>
                </div>
                <span className="mt-0.5 block text-[9px] font-medium text-[#6B7684] tabular-nums">
                  {p.startHm}–{p.endHm} · {p.blocks}블록
                </span>
              </div>
            );
          })}
        </div>
      </div>
      </div>
      {placements.length > 0 ? (
        <ul className="border-t border-[#F2F4F6] px-3 py-2">
          {placements.map((p) => (
            <li
              key={`sum-${p.taskId}`}
              className="flex items-center gap-2 py-1 text-[11px]"
            >
              <PlanBlockChips blocks={p.blocks} />
              <span className="min-w-0 flex-1 truncate font-medium text-[#4E5968]">
                {p.title}
              </span>
              <span className="shrink-0 tabular-nums text-[#8B95A1]">
                {p.startHm}–{p.endHm}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}