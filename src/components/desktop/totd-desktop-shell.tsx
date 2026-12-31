"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  StickyNote,
} from "lucide-react";
import { AuthGate } from "@/components/auth-gate";
import { CalendarPanel } from "@/components/calendar-panel";
import { DdayBanner } from "@/components/dday-banner";
import { DesktopAuxPanel } from "@/components/desktop/desktop-aux-panel";
import { DesktopColumnResizer } from "@/components/desktop/desktop-column-resizer";
import { DesktopSidebar, type DesktopTab } from "@/components/desktop/desktop-sidebar";
import { DesktopStickyNote } from "@/components/desktop/desktop-sticky-note";
import { ExamPanel } from "@/components/exam-panel";
import {
  hasCompletedOnboarding,
  OnboardingGuide,
} from "@/components/onboarding-guide";
import { SettingsPanel } from "@/components/settings-panel";
import { TodayPanel } from "@/components/today-panel";
import {
  WorkReminderBanner,
  WorkReminders,
} from "@/components/work-reminders";
import { fetchDay, fetchUpcomingDueTasks, postDay } from "@/lib/client-api";
import {
  isFullDayLeave,
  nextDateKey,
  previousDateKey,
  WORK_FORM_LABEL,
} from "@/lib/schedule";
import {
  getTheme,
  SETTINGS_EVENT,
  setTheme,
  type ThemeMode,
} from "@/lib/settings";
import {
  clampDesktopAuxWidth,
  readDesktopAuxWidth,
  readDesktopTimelineSide,
  writeDesktopAuxWidth,
  writeDesktopTimelineSide,
  type DesktopTimelineSide,
} from "@/lib/desktop-layout-prefs";
import { formatKoreanDate, todayKeyKst } from "@/lib/time";
import type { DayLog, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

const STICKY_OPEN_KEY = "totd-desktop-sticky-open";

const TAB_TITLE: Record<DesktopTab, string> = {
  today: "",
  exam: "시험일",
  calendar: "캘린더",
  settings: "설정",
};

// 초기값은 클라이언트에서만 읽는다. 서버 렌더와 첫 클라이언트 렌더 모두
// 로딩 스켈레톤만 그리므로 하이드레이션 불일치가 없다.
function initialDate(): string | null {
  if (typeof window === "undefined") return null;
  return todayKeyKst();
}

function initialShowGuide(): boolean {
  if (typeof window === "undefined") return false;
  return !hasCompletedOnboarding();
}

function initialTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  return getTheme();
}

