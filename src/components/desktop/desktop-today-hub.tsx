"use client";

import { desktopTodayStats } from "@/lib/desktop-agenda";
import type { Task } from "@/lib/types";

type Props = {
  tasks: Task[];
  viewDay: string;
};

/** PC 가운데 열 상단 — 한 줄로 오늘 진행·미배치·다음 할 일 */
export function DesktopTodayHub({ tasks, viewDay }: Props) {
  const stats = desktopTodayStats(tasks, viewDay);

  return (
    <div
      className="mx-5 mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-[#F7F8FA] px-3 py-2 text-[12px] font-medium text-[#4E5968] dark:bg-white/[0.04] dark:text-[#9AA4B2]"
      aria-label="오늘 요약"
    >
      <span className="tabular-nums">
        완료{" "}
        <span className="font-semibold text-[#191F28] dark:text-[#E8ECF2]">
          {stats.doneCount}/{stats.totalCount}
        </span>
      </span>
      <span className="text-[#D1D6DB] dark:text-white/15" aria-hidden>
        ·
      </span>
      <span className="tabular-nums">
        미배치{" "}
        <span
          className={
            stats.unplacedCount > 0
              ? "font-semibold text-[#3182F6]"
              : "font-semibold text-[#191F28] dark:text-[#E8ECF2]"
          }
        >
          {stats.unplacedCount}개
        </span>
      </span>
      {stats.nextTitle ? (
        <>
          <span className="text-[#D1D6DB] dark:text-white/15" aria-hidden>
            ·
          </span>
          <span className="min-w-0 truncate">
            다음{" "}
            <span
              className="font-semibold text-[#191F28] dark:text-[#E8ECF2]"
              title={stats.nextTitle}
            >
              {stats.nextTitle}
            </span>
          </span>
        </>
      ) : null}
    </div>
  );
}