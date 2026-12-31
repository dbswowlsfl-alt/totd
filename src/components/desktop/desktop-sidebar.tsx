"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronsLeft,
  ChevronsRight,
  GraduationCap,
  Moon,
  Palette,
  Settings,
  Smartphone,
  StickyNote,
  Sun,
  SunMedium,
} from "lucide-react";
import { agendaTimeLabel, pickAgendaTasks } from "@/lib/desktop-agenda";
import { hmToMinutes } from "@/lib/plan-blocks";
import { isSchedulableWorkForm, workScheduleSegments } from "@/lib/work-schedule";
import { desktopShiftProgress } from "@/lib/desktop-work-shift-progress";
import { isPlanMealTask } from "@/lib/plan-meal";
import { fetchTaskLabels } from "@/lib/client-api";
import { isFullDayLeave, WORK_FORM_LABEL } from "@/lib/schedule";
import { TASK_LABELS_UPDATED_EVENT } from "@/lib/task-label-colors";
import { ThemePicker } from "@/components/theme-picker";
import type { ThemeMode } from "@/lib/settings";
import {
  formatKstClock,
  formatKoreanDate,
  formatNowKstHms,
} from "@/lib/time";
import type { DayLog } from "@/lib/types";
import { cn } from "@/lib/utils";

export type DesktopTab = "today" | "exam" | "calendar" | "settings";

const MOOD_EMOJI_KEY = "totd-work-mood-emoji";
/** 좌측 대메뉴를 아이콘 레일(~64px)로 접어 두었는지 — PC 저장값 */
const SIDEBAR_COLLAPSED_KEY = "totd-desktop-sidebar-collapsed";
const DEFAULT_MOOD_EMOJI = "💼";
const MOOD_OPTIONS = [
  "💼",
  "🥶",
  "🥵",
  "🤓",
  "🤬",
  "🥸",
  "🧐",
  "🤨",
  "🤯",
  "💩",
];

/** 상태별 고정 이모지 — 뺑이치는중일 때만 사용자가 고른 기분 이모지를 쓴다 */
function fixedStatusEmoji(label: string): string | null {
  if (label === "밥먹짜..") return "🍙";
  if (label === "출근 전") return "⏳";
  if (label === "퇴근 완료") return "🏁";
  return null;
}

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
  detail: string;
};

