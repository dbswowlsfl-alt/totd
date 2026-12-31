"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Bell, BellOff, Check, Clock, X } from "lucide-react";
import {
  fetchEvents,
  fetchTasksInRange,
  patchTask,
  REMINDERS_REFRESH_EVENT,
} from "@/lib/client-api";
import {
  buildTaskReminders,
  buildWorkReminders,
  loadFiredReminderIds,
  markReminderFired,
  reminderRangeKeys,
  type WorkReminder,
} from "@/lib/work-reminders";
import { isWorkRemindersEnabled, SETTINGS_EVENT } from "@/lib/settings";
import { todayKeyKst } from "@/lib/time";
import type { DayLog } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const DISMISS_KEY = "totd-remind-perm-dismissed";
export const TRIGGER_TEST_REMINDER_EVENT = "totd-test-deadline-alert";

async function showBrowserNotification(reminder: WorkReminder): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return;
  }

  const options: NotificationOptions = {
    body: reminder.body,
    tag: reminder.id,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    requireInteraction: reminder.kind !== "work",
    data: { url: "/" },
  };

  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(reminder.title, options);
      return;
    } catch {
      // fall through
    }
  }

  try {
    new Notification(reminder.title, options);
  } catch {
    // ignore browser notification failures
  }
}

type DeadlineAlertModalProps = {
  alert: WorkReminder | null;
  queueCount: number;
  busy: boolean;
  onComplete: () => void;
  onDismiss: () => void;
};

