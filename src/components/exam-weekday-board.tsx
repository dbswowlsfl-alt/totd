"use client";

import { useMemo } from "react";
import { buildExamWeekdayRows } from "@/lib/exam-weekday-grid";
import { formatKoreanDateShort } from "@/lib/time";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLS = ["월", "화", "수", "목", "금"] as const;

type Props = {
  occurrenceDate: string;
  viewDate: string;
  tasks: Task[];
  onPickDate: (dateKey: string) => void;
  onOpenExamDayChecklist: () => void;
};

function cellSummary(tasks: Task[]) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  return { total, done };
}

export function ExamWeekdayBoard({
  occurrenceDate,
  viewDate,
  tasks,
  onPickDate,
  onOpenExamDayChecklist,
}: Props) {
  const rows = useMemo(
    () => buildExamWeekdayRows(occurrenceDate, tasks),
    [occurrenceDate, tasks],
  );

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_7.5rem] gap-px rounded-xl border border-[#E5E8EB] bg-[#E5E8EB] text-[12px]">
        {COLS.map((label) => (
          <div
            key={label}
            className="bg-[#F7F8FA] px-2 py-2 text-center text-[12px] font-semibold text-[#6B7684]"
          >
            {label}
          </div>
        ))}
        <div className="bg-[#F2F4F6] px-1 py-2 text-center text-[11px] font-medium text-[#6B7684]">
          시험일
        </div>

        {rows.flatMap((row) => [
          ...row.cells.map((cell, colIdx) => {
              const { total, done } = cellSummary(cell.tasks);
              const active = cell.day?.dateKey === viewDate;
              const dateKey = cell.day?.dateKey;
              return (
                <button
                  key={`${row.weekIndex}-${colIdx}`}
                  type="button"
                  disabled={!dateKey}
                  onClick={() => dateKey && onPickDate(dateKey)}
                  className={cn(
                    "flex min-h-[88px] flex-col items-stretch bg-white p-2 text-left transition-colors disabled:cursor-default disabled:opacity-50",
                    active && "bg-[#FAFBFC] outline outline-1 -outline-offset-1 outline-[#D1D6DB]",
                    cell.isScoreRelease && "bg-[#FFF8ED]",
                  )}
                >
                  <div className="mb-1 flex items-baseline justify-between gap-1">
                    <span className="text-[11px] font-medium text-[#8B95A1]">
                      {row.rowLabel.split(" ")[0]}
                    </span>
                    {dateKey ? (
                      <span className="text-[11px] font-semibold tabular-nums text-[#4E5968]">
                        {formatKoreanDateShort(dateKey).slice(5)}
                      </span>
                    ) : null}
                  </div>
                  {cell.isScoreRelease ? (
                    <span className="mb-1 text-[11px] font-semibold text-[#F59E0B]">
                      성적발표일
                    </span>
                  ) : null}
                  {total === 0 ? (
                    <span className="mt-auto text-[11px] text-[#B0B8C1]">—</span>
                  ) : (
                    <ul className="mt-auto flex flex-col gap-0.5">
                      {cell.tasks.slice(0, 4).map((t) => (
                        <li
                          key={t.id}
                          className={cn(
                            "truncate text-[11px] leading-snug",
                            t.status === "done"
                              ? "text-[#8B95A1] line-through"
                              : "font-medium text-[#191F28]",
                          )}
                          title={t.title}
                        >
                          {t.title}
                        </li>
                      ))}
                      {total > 4 ? (
                        <li className="text-[11px] font-medium text-[#6B7684]">
                          +{total - 4}개
                        </li>
                      ) : null}
                    </ul>
                  )}
                  {total > 0 ? (
                    <span className="mt-1 text-[11px] font-medium tabular-nums text-[#6B7684]">
                      {done}/{total}
                    </span>
                  ) : null}
                </button>
              );
            }),
          <button
            key={`exam-col-${row.weekIndex}`}
            type="button"
            onClick={onOpenExamDayChecklist}
            className={cn(
              "flex min-h-[88px] flex-col items-center justify-center bg-[#F7F8FA] p-2 text-center text-[11px] font-medium text-[#6B7684] transition-colors hover:bg-[#EFF2F6]",
              row.weekIndex === 2 && "font-medium text-[#4E5968]",
            )}
          >
            {row.weekIndex === 2 ? (
              <>
                <span>체크리스트</span>
                <span className="mt-1 text-[10px] font-normal text-[#8B95A1]">
                  인수인계·당일
                </span>
              </>
            ) : (
              <span className="text-[#B0B8C1]">·</span>
            )}
          </button>,
        ])}
      </div>
      <p className="mt-2 px-1 text-[12px] text-[#8B95A1]">
        셀을 누르면 그날 업무 목록으로 이동합니다. 시험일 열은 xlsx 체크리스트를
        import 해 두고 당일 체크합니다.
      </p>
    </div>
  );
}