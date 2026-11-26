"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, X } from "lucide-react";
import { fetchEvents, fetchTasksInRange } from "@/lib/client-api";
import {
  buildTaskReminders,
  buildWorkReminders,
  loadFiredReminderIds,
  markReminderFired,
  reminderRangeKeys,
  type WorkReminder,
} from "@/lib/work-reminders";
import {
  isWorkRemindersEnabled,
  SETTINGS_EVENT,
} from "@/lib/settings";
import { Button } from "@/components/ui/button";

const DISMISS_KEY = "totd-remind-perm-dismissed";

async function showReminder(reminder: WorkReminder): Promise<void> {
  const options: NotificationOptions = {
    body: reminder.body,
    tag: reminder.id,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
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

  if (typeof Notification !== "undefined") {
    new Notification(reminder.title, options);
  }
}

export function WorkReminders() {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    "default",
  );
  const [dismissed, setDismissed] = useState(true);
  const [ready, setReady] = useState(false);
  const timersRef = useRef<number[]>([]);
  const remindersRef = useRef<WorkReminder[]>([]);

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

  useEffect(() => {
    if (!ready || permission !== "granted") return;

    let cancelled = false;
    const fired = loadFiredReminderIds();

    function clearTimers() {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    }

    function arm(reminders: WorkReminder[]) {
      clearTimers();
      if (!isWorkRemindersEnabled()) return;
      remindersRef.current = reminders;
      const now = Date.now();
      for (const reminder of reminders) {
        if (fired.has(reminder.id)) continue;
        const delay = Math.max(0, reminder.fireAt - now);
        const timer = window.setTimeout(() => {
          if (cancelled) return;
          if (!isWorkRemindersEnabled()) return;
          if (loadFiredReminderIds().has(reminder.id)) return;
          markReminderFired(reminder.id);
          void showReminder(reminder);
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
          fetchEvents(from, to),
          fetchTasksInRange(from, to).catch(() => []),
        ]);
        if (cancelled) return;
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
    const poll = window.setInterval(() => void refresh(), 60_000);
    const onFocus = () => void refresh();
    const onSettings = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener(SETTINGS_EVENT, onSettings);

    return () => {
      cancelled = true;
      clearTimers();
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(SETTINGS_EVENT, onSettings);
    };
  }, [ready, permission]);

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
    <div className="mx-2 mb-1 rounded-2xl bg-[#F2F8FF] px-3.5 py-2.5">
      <div className="flex items-start gap-2">
        <Bell className="mt-0.5 size-4 shrink-0 text-[#3182F6]" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#191F28]">
            업무 일정 알림
          </p>
          <p className="mt-0.5 text-[12px] leading-snug text-[#4E5968]">
            근무·업무 일정 시작 10분·5분 전에 알려줄게요. 개인 일정은 제외해요.
          </p>
          <Button
            type="button"
            size="sm"
            className="mt-2 h-8 rounded-xl bg-[#3182F6] px-3 text-[12px] text-white hover:bg-[#1B64DA]"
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
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    "default",
  );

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