function DeadlineAlertModal({
  alert,
  queueCount,
  busy,
  onComplete,
  onDismiss,
}: DeadlineAlertModalProps) {
  const [renderedAlert, setRenderedAlert] = useState<WorkReminder | null>(alert);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (alert) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        setRenderedAlert(alert);
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    const raf = requestAnimationFrame(() => setVisible(false));
    const timer = window.setTimeout(() => setRenderedAlert(null), 220);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [alert]);

  useEffect(() => {
    if (!alert) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [alert, onDismiss]);

  if (!renderedAlert) return null;

  const isDeadline = renderedAlert.kind === "deadline";
  const isFinal = renderedAlert.offsetMin <= 2;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[70] flex items-center justify-center p-4 transition-all duration-200 ease-out",
        visible
          ? "bg-[#2A0408]/60 opacity-100 backdrop-blur-[3px]"
          : "pointer-events-none bg-black/0 opacity-0 backdrop-blur-0",
      )}
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="마감 알림 닫기"
        onClick={onDismiss}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="deadline-alert-countdown"
        aria-describedby="deadline-alert-headline"
        className={cn(
          "relative z-[1] w-full max-w-[404px] overflow-hidden rounded-[28px] border-[3px] border-[#F04452] bg-white shadow-[0_24px_72px_rgba(240,68,82,0.46)] transition-all duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] dark:border-[#FF4D5E] dark:bg-[#191114]",
          visible
            ? "translate-y-0 scale-100 opacity-100"
            : "translate-y-3 scale-[0.94] opacity-0",
        )}
      >
        <div className="h-2 w-full bg-gradient-to-r from-[#E60023] via-[#F04452] to-[#FF3B4E]" />

        <div className="px-6 pt-5 pb-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFE4E8] px-3 py-1 text-[12px] font-black tracking-wide text-[#D90429] dark:bg-[#3D121A] dark:text-[#FF6B78]">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F04452] opacity-80" />
                  <span className="relative inline-flex size-2 rounded-full bg-[#E60023]" />
                </span>
                <AlertTriangle className="size-3.5 stroke-[2.5]" />
                {isDeadline ? "마감 임박 알림" : "일정 임박 알림"}
              </span>
              {renderedAlert.isPreview ? (
                <span className="rounded-full bg-[var(--totd-gray-100)] px-2 py-0.5 text-[11px] font-bold text-[#6B7684] dark:bg-[#2A2226] dark:text-[#A3AEB9]">
                  미리보기
                </span>
              ) : null}
              {queueCount > 1 ? (
                <span className="rounded-full bg-[#F04452] px-2 py-0.5 text-[11px] font-extrabold text-white">
                  1 / {queueCount}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="닫기"
              className="grid size-8 shrink-0 place-items-center rounded-full text-[#8B95A1] transition-colors hover:bg-[#FFF0F1] hover:text-[#D90429] dark:hover:bg-[#3A141B]"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-5 text-center">
            <p
              id="deadline-alert-countdown"
              className={cn(
                "text-[44px] leading-none font-black tracking-tight text-[#E60023] sm:text-[50px] dark:text-[#FF3B4E]",
                isFinal && "animate-pulse",
              )}
            >
              {isDeadline
                ? `마감 ${renderedAlert.offsetMin}분 전!`
                : `${renderedAlert.offsetMin}분 전!`}
            </p>

            <p
              id="deadline-alert-headline"
              className="mt-4 text-[25px] leading-[1.3] font-black tracking-tight break-keep text-[#D90429] sm:text-[28px] dark:text-[#FF5263]"
            >
              {renderedAlert.headline}
            </p>

            <div className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#FFF0F1] px-4 py-2 text-[15px] font-extrabold tabular-nums text-[#C80022] dark:bg-[#3A1219] dark:text-[#FF808E]">
              <Clock className="size-4 stroke-[2.5]" />
              <span>
                {isDeadline ? "마감 시각" : "예정 시각"} {renderedAlert.startHm}
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2">
            {!renderedAlert.isPreview ? (
              <Button
                type="button"
                disabled={busy}
                onClick={onComplete}
                className="h-12 w-full rounded-2xl bg-[#E60023] text-[15px] font-extrabold text-white shadow-[0_6px_18px_rgba(230,0,35,0.32)] hover:bg-[#C80022]"
              >
                <Check className="mr-1.5 size-4 stroke-[3]" />
                {busy ? "완료 처리 중…" : "지금 완료 처리"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant={renderedAlert.isPreview ? "default" : "ghost"}
              disabled={busy}
              onClick={onDismiss}
              className={cn(
                "h-11 w-full rounded-2xl text-[14px] font-bold",
                renderedAlert.isPreview
                  ? "bg-[#E60023] text-white hover:bg-[#C80022]"
                  : "bg-[var(--totd-gray-100)] text-[#191F28] hover:bg-[var(--totd-border)] dark:bg-[var(--totd-hover)] dark:text-[#F2F4F6] dark:hover:bg-[var(--totd-hover)]",
              )}
            >
              {queueCount > 1 ? "확인 · 다음 알림 보기" : "확인했어요"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

type WorkRemindersProps = {
  viewDate?: string;
  onDayUpdated?: (day: DayLog) => void;
  onUrgentAlert?: () => void;
};

/** 앱 전역 알림 엔진: 할 일(일정·마감) 10/5/2분 전 큰 빨간 알림 + OS 푸시, 업무 일정 10/5분 전 OS 푸시 */
export function WorkReminders({
  viewDate,
  onDayUpdated,
  onUrgentAlert,
}: WorkRemindersProps) {
  const [alertQueue, setAlertQueue] = useState<WorkReminder[]>([]);
  const [completing, setCompleting] = useState(false);
  const timersRef = useRef<number[]>([]);
  const onUrgentAlertRef = useRef(onUrgentAlert);
  useEffect(() => {
    onUrgentAlertRef.current = onUrgentAlert;
  }, [onUrgentAlert]);

  const enqueueInAppAlert = useCallback((reminder: WorkReminder) => {
    setAlertQueue((prev) => {
      if (prev.some((item) => item.id === reminder.id)) return prev;
      return [...prev, reminder];
    });
    onUrgentAlertRef.current?.();
  }, []);

  useEffect(() => {
    const onTestAlert = () => {
      const now = Date.now();
      enqueueInAppAlert({
        id: `preview:${now}`,
        kind: "scheduled",
        eventId: "preview",
        taskTitle: "교육 참석",
        date: todayKeyKst(),
        startHm: "09:00",
        offsetMin: 5,
        fireAt: now,
        targetAt: now + 5 * 60_000,
        title: "일정 5분 전!",
        body: "9시에 교육 참석 예정입니다!",
        headline: "9시에 교육 참석 예정입니다!",
        isPreview: true,
      });
    };
    window.addEventListener(TRIGGER_TEST_REMINDER_EVENT, onTestAlert);
    return () =>
      window.removeEventListener(TRIGGER_TEST_REMINDER_EVENT, onTestAlert);
  }, [enqueueInAppAlert]);

  useEffect(() => {
    let cancelled = false;

    function clearTimers() {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    }

    function arm(reminders: WorkReminder[]) {
      clearTimers();
      if (!isWorkRemindersEnabled()) return;
      const fired = loadFiredReminderIds();
      const now = Date.now();
      for (const reminder of reminders) {
        if (fired.has(reminder.id)) continue;
        const delay = Math.max(0, reminder.fireAt - now);
        const timer = window.setTimeout(() => {
          if (cancelled) return;
          if (!isWorkRemindersEnabled()) return;
          if (loadFiredReminderIds().has(reminder.id)) return;
          markReminderFired(reminder.id);
          if (reminder.kind !== "work") {
            enqueueInAppAlert(reminder);
          }
          void showBrowserNotification(reminder);
        }, delay);
        timersRef.current.push(timer);
      }
    }

    async function refresh() {
      try {
        if (!isWorkRemindersEnabled()) {
          clearTimers();
          return;
        }
        const { from, to } = reminderRangeKeys();
        const [events, tasks] = await Promise.all([
          fetchEvents(from, to).catch(() => []),
          fetchTasksInRange(from, to).catch(() => []),
        ]);
        if (cancelled) return;

        const openTaskIds = new Set(
          tasks.filter((t) => t.status !== "done").map((t) => t.id),
        );
        setAlertQueue((prev) =>
          prev.filter(
            (item) =>
              item.isPreview ||
              item.kind === "work" ||
              openTaskIds.has(item.eventId),
          ),
        );

        const combined = [
          ...buildWorkReminders(events),
          ...buildTaskReminders(tasks),
        ].sort((a, b) => a.fireAt - b.fireAt);
        arm(combined);
      } catch {
        // ignore network blips; next tick retries
      }
    }

    void refresh();
    const poll = window.setInterval(() => void refresh(), 25_000);
    const onFocus = () => void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onSettings = () => void refresh();
    const onTasksRefresh = () => void refresh();

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(SETTINGS_EVENT, onSettings);
    window.addEventListener(REMINDERS_REFRESH_EVENT, onTasksRefresh);

    return () => {
      cancelled = true;
      clearTimers();
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(SETTINGS_EVENT, onSettings);
      window.removeEventListener(REMINDERS_REFRESH_EVENT, onTasksRefresh);
    };
  }, [enqueueInAppAlert]);

  const activeAlert = alertQueue[0] ?? null;

  const dismissCurrent = useCallback(() => {
    setAlertQueue((prev) => prev.slice(1));
  }, []);

  const completeCurrent = useCallback(async () => {
    if (!activeAlert || activeAlert.isPreview) {
      dismissCurrent();
      return;
    }
    setCompleting(true);
    try {
      const updated = await patchTask(activeAlert.eventId, "done", viewDate);
      onDayUpdated?.(updated);
      setAlertQueue((prev) =>
        prev.filter((item) => item.eventId !== activeAlert.eventId),
      );
    } catch {
      dismissCurrent();
    } finally {
      setCompleting(false);
    }
  }, [activeAlert, dismissCurrent, onDayUpdated, viewDate]);

  return (
    <DeadlineAlertModal
      alert={activeAlert}
      queueCount={alertQueue.length}
      busy={completing}
      onComplete={() => void completeCurrent()}
      onDismiss={dismissCurrent}
    />
  );
}

/** 오늘 탭 상단: 브라우저 OS 푸시 알림 권한 안내 배너 */
export function WorkReminderBanner() {
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [dismissed, setDismissed] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof Notification === "undefined") {
      setPermission("unsupported");
      setReady(true);
      return;
    }
    setPermission(Notification.permission);
    setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    setReady(true);
  }, []);

  async function enable() {
    if (typeof Notification === "undefined") return;
    const next = await Notification.requestPermission();
    setPermission(next);
    if (next === "granted") {
      localStorage.removeItem(DISMISS_KEY);
      setDismissed(false);
    }
  }

  if (!ready || permission === "unsupported" || permission === "granted") {
    return null;
  }
  if (permission === "denied" || dismissed) return null;

  return (
    <div className="mx-2 mb-1 rounded-2xl bg-[var(--totd-accent-wash-2)] px-3.5 py-2.5">
      <div className="flex items-start gap-2">
        <Bell className="mt-0.5 size-4 shrink-0 text-[var(--totd-accent)]" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#191F28]">
            일정 · 마감 알림
          </p>
          <p className="mt-0.5 text-[12px] leading-snug text-[#4E5968]">
            할 일 일정·마감 10분·5분·2분 전, 업무 일정 10분·5분 전에 알려줄게요.
          </p>
          <Button
            type="button"
            size="sm"
            className="mt-2 h-8 rounded-xl bg-[var(--totd-accent)] px-3 text-[12px] text-white hover:bg-[var(--totd-blue-press)]"
            onClick={() => void enable()}
          >
            알림 켜기
          </Button>
        </div>
        <button
          type="button"
          className="shrink-0 rounded-lg p-1 text-[#B0B8C1] hover:bg-white hover:text-[#191F28]"
          aria-label="닫기"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, "1");
            setDismissed(true);
          }}
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** 설정에서 다시 켤 때 쓰는 작은 상태 표시 (옵션) */
export function WorkReminderStatus() {
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");

  useEffect(() => {
    if (typeof Notification === "undefined") {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission);
  }, []);

  if (permission === "unsupported") return null;
  if (permission === "granted") {
    return (
      <p className="flex items-center gap-1 text-[11px] text-[#8B95A1]">
        <Bell className="size-3" /> 업무 알림 켜짐
      </p>
    );
  }
  return (
    <p className="flex items-center gap-1 text-[11px] text-[#8B95A1]">
      <BellOff className="size-3" /> 업무 알림 꺼짐
    </p>
  );
}