function initialStickyOpen(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(STICKY_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

/** PC 와이드 버전 (/desktop) — 좌측 사이드바 · 가운데 본문 · 우측 보조 패널 3단 레이아웃 */
export function TotdDesktopShell() {
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<DesktopTab>("today");
  const [day, setDay] = useState<DayLog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cheerKey, setCheerKey] = useState(0);
  const [today] = useState<string | null>(initialDate);
  const [viewDate, setViewDate] = useState<string | null>(initialDate);
  const [showGuide, setShowGuide] = useState<boolean>(initialShowGuide);
  const [miniCalOpenRequest, setMiniCalOpenRequest] = useState(0);
  const [stickyOpen, setStickyOpen] = useState<boolean>(initialStickyOpen);
  const [stickyText, setStickyText] = useState("");
  const [theme, setThemeState] = useState<ThemeMode>(initialTheme);
  const [upcoming, setUpcoming] = useState<Task[]>([]);
  // /desktop 은 PC 와이드 화면. 미리보기 창이 좁아도 보드·타임블록을 유지한다.
  const [wide] = useState(true);
  // Alt+M·사이드바로 스티커 메모를 열 때마다 증가 → 그때만 메모로 포커스
  const [stickyFocusSignal, setStickyFocusSignal] = useState(0);
  const [planBlocksHost, setPlanBlocksHost] = useState<HTMLDivElement | null>(
    null,
  );
  const [scrollToTaskRequest, setScrollToTaskRequest] = useState<{
    taskId: string;
    at: number;
  } | null>(null);
  const [auxPanelWidth, setAuxPanelWidth] = useState(readDesktopAuxWidth);
  /** 타임라인 열 위치 — 기본 오른쪽, ⇄ 버튼으로 좌우 스왑 (localStorage 저장) */
  const [timelineSide, setTimelineSide] = useState<DesktopTimelineSide>(
    readDesktopTimelineSide,
  );
  /** 좌우 스왑 슬라이드(FLIP)용 DOM ref — 할 일 영역 · 타임라인 패널 · 리사이저 */
  const mainRef = useRef<HTMLElement | null>(null);
  const auxPanelRef = useRef<HTMLElement | null>(null);
  const resizerRef = useRef<HTMLDivElement | null>(null);
  /** 스왑 직전 왼쪽 좌표들 — 새 레이아웃이 그려진 뒤 FLIP 슬라이드 시작점으로 사용 */
  const slideFromRef = useRef<{ main: number; aux: number; resizer: number } | null>(
    null,
  );
  const slideClearTimerRef = useRef<number | null>(null);
  const auxPanelWidthRef = useRef(auxPanelWidth);
  const stickyOpenRef = useRef(stickyOpen);
  const stickyPopoverRef = useRef<HTMLDivElement | null>(null);

  const activeDate = viewDate ?? today;

  const reloadToday = useCallback(async () => {
    if (!activeDate) return;
    const log = await fetchDay(activeDate);
    setDay(log);
    setStickyText(log.stickyNote ?? "");
  }, [activeDate]);

  useEffect(() => {
    const onSettings = () => setThemeState(getTheme());
    window.addEventListener(SETTINGS_EVENT, onSettings);
    return () => window.removeEventListener(SETTINGS_EVENT, onSettings);
  }, []);

  const applyStickyOpen = useCallback((next: boolean) => {
    stickyOpenRef.current = next;
    setStickyOpen(next);
    try {
      localStorage.setItem(STICKY_OPEN_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (next) setStickyFocusSignal((n) => n + 1);
  }, []);

  // PC 단축키 (입력 필드 밖 · 다이얼로그 없을 때만)
  // Alt+M 스티커 메모 토글 / 1~4 오늘·시험일·캘린더·설정 / N 오늘 탭 할 일 입력 포커스
  useEffect(() => {
    function isEditableTarget(target: EventTarget | null): boolean {
      const el = target as HTMLElement | null;
      if (!el || typeof el.closest !== "function") return false;
      if (el.isContentEditable) return true;
      return Boolean(
        el.closest(
          "input, textarea, select, [contenteditable='true'], [contenteditable='']",
        ),
      );
    }
    const TAB_BY_KEY: Record<string, DesktopTab> = {
      "1": "today",
      "2": "exam",
      "3": "calendar",
      "4": "settings",
    };

    function onShortcut(event: KeyboardEvent) {
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key.toLowerCase() === "m"
      ) {
        event.preventDefault();
        applyStickyOpen(!stickyOpenRef.current);
        return;
      }
      if (event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      if (
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [aria-modal="true"]',
        )
      )
        return;

      const nextTab = TAB_BY_KEY[event.key];
      if (nextTab) {
        event.preventDefault();
        setTab(nextTab);
        return;
      }
      if (!event.shiftKey && event.key.toLowerCase() === "n" && tab === "today") {
        const input = document.querySelector<HTMLInputElement>(
          'input[placeholder="업무·회의·교육 입력"], input[placeholder="할 일을 입력하세요"]',
        );
        if (input) {
          event.preventDefault();
          input.focus();
          input.select();
        }
      }
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [applyStickyOpen, tab]);

  useEffect(() => {
    if (!activeDate) return;
    let cancelled = false;
    fetchDay(activeDate)
      .then((log) => {
        if (cancelled) return;
        setDay(log);
        setStickyText(log.stickyNote ?? "");
        setMounted(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "불러오지 못했어요.",
        );
        setMounted(true);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDate]);

  const dayTasks = day?.tasks;
  useEffect(() => {
    let cancelled = false;
    fetchUpcomingDueTasks()
      .then((tasks) => {
        if (!cancelled) setUpcoming(tasks);
      })
      .catch(() => {
        if (!cancelled) setUpcoming([]);
      });
    return () => {
      cancelled = true;
    };
  }, [dayTasks]);

  const setStickyOpenPersisted = useCallback(
    (next: boolean) => {
      applyStickyOpen(next);
    },
    [applyStickyOpen],
  );

  useEffect(() => {
    stickyOpenRef.current = stickyOpen;
  }, [stickyOpen]);

  // 플로팅 메모: 바깥 클릭으로 닫기 (토글 버튼 클릭은 버튼이 직접 토글)
  useEffect(() => {
    if (!stickyOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      if (!target || typeof target.closest !== "function") return;
      if (stickyPopoverRef.current?.contains(target)) return;
      if (target.closest("[data-sticky-toggle]")) return;
      setStickyOpenPersisted(false);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true);
  }, [stickyOpen, setStickyOpenPersisted]);

  // Esc: 플로팅 메모 닫기 (다이얼로그·메모 밖 입력 필드는 건드리지 않음)
  useEffect(() => {
    if (!stickyOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [aria-modal="true"]',
        )
      )
        return;
      const target = event.target as Element | null;
      const editable =
        target && typeof target.closest === "function"
          ? target.closest(
              "input, textarea, select, [contenteditable='true'], [contenteditable='']",
            )
          : null;
      if (editable && !stickyPopoverRef.current?.contains(editable)) return;
      setStickyOpenPersisted(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stickyOpen, setStickyOpenPersisted]);

  function handleDayChange(next: DayLog) {
    setDay(next);
  }

  function handleGoToDate(date: string) {
    setViewDate(date);
    setTab("today");
  }

  function handleStickyTextChange(next: string) {
    setStickyText(next);
    setDay((prev) => (prev ? { ...prev, stickyNote: next } : prev));
  }

  const handlePromoteSticky = useCallback(
    async ({
      title,
      startTime,
      endTime,
    }: {
      title: string;
      startTime: string;
      endTime: string;
    }): Promise<boolean> => {
      if (!activeDate) return false;
      try {
        const targetDate = today ?? activeDate;
        const next = await postDay({
          action: "add_task",
          date: targetDate,
          title,
          scheduledDate: startTime ? targetDate : null,
          scheduledTime: startTime,
          scheduledEndTime: startTime ? endTime : "",
        });
        if (targetDate === activeDate) {
          setDay(next);
        }
        return true;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "할 일로 옮기지 못했어요.",
        );
        return false;
      }
    },
    [activeDate, today],
  );

  async function handleRefresh() {
    if (!activeDate || busy) return;
    setBusy(true);
    setError(null);
    try {
      // 출근 상태면 다시 입력(근무형태 재선택), 항상 사진 카드도 새로고침
      if (day?.clockInAt) {
        const next = await postDay({
          action: "reset_clock",
          date: activeDate,
        });
        setDay(next);
      }
      setCheerKey((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "새로고침 실패");
    } finally {
      setBusy(false);
    }
  }

  function toggleTheme() {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  }

  function toggleSticky() {
    setStickyOpenPersisted(!stickyOpen);
  }

  const swapTimelineSide = useCallback(() => {
    const next: DesktopTimelineSide =
      timelineSide === "right" ? "left" : "right";
    const mainEl = mainRef.current;
    const auxEl = auxPanelRef.current;
    const resizerEl = resizerRef.current;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    slideFromRef.current =
      mainEl && auxEl && resizerEl && !reduceMotion
        ? {
            main: mainEl.getBoundingClientRect().left,
            aux: auxEl.getBoundingClientRect().left,
            resizer: resizerEl.getBoundingClientRect().left,
          }
        : null;
    setTimelineSide(next);
    writeDesktopTimelineSide(next);
  }, [timelineSide]);

  /** ⇄ 클릭 직후 — 새 레이아웃을 이전 위치로 되돌려 두고 280ms 슬라이드로 제자리에 안착 (FLIP) */
  useLayoutEffect(() => {
    const from = slideFromRef.current;
    slideFromRef.current = null;
    if (!from) return;
    const targets: { el: HTMLElement | null; before: number }[] = [
      { el: mainRef.current, before: from.main },
      { el: auxPanelRef.current, before: from.aux },
      { el: resizerRef.current, before: from.resizer },
    ];
    const animated: HTMLElement[] = [];
    for (const { el, before } of targets) {
      if (!el) continue;
      const fromX = before - el.getBoundingClientRect().left;
      if (Math.abs(fromX) < 0.5) continue;
      el.classList.remove("totd-timeline-slide");
      el.style.setProperty("--totd-slide-from", `${fromX}px`);
      void el.offsetWidth; // 같은 클래스를 다시 붙여도 애니메이션이 재시작되도록
      el.classList.add("totd-timeline-slide");
      animated.push(el);
    }
    if (slideClearTimerRef.current != null) {
      window.clearTimeout(slideClearTimerRef.current);
    }
    slideClearTimerRef.current = window.setTimeout(() => {
      slideClearTimerRef.current = null;
      for (const el of animated) {
        el.classList.remove("totd-timeline-slide");
        el.style.removeProperty("--totd-slide-from");
      }
    }, 320);
  }, [timelineSide]);

  useEffect(() => {
    return () => {
      if (slideClearTimerRef.current != null) {
        window.clearTimeout(slideClearTimerRef.current);
      }
    };
  }, []);

  const headerTitle =
    tab === "today"
      ? activeDate
        ? formatKoreanDate(activeDate)
        : "…"
      : TAB_TITLE[tab];

  // TodayPanel 이 타임블록을 그리는 화면인지 — 출근 전(오늘)과 종일 휴무에는 안 뜬다
  const planBlocksReady = Boolean(
    wide &&
      day &&
      !(
        (!day.clockInAt && day.date === todayKeyKst()) ||
        (day.clockInAt && isFullDayLeave(day.workForm))
      ),
  );
  const planBlocksEmptyText = !day
    ? "불러오는 중"
    : day.clockInAt && isFullDayLeave(day.workForm)
      ? "오늘은 휴무예요"
      : "출근하면 오늘 타임블록이 여기에 표시돼요";

  const workHeaderLabel = day?.workForm
    ? (WORK_FORM_LABEL[day.workForm] ?? "기타")
    : "오늘 근무";

  // 상단 헤더 메모 열기/닫기 토글 — 새로고침 버튼 바로 옆, 테마 accent/soft 와 연동
  // 메모는 토글 버튼 바로 아래에 뜨는 플로팅 팝오버로 렌더해 본문 레이아웃을 밀지 않는다.
  const stickyToggleCluster = (
    <div className="relative">
      <button
        type="button"
        onClick={toggleSticky}
        data-sticky-toggle
        aria-pressed={stickyOpen}
        aria-label={stickyOpen ? "메모 닫기" : "메모 열기"}
        title={stickyOpen ? "메모 닫기 (Alt+M)" : "메모 열기 (Alt+M)"}
        className={cn(
          "grid size-10 min-h-8 min-w-8 place-items-center rounded-xl transition-colors",
          stickyOpen
            ? "bg-[var(--totd-soft)] text-[var(--totd-accent)] ring-1 ring-[var(--totd-accent-border)]"
            : "text-[#8B95A1] hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)]",
        )}
      >
        <StickyNote className="size-4" />
      </button>
      {stickyOpen ? (
        <div
          ref={stickyPopoverRef}
          className="absolute top-full right-0 z-50 mt-2 w-[360px] max-w-[calc(100vw-32px)] rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.16)] animate-in fade-in-0 slide-in-from-top-1 duration-150 ease-out dark:shadow-[0_16px_44px_rgba(0,0,0,0.55)]"
        >
          <DesktopStickyNote
            value={stickyText}
            onValueChange={handleStickyTextChange}
            onClose={() => setStickyOpenPersisted(false)}
            onPromoteToTask={handlePromoteSticky}
            focusSignal={stickyFocusSignal}
          />
        </div>
      ) : null}
    </div>
  );

  return (
    <AuthGate framed={false}>
      {!mounted ? (
        <div className="flex min-h-full flex-1 items-center justify-center bg-[var(--totd-gray-100)]">
          <div className="h-9 w-9 animate-pulse rounded-full bg-[var(--totd-border)]" />
        </div>
      ) : (
        <>
          {showGuide ? (
            <OnboardingGuide onDone={() => setShowGuide(false)} />
          ) : null}

          <div className="flex h-dvh w-full overflow-hidden bg-background text-[#191F28]">
            <DesktopSidebar
              tab={tab}
              onTabChange={setTab}
              today={today}
              day={day}
              theme={theme}
              onToggleTheme={toggleTheme}
              stickyOpen={stickyOpen}
              onToggleSticky={toggleSticky}
              onAgendaTaskFocus={(taskId) => {
                setTab("today");
                setScrollToTaskRequest({ taskId, at: Date.now() });
              }}
            />

            <div className="flex min-h-0 min-w-0 flex-1">
              {tab === "today" && wide && timelineSide === "left" ? (
                <>
                  <DesktopAuxPanel
                    width={auxPanelWidth}
                    panelRef={auxPanelRef}
                    today={today}
                    workHeaderLabel={workHeaderLabel}
                    upcoming={upcoming}
                    onOpenMiniCal={() => setMiniCalOpenRequest((n) => n + 1)}
                    onGoToDate={handleGoToDate}
                    planBlocksReady={planBlocksReady}
                    planBlocksEmptyText={planBlocksEmptyText}
                    onPlanBlocksHostChange={setPlanBlocksHost}
                  />
                  <DesktopColumnResizer
                    resizerRef={resizerRef}
                    onResize={(delta) => {
                      // 왼쪽에 있을 땐 오른쪽으로 끌수록 넓어진다 (방향 반전)
                      setAuxPanelWidth((w) => {
                        const next = clampDesktopAuxWidth(w + delta);
                        auxPanelWidthRef.current = next;
                        return next;
                      });
                    }}
                    onResizeEnd={() => {
                      writeDesktopAuxWidth(auxPanelWidthRef.current);
                    }}
                  />
                </>
              ) : null}

              <main
                ref={mainRef}
                className={cn(
                  "flex min-h-0 min-w-0 flex-1 flex-col p-3",
                  tab === "today" && wide && "min-w-[320px]",
                )}
              >
              <section
                aria-label="Totd — Task of the Day"
                className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white"
              >
                {tab === "today" && wide ? (
                  <div className="flex shrink-0 items-center justify-end gap-1 px-3 pt-2 pb-0">
                    {today && activeDate !== today ? (
                      <button
                        type="button"
                        onClick={() => {
                          setViewDate(today);
                          setTab("today");
                        }}
                        className="mr-auto inline-flex min-h-[36px] items-center rounded-lg bg-[var(--totd-soft)] px-2.5 text-[11px] font-semibold text-[var(--totd-accent)]"
                      >
                        오늘로
                      </button>
                    ) : null}
                      <button
                        type="button"
                        disabled={busy || !activeDate}
                        onClick={() => {
                          if (!activeDate) return;
                          setViewDate(previousDateKey(activeDate));
                          setTab("today");
                        }}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="이전 날"
                        title="이전 날"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!activeDate}
                        onClick={() => setMiniCalOpenRequest((n) => n + 1)}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="미니달력에서 날짜 고르기"
                        title="눌러서 미니달력 열기"
                      >
                        <CalendarDays className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || !activeDate}
                        onClick={() => {
                          if (!activeDate) return;
                          setViewDate(nextDateKey(activeDate));
                          setTab("today");
                        }}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="다음 날"
                        title="다음 날"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRefresh()}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="새로고침"
                        title={
                          day?.clockInAt
                            ? "다시 입력 · 사진 바꾸기"
                            : "사진 바꾸기"
                        }
                      >
                        <RefreshCw
                          className={cn("size-4", busy && "animate-spin")}
                        />
                      </button>
                      {stickyToggleCluster}
                  </div>
                ) : (
                <header className="flex shrink-0 flex-wrap items-center gap-3 px-6 pb-3 pt-5">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <h1 className="min-w-0 truncate text-[20px] font-semibold tracking-tight break-keep text-[#191F28]">
                      {headerTitle}
                    </h1>
                    {tab === "today" && today && activeDate !== today ? (
                      <button
                        type="button"
                        onClick={() => {
                          setViewDate(today);
                          setTab("today");
                        }}
                        className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl bg-[var(--totd-soft)] px-3 text-[12px] font-semibold text-[var(--totd-accent)] transition-colors hover:bg-[var(--totd-soft)]"
                      >
                        오늘로
                      </button>
                    ) : null}
                  </div>
                  {tab === "today" ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={busy || !activeDate}
                        onClick={() => {
                          if (!activeDate) return;
                          setViewDate(previousDateKey(activeDate));
                          setTab("today");
                        }}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="이전 날"
                        title="이전 날"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!activeDate}
                        onClick={() => setMiniCalOpenRequest((n) => n + 1)}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="미니달력에서 날짜 고르기"
                        title="눌러서 미니달력 열기"
                      >
                        <CalendarDays className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || !activeDate}
                        onClick={() => {
                          if (!activeDate) return;
                          setViewDate(nextDateKey(activeDate));
                          setTab("today");
                        }}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="다음 날"
                        title="다음 날"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRefresh()}
                        className="grid size-10 place-items-center rounded-xl text-[#8B95A1] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:opacity-40"
                        aria-label="새로고침"
                        title={
                          day?.clockInAt
                            ? "다시 입력 · 사진 바꾸기"
                            : "사진 바꾸기"
                        }
                      >
                        <RefreshCw
                          className={cn("size-4", busy && "animate-spin")}
                        />
                      </button>
                      {stickyToggleCluster}
                    </div>
                  ) : null}
                </header>
                )}

                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {error ? (
                    <div className="mx-6 mb-2 flex shrink-0 items-center justify-between gap-3 rounded-2xl bg-[#FFF1F1] px-4 py-2 text-[12px] text-[#F04452]">
                      <span className="min-w-0 break-keep">{error}</span>
                      <button
                        type="button"
                        className="inline-flex min-h-[40px] shrink-0 items-center px-2 font-semibold underline"
                        onClick={() => {
                          setError(null);
                          void reloadToday().catch(() => undefined);
                        }}
                      >
                        다시 시도
                      </button>
                    </div>
                  ) : null}

                  {tab === "today" ? (
                    <>
                      <div className="shrink-0">
                        <DdayBanner onGoToDate={handleGoToDate} />
                        <WorkReminderBanner />
                      </div>
                      <div className="flex min-h-0 flex-1 flex-col">
                        {day ? (
                          <TodayPanel
                            day={day}
                            cheerKey={cheerKey}
                            onChange={handleDayChange}
                            onGoToDate={handleGoToDate}
                            busy={busy}
                            setBusy={setBusy}
                            setError={setError}
                            miniCalOpenRequest={miniCalOpenRequest}
                            desktopSplit={wide}
                            planBlocksHost={planBlocksHost}
                            scrollToTaskRequest={scrollToTaskRequest}
                            timelineSide={timelineSide}
                            onSwapTimelineSide={swapTimelineSide}
                          />
                        ) : (
                          <div className="flex flex-1 items-center justify-center">
                            <div className="h-9 w-9 animate-pulse rounded-full bg-[var(--totd-border)]" />
                          </div>
                        )}
                      </div>
                    </>
                  ) : null}

                  {tab === "exam" ? (
                    <div className="flex min-h-0 flex-1 flex-col">
                      <ExamPanel
                        setError={setError}
                        desktopLayout={wide}
                        onTasksChanged={() =>
                          void reloadToday().catch(() => undefined)
                        }
                      />
                    </div>
                  ) : null}

                  {tab === "calendar" ? (
                    <div className="flex min-h-0 flex-1 flex-col">
                      <CalendarPanel setError={setError} wide />
                    </div>
                  ) : null}

                  {tab === "settings" ? (
                    <div className="flex min-h-0 flex-1 flex-col">
                      <SettingsPanel
                        day={day}
                        onDayChange={handleDayChange}
                        setError={setError}
                      />
                    </div>
                  ) : null}
                </div>
              </section>
            </main>

            {tab === "today" && wide && timelineSide === "right" ? (
              <>
                <DesktopColumnResizer
                  resizerRef={resizerRef}
                  onResize={(delta) => {
                    setAuxPanelWidth((w) => {
                      const next = clampDesktopAuxWidth(w - delta);
                      auxPanelWidthRef.current = next;
                      return next;
                    });
                  }}
                  onResizeEnd={() => {
                    writeDesktopAuxWidth(auxPanelWidthRef.current);
                  }}
                />
                <DesktopAuxPanel
                  width={auxPanelWidth}
                  panelRef={auxPanelRef}
                  today={today}
                  workHeaderLabel={workHeaderLabel}
                  upcoming={upcoming}
                  onOpenMiniCal={() => setMiniCalOpenRequest((n) => n + 1)}
                  onGoToDate={handleGoToDate}
                  planBlocksReady={planBlocksReady}
                  planBlocksEmptyText={planBlocksEmptyText}
                  onPlanBlocksHostChange={setPlanBlocksHost}
                />
              </>
            ) : null}
            </div>

            <WorkReminders
              viewDate={activeDate ?? undefined}
              onDayUpdated={handleDayChange}
              onUrgentAlert={() => {
                void reloadToday().catch(() => undefined);
              }}
            />
          </div>
        </>
      )}
    </AuthGate>
  );
}