/** 출근 전 / 뺑이치는중 / 퇴근 완료 / 휴무 — 보던 날짜의 DayLog 기준 */
function resolveWorkStatus(day: DayLog | null): WorkStatus {
  if (!day) {
    return { label: "불러오는 중", detail: "" };
  }
  const formLabel = WORK_FORM_LABEL[day.workForm] ?? "일근";
  const inText = day.clockInAt ? `출근 ${formatKstClock(day.clockInAt)}` : "";
  const outText = day.clockOutAt ? `퇴근 ${formatKstClock(day.clockOutAt)}` : "";

  if (day.clockInAt && isFullDayLeave(day.workForm)) {
    return { label: "휴무", detail: formLabel };
  }
  if (day.clockOutAt) {
    return {
      label: "퇴근 완료",
      detail: [inText, outText].filter(Boolean).join(" · ") || formLabel,
    };
  }
  if (day.clockInAt) {
    return {
      label: "뺑이치는중",
      detail: `${inText} · ${formLabel}`,
    };
  }
  return { label: "출근 전", detail: formLabel };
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
  // 저장된 기분 이모지 복원 — /desktop 셸은 마운트 후에만 사이드바를 그리므로 안전
  const [moodEmoji, setMoodEmoji] = useState<string>(() => {
    if (typeof window === "undefined") return DEFAULT_MOOD_EMOJI;
    try {
      const saved = localStorage.getItem(MOOD_EMOJI_KEY);
      if (saved && MOOD_OPTIONS.includes(saved)) return saved;
    } catch {
      /* ignore */
    }
    return DEFAULT_MOOD_EMOJI;
  });
  const [moodOpen, setMoodOpen] = useState(false);
  const moodRef = useRef<HTMLDivElement | null>(null);
  // 좌측 메뉴 접기 — /desktop 셸은 마운트 후에만 사이드바를 그리므로 초기값을 바로 읽어도 안전
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (next) setThemeMenuOpen(false);
      return next;
    });
  };

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!themeMenuRef.current?.contains(event.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setThemeMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [themeMenuOpen]);

  useEffect(() => {
    if (!moodOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!moodRef.current?.contains(event.target as Node)) setMoodOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoodOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [moodOpen]);

  const pickMoodEmoji = (emoji: string) => {
    setMoodEmoji(emoji);
    setMoodOpen(false);
    try {
      localStorage.setItem(MOOD_EMOJI_KEY, emoji);
    } catch {
      /* ignore */
    }
  };

  const pickRandomMoodEmoji = () => {
    const pool = MOOD_OPTIONS.filter((emoji) => emoji !== moodEmoji);
    const next = pool[Math.floor(Math.random() * pool.length)] ?? DEFAULT_MOOD_EMOJI;
    pickMoodEmoji(next);
  }; 

  useEffect(() => {
    // 시계는 HH:MM(초 없음) — 같은 분 동안엔 상태가 그대로라 리렌더도 없다
    const tick = () => setClock(formatNowKstHms().slice(0, 5));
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
  // '12월 31일 목' — 연도·괄호 없이 한 줄에 담백하게
  const dateLabel = today
    ? formatKoreanDate(today)
        .replace(/^\d{4}년\s*/, "")
        .replace(/[()]/g, "")
    : "";
  const clockHm = clock ?? formatNowKstHms().slice(0, 5);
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
  const shiftRangeLabel = useMemo(() => {
    if (workSegments.length === 0) return "";
    let start = Infinity;
    let end = -Infinity;
    let startHm = workSegments[0]!.startHm;
    let endHm = workSegments[0]!.endHm;
    for (const seg of workSegments) {
      const a = hmToMinutes(seg.startHm);
      const b = hmToMinutes(seg.endHm);
      if (a < start) {
        start = a;
        startHm = seg.startHm;
      }
      if (b > end) {
        end = b;
        endHm = seg.endHm;
      }
    }
    return `${startHm}–${endHm}`;
  }, [workSegments]);
  const agendaTasks = viewDay
    ? pickAgendaTasks(day?.tasks ?? [], viewDay, 7)
    : [];
  const showAgendaHeader = tab === "today" && totalCount > 0;
  // 3줄: 상태 문구 + 근무 시간대, 4줄: 진행바 + 남은 시간
  const statusText = shiftProgress ? shiftProgress.statusLabel : status.label;
  const statusEmoji = fixedStatusEmoji(statusText) ?? moodEmoji;
  const statusTail = shiftProgress ? shiftRangeLabel : status.detail;

  return (
    <aside
      aria-label="totd PC 메뉴"
      className={cn(
        "flex w-[72px] shrink-0 flex-col bg-[var(--totd-gray-50)] transition-[width] duration-200 ease-out",
        collapsed ? "md:w-[64px]" : "md:w-[240px]",
      )}
    >
      {/* 워드마크 + 메뉴 접기/펼치기 */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center gap-2",
          collapsed ? "px-4 md:justify-center md:px-2" : "px-4 md:px-6",
        )}
      >
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[var(--totd-accent)] text-[15px] leading-none font-semibold text-white md:hidden"
        >
          t
        </span>
        <div
          className={cn(
            "hidden min-w-0 flex-1 items-center gap-2 md:flex",
            collapsed && "md:hidden",
          )}
        >
          <span className="text-[20px] leading-none font-semibold tracking-tight text-[#191F28]">
            totd
          </span>
          <span className="rounded-md bg-[var(--totd-soft)] px-2 py-1 text-[11px] leading-none font-semibold text-[var(--totd-accent)]">
            PC
          </span>
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "메뉴 펼치기" : "메뉴 접기"}
          title={collapsed ? "메뉴 펼치기" : "메뉴 접기"}
          className="hidden size-8 min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)] md:grid"
        >
          {collapsed ? (
            <ChevronsRight className="size-4" />
          ) : (
            <ChevronsLeft className="size-4" />
          )}
        </button>
      </div>

      {/* 현재 날짜 · 시계 · 근무 진행 — Apple HIG 타이포그래피만, 박스·테두리·링 없이 */}
      <div
        className={
          collapsed ? "hidden" : "hidden shrink-0 px-6 pb-5 md:block"
        }
      >
        {/* 1줄: 날짜 */}
        <p className="text-left text-[12px] leading-none font-medium break-keep text-[#6E6E73] tabular-nums dark:text-[#A3AEB9]">
          {dateLabel || "\u00A0"}
        </p>
        {/* 2줄: 시계(HH:MM) + 기분 이모지 */}
        <div className="mt-2 flex items-center gap-2">
          <span className="shrink-0 text-[28px] leading-none font-semibold tracking-[-0.02em] text-[#1D1D1F] tabular-nums dark:text-[#F2F4F6]">
            {clockHm}
          </span>
          <div ref={moodRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMoodOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={moodOpen}
              aria-label="근무 기분 이모지 바꾸기"
              title="기분 이모지 고르기"
              className={cn(
                "grid size-8 place-items-center rounded-lg text-[16px] leading-none transition-colors hover:bg-[var(--totd-gray-100)] dark:hover:bg-white/[0.08]",
                moodOpen && "bg-[var(--totd-gray-100)] dark:bg-white/[0.08]",
              )}
            >
              <span aria-hidden>{statusEmoji}</span>
            </button>
            {moodOpen ? (
              <div
                role="menu"
                aria-label="기분 이모지 고르기"
                className="absolute top-full left-0 z-50 mt-2 w-[200px] rounded-xl bg-white p-2 shadow-[0_8px_24px_rgba(25,31,40,0.16)] dark:bg-[var(--card)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
              >
                <div className="grid grid-cols-5 gap-1">
                  {MOOD_OPTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      role="menuitemradio"
                      aria-checked={moodEmoji === emoji}
                      aria-label={`기분 ${emoji}`}
                      onClick={() => pickMoodEmoji(emoji)}
                      className={cn(
                        "grid size-8 place-items-center rounded-lg text-[16px] leading-none transition-colors hover:bg-[var(--totd-gray-100)] dark:hover:bg-white/10",
                        moodEmoji === emoji && "bg-[var(--totd-soft)] dark:bg-white/10",
                      )}
                    >
                      <span aria-hidden>{emoji}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={pickRandomMoodEmoji}
                  className="mt-2 w-full rounded-lg bg-[var(--totd-gray-100)] py-2 text-[12px] font-semibold text-[#4E5968] transition-colors hover:bg-[var(--totd-border)] dark:bg-white/10 dark:text-[#E8ECF2]"
                >
                  랜덤
                </button>
              </div>
            ) : null}
          </div>
        </div>
        {/* 3줄: 상태 문구 + 근무 시간대 — 한 줄, 줄바꿈 없음 */}
        <div className="mt-2 flex items-center gap-2 text-[12px] leading-none">
          <span className="min-w-0 truncate font-medium whitespace-nowrap text-[#1D1D1F] dark:text-[#F2F4F6]">
            {statusText}
          </span>
          {statusTail ? (
            <>
              <span
                aria-hidden
                className="size-1 shrink-0 rounded-full bg-[#C7C7CC] dark:bg-[#8E8E93]"
              />
              <span className="min-w-0 truncate font-medium whitespace-nowrap text-[#6E6E73] tabular-nums dark:text-[#A3AEB9]">
                {statusTail}
              </span>
            </>
          ) : null}
        </div>
        {/* 4줄: h-[3px] 헤어라인 진행바 + 남은 시간 */}
        {shiftProgress && shiftProgress.nowPct != null ? (
          <div className="mt-2 flex items-center gap-2">
            <div
              className="relative h-[3px] min-w-0 flex-1 overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-white/10"
              role="progressbar"
              aria-valuenow={shiftProgress.nowPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="오늘 근무 진행"
            >
              {shiftProgress.mealStartPct != null &&
              shiftProgress.mealEndPct != null ? (
                <div
                  className="absolute inset-y-0 bg-[#FFD8A8] dark:bg-[#8A6A3A]"
                  style={{
                    left: `${shiftProgress.mealStartPct}%`,
                    width: `${Math.max(4, shiftProgress.mealEndPct - shiftProgress.mealStartPct)}%`,
                  }}
                  aria-hidden
                />
              ) : null}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-[var(--totd-accent)] transition-[width] duration-500"
                style={{ width: `${shiftProgress.nowPct}%` }}
              />
            </div>
            {shiftProgress.detail ? (
              <span className="shrink-0 text-[11px] leading-none font-medium whitespace-nowrap text-[#6E6E73] tabular-nums dark:text-[#A3AEB9]">
                {shiftProgress.detail}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* 핵심 메뉴 */}
      <nav
        aria-label="주요 메뉴"
        className={cn(
          "flex shrink-0 flex-col gap-1",
          collapsed ? "px-4 md:px-2" : "px-4",
        )}
      >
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
                collapsed && "md:justify-center md:px-0",
                active
                  ? "bg-[var(--totd-gray-100)] font-medium text-[#191F28]"
                  : "font-medium text-[#6B7684] hover:bg-[var(--totd-gray-100)]",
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
              <span className={cn("hidden min-w-0", !collapsed && "md:inline")}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {showAgendaHeader && !collapsed ? (
        <div className="hidden min-h-0 flex-1 flex-col px-4 pt-3 md:flex">
          <div className="flex items-center justify-between gap-2 px-2 pb-2">
            <p className="text-[12px] font-medium text-[#8B95A1]">
              오늘 할 일
            </p>
            <span className="text-[11px] font-semibold text-[#8B95A1] tabular-nums">
              완료 {doneCount}/{totalCount}
            </span>
          </div>
          <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain pb-2">
            {agendaTasks.length === 0 ? (
              <li className="rounded-lg px-2 py-3 text-center text-[12px] text-[#B0B8C1]">
                오늘 할 일을 모두 마쳤어요
              </li>
            ) : null}
            {agendaTasks.map((task) => {
              const timeLabel = agendaTimeLabel(task, viewDay);
              const label = task.labelId
                ? labelById.get(task.labelId)
                : undefined;
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => onAgendaTaskFocus(task.id)}
                    title={task.title}
                    className="flex w-full min-h-[36px] items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--totd-gray-100)] dark:hover:bg-white/[0.06]"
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
                    {timeLabel ? (
                      <span className="shrink-0 text-[11px] font-semibold text-[var(--totd-accent)] tabular-nums">
                        {timeLabel}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="min-h-0 flex-1" />
      )}

      {/* 하단: 메모 · 다크 모드 · 테마 색상 · 모바일 */}
      <div
        className={cn(
          "flex shrink-0 flex-col gap-2 pb-4",
          collapsed ? "px-4 md:px-2" : "px-4",
        )}
      >
        {widePane ? (
          <button
            type="button"
            onClick={onToggleSticky}
            data-sticky-toggle
            aria-pressed={stickyOpen}
            title={stickyOpen ? "메모 숨기기" : "메모 보기"}
            className={cn(
              "flex min-h-[40px] w-full items-center justify-center gap-3 rounded-xl px-2 text-[13px] transition-colors hover:bg-[var(--totd-gray-100)] md:justify-start",
              collapsed && "md:justify-center md:px-0",
              stickyOpen
                ? "font-semibold text-[#191F28]"
                : "font-medium text-[#8B95A1]",
            )}
          >
            <span className="grid size-8 shrink-0 place-items-center">
              <StickyNote className="size-4" />
            </span>
            <span
              className={cn(
                "hidden min-w-0 flex-1 text-left leading-snug break-keep",
                !collapsed && "md:inline",
              )}
            >
              {stickyOpen ? "메모 숨기기" : "메모 보기"}
            </span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-pressed={theme === "dark"}
          title={theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환"}
          className={cn(
            "flex min-h-[40px] w-full items-center justify-center gap-3 rounded-xl px-2 text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[var(--totd-gray-100)] md:justify-start",
            collapsed && "md:justify-center md:px-0",
          )}
        >
          <span className="grid size-8 shrink-0 place-items-center">
            {theme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </span>
          <span className={cn("hidden", !collapsed && "md:inline")}>
            {theme === "dark" ? "라이트 모드" : "다크 모드"}
          </span>
        </button>

        {/* 테마 색상 5종 — 펼치면 바로, 접으면 팔레트 버튼으로 작게 펼쳐 고른다 */}
        {collapsed ? (
          <div ref={themeMenuRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setThemeMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={themeMenuOpen}
              aria-label="테마 색상"
              title="테마 색상"
              className={cn(
                "flex min-h-[40px] w-full items-center justify-center rounded-xl px-0 text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[var(--totd-gray-100)]",
                themeMenuOpen && "bg-[var(--totd-gray-100)]",
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center">
                <Palette className="size-4" />
              </span>
            </button>
            {themeMenuOpen ? (
              <div
                role="menu"
                aria-label="테마 색상"
                className="absolute bottom-0 left-full z-50 ml-2 w-[184px] rounded-xl bg-white p-2 shadow-[0_8px_24px_rgba(25,31,40,0.16)] dark:bg-[var(--card)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
              >
                <ThemePicker className="justify-start" />
              </div>
            ) : null}
          </div>
        ) : (
          <div className="hidden min-h-8 items-center justify-center px-0 md:flex md:justify-start">
            <ThemePicker className="justify-start" />
          </div>
        )}

        <Link
          href="/?view=mobile"
          title="모바일 뷰로 열기"
          className={cn(
            "flex min-h-[40px] w-full items-center justify-center gap-3 rounded-xl px-2 text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[var(--totd-gray-100)] md:justify-start",
            collapsed && "md:justify-center md:px-0",
          )}
        >
          <span className="grid size-8 shrink-0 place-items-center">
            <Smartphone className="size-4" />
          </span>
          <span className={cn("hidden", !collapsed && "md:inline")}>
            모바일 뷰로 열기
          </span>
        </Link>
      </div>
    </aside>
  );
}
