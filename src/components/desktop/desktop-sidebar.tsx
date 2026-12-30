"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  GraduationCap,
  Moon,
  Settings,
  Smartphone,
  StickyNote,
  Sun,
  SunMedium,
} from "lucide-react";
import {
  minutesUntilShiftEnd,
  WorkShiftClock,
} from "@/components/desktop/work-shift-clock";
import { agendaTimeLabel, pickAgendaTasks } from "@/lib/desktop-agenda";
import { isSchedulableWorkForm, workScheduleSegments } from "@/lib/work-schedule";
import { desktopShiftProgress } from "@/lib/desktop-work-shift-progress";
import { isPlanMealTask } from "@/lib/plan-meal";
import { fetchTaskLabels } from "@/lib/client-api";
import { isFullDayLeave, WORK_FORM_LABEL } from "@/lib/schedule";
import { TASK_LABELS_UPDATED_EVENT } from "@/lib/task-label-colors";
import type { ThemeMode } from "@/lib/settings";
import {
  formatKstClock,
  formatKoreanDate,
  formatNowKstHms,
} from "@/lib/time";
import type { DayLog } from "@/lib/types";
import { cn } from "@/lib/utils";

export type DesktopTab = "today" | "exam" | "calendar" | "settings";

const NAV_ITEMS: {
  id: DesktopTab;
  label: string;
  icon: typeof SunMedium;
}[] = [
  { id: "today", label: "오늘", icon: SunMedium },
  { id: "exam", label: "시험일", icon: GraduationCap },
  { id: "calendar", label: "캘린더", icon: CalendarDays },
  { id: "settings", label: "설정", icon: Settings },
];

type WorkStatus = {
  label: string;
  dotClass: string;
  detail: string;
};

/** 출근 전 / 근무 중 / 퇴근 완료 / 휴무 — 보던 날짜의 DayLog 기준 */
function resolveWorkStatus(day: DayLog | null): WorkStatus {
  if (!day) {
    return { label: "불러오는 중", dotClass: "bg-[#B0B8C1]", detail: "" };
  }
  const formLabel = WORK_FORM_LABEL[day.workForm] ?? "일근";
  const inText = day.clockInAt ? `출근 ${formatKstClock(day.clockInAt)}` : "";
  const outText = day.clockOutAt ? `퇴근 ${formatKstClock(day.clockOutAt)}` : "";

  if (day.clockInAt && isFullDayLeave(day.workForm)) {
    return { label: "휴무", dotClass: "bg-[#F5B942]", detail: formLabel };
  }
  if (day.clockOutAt) {
    return {
      label: "퇴근 완료",
      dotClass: "bg-[#8B95A1]",
      detail: [inText, outText].filter(Boolean).join(" · ") || formLabel,
    };
  }
  if (day.clockInAt) {
    return {
      label: "근무 중",
      dotClass: "bg-[#3182F6]",
      detail: `${inText} · ${formLabel}`,
    };
  }
  return { label: "출근 전", dotClass: "bg-[#B0B8C1]", detail: formLabel };
}

type Props = {
  tab: DesktopTab;
  onTabChange: (tab: DesktopTab) => void;
  today: string | null;
  day: DayLog | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  stickyOpen: boolean;
  onToggleSticky: () => void;
  onAgendaTaskFocus: (taskId: string) => void;
};

