"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Minus,
  Pin,
  RefreshCw,
  Search,
  Settings,
  StickyNote,
  SunMedium,
  Wallet,
  X,
} from "lucide-react";
import { CalendarPanel } from "@/components/calendar-panel";
import { DdayBanner } from "@/components/dday-banner";
import { InstallHint } from "@/components/install-hint";
import { AuthGate } from "@/components/auth-gate";
import { HeaderClock } from "@/components/header-clock";
import { LedgerPanel } from "@/components/ledger-panel";
import {
  hasCompletedOnboarding,
  OnboardingGuide,
} from "@/components/onboarding-guide";
import { SearchReportSheet } from "@/components/search-report-sheet";
import { SettingsPanel } from "@/components/settings-panel";
import { StickyNotePad } from "@/components/sticky-note-pad";
import { TodayPanel } from "@/components/today-panel";
import { WorkReminderBanner, WorkReminders } from "@/components/work-reminders";
import { Button } from "@/components/ui/button";
import { fetchDay, postDay } from "@/lib/client-api";
import {
  isTotdDesktop,
  isTotdPopupMode,
  notifyDesktopAlwaysOnTop,
  notifyDesktopCollapsed,
  notifyDesktopMinimizeToTray,
} from "@/lib/popup";
import {
  isAlwaysOnTopEnabled,
  isMinimizeToTrayEnabled,
  setAlwaysOnTopEnabled,
  SETTINGS_EVENT,
} from "@/lib/settings";
import {
  isFullDayLeave,
  nextDateKey,
  previousDateKey,
} from "@/lib/schedule";
import { formatKoreanDate, todayKeyKst } from "@/lib/time";
import type { DayLog } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tab = "today" | "calendar" | "ledger" | "settings";