export function DesktopSidebar({
  tab,
  onTabChange,
  today,
  day,
  theme,
  onToggleTheme,
  stickyOpen,
  onToggleSticky,
  onAgendaTaskFocus,
}: Props) {
  const [clock, setClock] = useState<string | null>(null);
  const [widePane] = useState(true);
  const [taskLabels, setTaskLabels] = useState<
    { id: string; name: string; color: string }[]
  >([]);

  useEffect(() => {
    const tick = () => setClock(formatNowKstHms());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void fetchTaskLabels()
        .then((labels) => {
          if (!cancelled) setTaskLabels(labels);
        })
        .catch(() => {
          if (!cancelled) setTaskLabels([]);
        });
    };
    load();
    window.addEventListener(TASK_LABELS_UPDATED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(TASK_LABELS_UPDATED_EVENT, load);
    };
  }, []);

  const labelById = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const label of taskLabels) map.set(label.id, label);
    return map;
  }, [taskLabels]);

  const status = resolveWorkStatus(day);
  const dateLabel = today ? formatKoreanDate(today) : "";
  const clockHm = clock?.slice(0, 5) ?? formatNowKstHms().slice(0, 5);
  const hasMealInPool = (day?.tasks ?? []).some(
    (t) => isPlanMealTask(t) && t.status !== "done",
  );
  const shiftProgress =
    today && day?.workForm
      ? desktopShiftProgress({
          nowHm: clockHm,
          dateKey: day.date,
          workForm: day.workForm,
          clockInAt: day.clockInAt,
          clockOutAt: day.clockOutAt,
          hasMealInPool,
        })
      : null;

  // 오늘 완료 진행률 — 식사 블록(plan meal)은 목록처럼 제외하고 센다
  const progressTasks = (day?.tasks ?? []).filter(
    (task) => !isPlanMealTask(task),
  );
  const totalCount = progressTasks.length;
  const doneCount = progressTasks.filter(
    (task) => task.status === "done",
  ).length;

  const viewDay = day?.date ?? today ?? "";
  const workSegments =
    day && isSchedulableWorkForm(day.workForm)
      ? workScheduleSegments(day.workForm, day.date)
      : [];
  const nowHm = clock ? clock.slice(0, 5) : "00:00";
  const remainMin =
    day?.clockInAt && !day.clockOutAt && workSegments.length > 0
      ? minutesUntilShiftEnd(nowHm, workSegments)
      : null;
  const agendaTasks = viewDay
    ? pickAgendaTasks(day?.tasks ?? [], viewDay, 7)
    : [];
  const showAgenda = tab === "today" && agendaTasks.length > 0;

  return (
    <aside
      aria-label="totd PC 메뉴"
      className="flex w-[72px] shrink-0 flex-col bg-[#F7F8FA] md:w-[240px]"
    >
      {/* 워드마크 */}
      <div className="flex h-16 shrink-0 items-center gap-2 px-4 md:px-6">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[#3182F6] text-[15px] leading-none font-semibold text-white md:hidden"
        >
          t
        </span>
        <div className="hidden items-center gap-2 md:flex">
          <span className="text-[20px] leading-none font-semibold tracking-tight text-[#191F28]">
            totd
          </span>
          <span className="rounded-md bg-[#EBF4FF] px-2 py-1 text-[11px] leading-none font-semibold text-[#3182F6]">
            PC
          </span>
        </div>
      </div>

      {/* 현재 날짜 · 시계 · 근무 진행 */}
      <div className="hidden shrink-0 px-6 pb-4 md:block">
        <p className="text-[12px] font-medium break-keep text-[#8B95A1] tabular-nums">
          {dateLabel || "\u00A0"}
        </p>
        <p className="mt-1 text-[22px] leading-none font-semibold tracking-tight text-[#191F28] tabular-nums">
          {clock ?? "--:--:--"}
        </p>
        {shiftProgress ? (
          <div className="mt-3 rounded-xl bg-[#F7F8FA] px-3 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-lg leading-none" aria-hidden>
                {shiftProgress.inMealNow
                  ? "🍙"
                  : shiftProgress.statusEmoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[#191F28]">
                  {shiftProgress.statusLabel}
                </p>
                <p className="truncate text-[11px] font-medium tabular-nums text-[#6B7684]">
                  {shiftProgress.detail}
                </p>
              </div>
              <span
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  status.dotClass,
                )}
                aria-hidden
              />
            </div>
            {shiftProgress.nowPct != null ? (
              <div
                className="relative mt-2.5 h-2 overflow-hidden rounded-full bg-[#E5E8EB]"
                role="progressbar"
                aria-valuenow={shiftProgress.nowPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="오늘 근무 진행"
              >
                {shiftProgress.mealStartPct != null &&
                shiftProgress.mealEndPct != null ? (
                  <div
                    className="absolute inset-y-0 bg-[#FFF4D6]"
                    style={{
                      left: `${shiftProgress.mealStartPct}%`,
                      width: `${Math.max(4, shiftProgress.mealEndPct - shiftProgress.mealStartPct)}%`,
                    }}
                    aria-hidden
                  />
                ) : null}
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[#3182F6]/85 transition-[width] duration-500"
                  style={{ width: `${shiftProgress.nowPct}%` }}
                />
                {shiftProgress.mealStartPct != null ? (
                  <span
                    className="absolute top-1/2 -translate-y-1/2 text-[10px] leading-none"
                    style={{
                      left: `clamp(4px, ${shiftProgress.mealStartPct}%, calc(100% - 14px))`,
                    }}
                    aria-hidden
                  >
                    🍙
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F7F8FA] px-3 py-2">
            <span className={cn("size-2 rounded-full", status.dotClass)} />
            <span className="text-[12px] font-medium text-[#4E5968]">
              {status.label}
            </span>
          </div>
        )}
      </div>

      {/* 핵심 메뉴 */}
      <nav aria-label="주요 메뉴" className="flex shrink-0 flex-col gap-1 px-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={active ? "page" : undefined}
              title={item.label}
              className={cn(
                "flex min-h-[40px] w-full items-center justify-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D1D6DB] md:justify-start",
                active
                  ? "bg-[#EBEEF2] font-medium text-[#191F28]"
                  : "font-medium text-[#6B7684] hover:bg-[#EFF2F6]",
              )}
            >
              <span className="grid size-7 shrink-0 place-items-center">
                <Icon
                  className={cn(
                    "size-[17px] text-[#8B95A1]",
                    active && "text-[#4E5968]",
                  )}
                  strokeWidth={1.75}
                />
              </span>
              <span className="hidden min-w-0 md:inline">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {showAgenda ? (
        <div className="hidden min-h-0 flex-1 flex-col px-4 pt-3 md:flex">
          <p className="px-2 pb-2 text-[12px] font-medium text-[#8B95A1]">
            오늘 할 일
          </p>
          <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain pb-2">
            {agendaTasks.map((task) => {
              const timeLabel = agendaTimeLabel(task, viewDay);
              const isUnplaced = timeLabel === "미배치";
              const label = task.labelId
                ? labelById.get(task.labelId)
                : undefined;
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => onAgendaTaskFocus(task.id)}
                    title={task.title}
                    className="flex w-full min-h-[36px] items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#EFF2F6] dark:hover:bg-white/[0.06]"
                  >
                    {label ? (
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: label.color }}
                        aria-hidden
                      />
                    ) : (
                      <span
                        className="size-2 shrink-0 rounded-full bg-[#D1D6DB]"
                        aria-hidden
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[#191F28] dark:text-[#E8ECF2]">
                      {task.title}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-[11px] font-semibold tabular-nums",
                        isUnplaced
                          ? "text-[#B0B8C1]"
                          : "text-[#3182F6]",
                      )}
                    >
                      {timeLabel}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="min-h-0 flex-1" />
      )}

      {/* 하단: 메모 · 다크 모드 · 모바일 */}
      <div className="flex shrink-0 flex-col gap-2 px-4 pb-4">
        <div
          className="flex items-center gap-2.5 rounded-xl bg-white px-2.5 py-2.5 dark:bg-[#1c2029]"
          aria-label={`근무 상태: ${status.label}`}
        >
          {workSegments.length > 0 ? (
            <WorkShiftClock
              nowHm={nowHm}
              segments={workSegments}
              clockInAt={day?.clockInAt ?? null}
              clockOutAt={day?.clockOutAt ?? null}
              className="hidden md:block"
            />
          ) : (
            <span className="grid size-8 shrink-0 place-items-center">
              <span
                className={cn("size-2 rounded-full", status.dotClass)}
                aria-hidden
              />
            </span>
          )}
          <span className="hidden min-w-0 flex-col md:flex">
            <span className="text-[13px] font-semibold text-[#191F28] dark:text-[#E8ECF2]">
              {status.label}
            </span>
            {remainMin != null ? (
              <span className="text-[11px] font-semibold text-[#F4849E] tabular-nums">
                퇴근까지{" "}
                {remainMin >= 60
                  ? `${Math.floor(remainMin / 60)}시간 ${remainMin % 60}분`
                  : `${remainMin}분`}
              </span>
            ) : null}
            {status.detail ? (
              <span className="truncate text-[11px] font-medium text-[#8B95A1] tabular-nums">
                {status.detail}
              </span>
            ) : null}
            {totalCount > 0 ? (
              <span className="text-[11px] font-medium text-[#B0B8C1] tabular-nums">
                완료 {doneCount}/{totalCount}
              </span>
            ) : null}
          </span>
        </div>

        {widePane ? (
          <button
            type="button"
            onClick={onToggleSticky}
            aria-pressed={stickyOpen}
            title={stickyOpen ? "메모 숨기기" : "메모 보기"}
            className={cn(
              "flex min-h-[40px] w-full items-center justify-center gap-3 rounded-xl px-2 text-[13px] transition-colors hover:bg-[#EFF2F6] md:justify-start",
              stickyOpen
                ? "font-semibold text-[#191F28]"
                : "font-medium text-[#8B95A1]",
            )}
          >
            <span className="grid size-8 shrink-0 place-items-center">
              <StickyNote className="size-4" />
            </span>
            <span className="hidden min-w-0 flex-1 text-left leading-snug break-keep md:inline">
              {stickyOpen ? "메모 숨기기" : "메모 보기"}
            </span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-pressed={theme === "dark"}
          title={theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환"}
          className="flex min-h-[40px] w-full items-center justify-center gap-3 rounded-xl px-2 text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[#EFF2F6] md:justify-start"
        >
          <span className="grid size-8 shrink-0 place-items-center">
            {theme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </span>
          <span className="hidden md:inline">
            {theme === "dark" ? "라이트 모드" : "다크 모드"}
          </span>
        </button>

        <Link
          href="/?view=mobile"
          title="모바일 뷰로 열기"
          className="flex min-h-[40px] w-full items-center justify-center gap-3 rounded-xl px-2 text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[#EFF2F6] md:justify-start"
        >
          <span className="grid size-8 shrink-0 place-items-center">
            <Smartphone className="size-4" />
          </span>
          <span className="hidden md:inline">모바일 뷰로 열기</span>
        </Link>
      </div>
    </aside>
  );
}