/** 설치된 앱이거나, window.open 팝업 창이면 여백 없이 꽉 채움 */
function detectFramedApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    isTotdPopupMode() ||
    isTotdDesktop() ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    window.matchMedia("(display-mode: borderless)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function TotdApp() {
  const [mounted, setMounted] = useState(false);
  const [framed, setFramed] = useState(false);
  const [open, setOpen] = useState(true);
  const [entered, setEntered] = useState(false);
  const [tab, setTab] = useState<Tab>("today");
  const [day, setDay] = useState<DayLog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ledgerKey, setLedgerKey] = useState(0);
  const [cheerKey, setCheerKey] = useState(0);
  const [today, setToday] = useState<string | null>(null);
  const [viewDate, setViewDate] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [stickyOpen, setStickyOpen] = useState(false);
  const [stickyText, setStickyText] = useState("");
  const [alwaysOnTop, setAlwaysOnTopState] = useState(false);
  const [miniCalOpenRequest, setMiniCalOpenRequest] = useState(0);

  const activeDate = viewDate ?? today;

  const reloadToday = useCallback(async () => {
    if (!activeDate) return;
    const log = await fetchDay(activeDate);
    setDay(log);
    setStickyText(log.stickyNote ?? "");
  }, [activeDate]);

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        setStickyOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    const key = todayKeyKst();
    setToday(key);
    setViewDate(key);
    setFramed(detectFramedApp());
    setShowGuide(!hasCompletedOnboarding());
    const pinnedTop = isAlwaysOnTopEnabled();
    setAlwaysOnTopState(pinnedTop);
    if (isTotdDesktop()) {
      notifyDesktopAlwaysOnTop(pinnedTop);
      notifyDesktopMinimizeToTray(isMinimizeToTrayEnabled());
    }
    const onSettings = () => {
      const nextTop = isAlwaysOnTopEnabled();
      setAlwaysOnTopState(nextTop);
      if (isTotdDesktop()) {
        notifyDesktopAlwaysOnTop(nextTop);
        notifyDesktopMinimizeToTray(isMinimizeToTrayEnabled());
      }
    };
    window.addEventListener(SETTINGS_EVENT, onSettings);
    return () => window.removeEventListener(SETTINGS_EVENT, onSettings);
  }, []);

  useEffect(() => {
    if (!activeDate) return;
    let cancelled = false;
    fetchDay(activeDate)
      .then((log) => {
        if (!cancelled) {
          setDay(log);
          setStickyText(log.stickyNote ?? "");
          setMounted(true);
          requestAnimationFrame(() => setEntered(true));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "불러오지 못했어요.");
          setMounted(true);
          requestAnimationFrame(() => setEntered(true));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeDate]);

  function handleDayChange(next: DayLog) {
    setDay(next);
  }

  function handleGoToDate(date: string) {
    setViewDate(date);
    setTab("today");
  }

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

  if (!mounted) {
    return (
      <div
        className={cn(
          "flex min-h-full flex-1 items-center justify-center",
          framed ? "bg-white" : "bg-[#F2F4F6]",
        )}
      >
        <div className="h-9 w-9 animate-pulse rounded-full bg-[#E5E8EB]" />
      </div>
    );
  }

  const doneCount =
    day?.tasks.filter((task) => task.status === "done").length ?? 0;
  const doingCount =
    day?.tasks.filter((task) => task.status === "doing").length ?? 0;
  const total = day?.tasks.length ?? 0;
  const progress = total === 0 ? 0 : Math.round((doneCount / total) * 100);
  const desktop = isTotdDesktop();
  const panelOpen = open;
  const stickyInToday =
    tab === "today" &&
    Boolean(day?.clockInAt) &&
    Boolean(day && !isFullDayLeave(day.workForm));
  const stickyNoteElement = (
    <StickyNotePad
      open={stickyOpen}
      variant={stickyInToday ? "beside" : "inline"}
      onClose={() => setStickyOpen(false)}
      value={stickyText}
      onValueChange={(next) => {
        setStickyText(next);
        setDay((prev) => (prev ? { ...prev, stickyNote: next } : prev));
      }}
      onPromoteToTask={
        activeDate
          ? async ({ title, startTime, endTime }) => {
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
                  err instanceof Error
                    ? err.message
                    : "할 일로 옮기지 못했어요.",
                );
                return false;
              }
            }
          : undefined
      }
    />
  );

  function setPanelOpen(nextOpen: boolean) {
    setOpen(nextOpen);
    notifyDesktopCollapsed(!nextOpen);
  }

  function closePanel() {
    if (framed) {
      window.close();
      return;
    }
    setPanelOpen(false);
  }

  return (
    <AuthGate framed={framed}>
    <>
    {showGuide ? (
      <OnboardingGuide onDone={() => setShowGuide(false)} />
    ) : null}
    <div
      className={cn(
        "relative flex min-h-full flex-1 items-center justify-center overflow-hidden",
        desktop
          ? "bg-transparent p-0"
          : framed
            ? "bg-white p-0"
            : "bg-[#F4F5F7] px-4 py-8",
      )}
    >
      {!framed ? (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(ellipse at 50% -10%, rgba(49,130,246,0.06), transparent 52%), linear-gradient(180deg, #F7F8FA 0%, #F4F5F7 100%)",
          }}
        />
      ) : null}

      {!panelOpen ? (
        desktop ? (
          <div
            className={cn(
              "fixed inset-x-2 top-2 z-50 mx-auto flex max-w-[560px] items-center gap-2 rounded-[24px] bg-white px-3 py-2.5 shadow-[0_8px_28px_rgba(25,31,40,0.16),0_1px_2px_rgba(25,31,40,0.06)] ring-1 ring-black/[0.06] transition-all duration-200",
              entered ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0",
            )}
          >
            <span
              className="app-drag flex shrink-0 cursor-move items-center px-1 text-[#B0B8C1]"
              title="드래그해 창 이동"
              aria-hidden
            >
              <GripHorizontal className="size-4" />
            </span>
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="app-no-drag flex min-w-0 flex-1 items-center gap-2.5 text-left"
              aria-label="totd 펼치기"
            >
              <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#EBF4FF] text-[11px] font-bold text-[#3182F6]">
                {progress}%
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold tracking-tight text-[#191F28]">
                  {total > 0 ? `오늘 ${doneCount}개 끝냈어요` : "Totd"}
                </p>
                <p className="text-[11px] text-[#8B95A1]">
                  {total > 0
                    ? `전체 ${total} · 진행 ${doingCount} · 눌러서 펼치기`
                    : "눌러서 펼치기"}
                </p>
              </div>
              <ChevronDown className="size-4 shrink-0 text-[#8B95A1]" />
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="app-no-drag shrink-0 text-[#B0B8C1] hover:bg-[#F2F4F6] hover:text-[#191F28]"
              onClick={closePanel}
              aria-label="닫기"
            >
              <X className="size-4" />
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            className={cn(
              "fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-[28px] bg-white px-4 py-3 shadow-[0_8px_28px_rgba(25,31,40,0.08),0_1px_2px_rgba(25,31,40,0.04)] ring-1 ring-black/[0.03] transition-all duration-300 hover:scale-[1.015] active:scale-[0.985]",
              entered ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
            )}
            aria-label="totd 열기"
          >
            <div className="grid size-10 place-items-center rounded-full bg-[#EBF4FF] text-[12px] font-bold text-[#3182F6]">
              {progress}%
            </div>
            <div className="pr-1 text-left">
              <p className="text-[14px] font-bold tracking-tight text-[#191F28]">
                {total > 0 ? `오늘 ${doneCount}개 끝냈어요` : "totd"}
              </p>
              <p className="text-[11.5px] text-[#8B95A1]">
                {total > 0 ? `전체 ${total} · 진행 ${doingCount}` : "눌러서 열기"}
              </p>
            </div>
          </button>
        )
      ) : null}

      {panelOpen ? (
        <section
          className={cn(
            "relative z-10 flex w-full flex-col overflow-hidden bg-white transition-all duration-400 ease-out",
            // exe(desktop): 프레임리스 + 둥근 팝업 / PWA: 창 꽉 채움 / 웹: 카드
            isTotdDesktop()
              ? "h-dvh max-w-none rounded-[28px] shadow-[0_12px_40px_rgba(25,31,40,0.18)] ring-1 ring-black/[0.06]"
              : framed
                ? "h-dvh max-w-none rounded-none shadow-none"
                : "h-[min(760px,94vh)] max-w-[400px] rounded-[28px] shadow-[0_8px_28px_rgba(25,31,40,0.08),0_1px_2px_rgba(25,31,40,0.04)] ring-1 ring-black/[0.03]",
            entered
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-6 scale-[0.985] opacity-0",
          )}
          aria-label="Totd — Task of the Day"
        >
          <header className="app-drag relative w-full shrink-0">
            <div className="mx-auto flex w-full max-w-[560px] items-center justify-between gap-3 px-5 pt-6 pb-3">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <p className="text-[26px] leading-none font-extrabold tracking-tight text-[#191F28]">
                    Totd
                  </p>
                  <p className="text-[12px] font-medium tracking-tight text-[#B0B8C1]">
                    Task of the Day
                  </p>
                </div>
                <div className="mt-2 flex items-center gap-0.5 overflow-hidden">
                  <button
                    type="button"
                    disabled={busy || !activeDate}
                    onClick={() => {
                      if (!activeDate) return;
                      setViewDate(previousDateKey(activeDate));
                      setTab("today");
                    }}
                    className="app-no-drag grid size-6 shrink-0 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#F4F5F7] hover:text-[#3182F6] disabled:opacity-40"
                    aria-label="이전 날"
                    title="이전 날"
                  >
                    <ChevronLeft className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!activeDate}
                    onClick={() => {
                      setTab("today");
                      setMiniCalOpenRequest((n) => n + 1);
                    }}
                    className="app-no-drag min-w-0 truncate rounded-md px-1 text-left text-[13px] font-medium text-[#8B95A1] transition-colors hover:bg-[#EDF5FF] hover:text-[#3182F6] disabled:opacity-40"
                    aria-label="미니달력에서 날짜 고르기"
                    title="눌러서 미니달력 열기"
                  >
                    {activeDate ? formatKoreanDate(activeDate) : "…"}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !activeDate}
                    onClick={() => {
                      if (!activeDate) return;
                      setViewDate(nextDateKey(activeDate));
                      setTab("today");
                    }}
                    className="app-no-drag grid size-6 shrink-0 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#F4F5F7] hover:text-[#3182F6] disabled:opacity-40"
                    aria-label="다음 날"
                    title="다음 날"
                  >
                    <ChevronRight className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRefresh()}
                    className="app-no-drag grid size-6 shrink-0 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#F4F5F7] hover:text-[#3182F6] disabled:opacity-40"
                    aria-label="새로고침"
                    title={
                      day?.clockInAt
                        ? "다시 입력 · 사진 바꾸기"
                        : "사진 바꾸기"
                    }
                  >
                    <RefreshCw
                      className={cn("size-3.5", busy && "animate-spin")}
                    />
                  </button>
                  {today && activeDate && activeDate !== today ? (
                    <button
                      type="button"
                      className="app-no-drag shrink-0 rounded-full bg-[#EDF5FF] px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-[#3182F6]"
                      onClick={() => {
                        setViewDate(today);
                        setTab("today");
                      }}
                    >
                      오늘로
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="app-no-drag flex items-center gap-0.5">
                <HeaderClock />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    "relative",
                    stickyOpen
                      ? "bg-[#FFFBEB] text-[#D97706] hover:bg-[#FEF3C7] hover:text-[#B45309] dark:bg-[#2A2518] dark:text-[#FBBF24]"
                      : "text-[#8B95A1] hover:bg-[#F2F4F6] hover:text-[#D97706]",
                  )}
                  onClick={() => setStickyOpen((prev) => !prev)}
                  aria-expanded={stickyOpen}
                  aria-label="자유 메모장 열기"
                  title="메모장 (Alt+M)"
                >
                  <StickyNote className="size-4" />
                  {stickyText.trim().length > 0 && !stickyOpen ? (
                    <span
                      className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[#F59E0B] ring-2 ring-white dark:ring-[#191F28]"
                      aria-label="작성된 메모 있음"
                    />
                  ) : null}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-[#8B95A1] hover:bg-[#F2F4F6] hover:text-[#3182F6]"
                  onClick={() => setSearchOpen(true)}
                  aria-label="검색 및 주간 리포트"
                  title="검색 · 주간 리포트"
                >
                  <Search className="size-4" />
                </Button>
                {desktop ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={cn(
                      "hover:bg-[#F2F4F6]",
                      alwaysOnTop
                        ? "text-[#3182F6]"
                        : "text-[#B0B8C1] hover:text-[#191F28]",
                    )}
                    onClick={() => {
                      const next = !alwaysOnTop;
                      setAlwaysOnTopEnabled(next);
                      setAlwaysOnTopState(next);
                      notifyDesktopAlwaysOnTop(next);
                    }}
                    aria-pressed={alwaysOnTop}
                    aria-label="항상 위 고정"
                    title={alwaysOnTop ? "항상 위 해제" : "항상 위 고정"}
                  >
                    <Pin className="size-4" />
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-[#B0B8C1] hover:bg-[#F2F4F6] hover:text-[#191F28]"
                  onClick={() => setPanelOpen(false)}
                  aria-label="접어두기"
                  title="접어두기"
                >
                  <Minus />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-[#B0B8C1] hover:bg-[#F2F4F6] hover:text-[#191F28]"
                  onClick={closePanel}
                  aria-label="닫기"
                  title="닫기"
                >
                  <X />
                </Button>
              </div>
            </div>
          </header>

          <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="mx-auto w-full max-w-[560px] shrink-0">
            {error ? (
              <div className="mx-5 mb-2 rounded-2xl bg-[#FFF1F1] px-3.5 py-2.5 text-[12px] text-[#F04452]">
                {error}
                <button
                  type="button"
                  className="ml-2 font-semibold underline"
                  onClick={() => {
                    setError(null);
                    void reloadToday().catch(() => undefined);
                  }}
                >
                  다시 시도
                </button>
              </div>
            ) : null}

            {/* 완전 앱(standalone)만 숨김. 임시 팝업(?popup=1)은 주소창 안내를 보여줌 */}
            {tab === "today" ? <InstallHint /> : null}
            {tab === "today" ? (
              <DdayBanner onGoToDate={handleGoToDate} />
            ) : null}
            {tab === "today" ? <WorkReminderBanner /> : null}
            {!stickyInToday ? stickyNoteElement : null}
          </div>

          <div className="mx-auto flex min-h-0 w-full max-w-[560px] flex-1 flex-col">
            {tab === "today" && day ? (
              <TodayPanel
                day={day}
                cheerKey={cheerKey}
                onChange={handleDayChange}
                onGoToDate={handleGoToDate}
                busy={busy}
                setBusy={setBusy}
                setError={setError}
                miniCalOpenRequest={miniCalOpenRequest}
                stickyNoteSlot={
                  stickyInToday && stickyOpen ? stickyNoteElement : null
                }
              />
            ) : null}
            {tab === "calendar" ? <CalendarPanel setError={setError} /> : null}
            {tab === "ledger" ? (
              <LedgerPanel refreshKey={ledgerKey} setError={setError} />
            ) : null}
            {tab === "settings" ? (
              <SettingsPanel
                day={day}
                onDayChange={handleDayChange}
                setError={setError}
              />
            ) : null}
          </div>
          </div>

          <nav className="shrink-0 border-t border-[#E5E8EB]/80 bg-white/90 px-3 pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] backdrop-blur-md">
            <div className="mx-auto grid w-full max-w-[560px] grid-cols-4">
              {(
                [
                  { id: "today", label: "오늘", icon: SunMedium },
                  { id: "calendar", label: "캘린더", icon: CalendarDays },
                  { id: "ledger", label: "가계부", icon: Wallet },
                  { id: "settings", label: "설정", icon: Settings },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      if (item.id === "ledger") setLedgerKey((v) => v + 1);
                    }}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-semibold tracking-tight transition-colors duration-150",
                      active ? "text-[#3182F6]" : "text-[#B0B8C1]",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-[22px]",
                        active ? "stroke-[2.25]" : "stroke-[1.75]",
                      )}
                    />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>

          <SearchReportSheet
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onGoToDate={(date) => {
              handleGoToDate(date);
            }}
          />
        </section>
      ) : null}

      <WorkReminders
        viewDate={activeDate ?? undefined}
        onDayUpdated={handleDayChange}
        onUrgentAlert={() => setPanelOpen(true)}
      />
    </div>
    </>
    </AuthGate>
  );
}
