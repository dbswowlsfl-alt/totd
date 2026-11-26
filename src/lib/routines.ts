/** 매일 반복되는 출퇴근 루틴 (로컬 설정 + 일별 완료 상태는 DB 저장) */

export type RoutinePhase = "clock_in" | "clock_out";

export type DailyRoutine = {
  id: string;
  label: string;
  phase: RoutinePhase;
};

const STORAGE_KEY = "totd-daily-routines-v1";
const IN_REMINDED_KEY = "totd-routine-in-reminded-v1";
export const ROUTINES_EVENT = "totd-routines-changed";

export const CLOCK_IN_REMINDER_DELAY_MS = 5 * 60_000;

export const DEFAULT_ROUTINES: DailyRoutine[] = [
  { id: "routine-in", label: "IN", phase: "clock_in" },
  { id: "routine-report-in", label: "출업", phase: "clock_in" },
  { id: "routine-report-out", label: "퇴업", phase: "clock_out" },
  { id: "routine-out", label: "OUT", phase: "clock_out" },
];

const LEGACY_LABEL_MAP: Record<string, string> = {
  "IN 입력": "IN",
  "출근 업무보고": "출업",
  "퇴근 업무보고": "퇴업",
  "OUT 입력": "OUT",
};

function emitRoutinesChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ROUTINES_EVENT));
}

export function loadRoutines(): DailyRoutine[] {
  if (typeof window === "undefined") return DEFAULT_ROUTINES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ROUTINES;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_ROUTINES;
    return parsed
      .filter(
        (item): item is DailyRoutine =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as DailyRoutine).id === "string" &&
          typeof (item as DailyRoutine).label === "string" &&
          ((item as DailyRoutine).phase === "clock_in" ||
            (item as DailyRoutine).phase === "clock_out"),
      )
      .map((item) => {
        const trimmedLabel = item.label.trim().slice(0, 40);
        return {
          id: item.id.trim().slice(0, 64),
          label: LEGACY_LABEL_MAP[trimmedLabel] ?? trimmedLabel,
          phase: item.phase,
        };
      })
      .filter((item) => item.id.length > 0 && item.label.length > 0);
  } catch {
    return DEFAULT_ROUTINES;
  }
}

export function saveRoutines(list: DailyRoutine[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  emitRoutinesChange();
}

export function addRoutine(input: {
  label: string;
  phase: RoutinePhase;
}): DailyRoutine[] {
  const label = input.label.trim().slice(0, 40);
  if (!label) return loadRoutines();
  const current = loadRoutines();
  const next: DailyRoutine[] = [
    ...current,
    {
      id: `routine-${crypto.randomUUID().slice(0, 12)}`,
      label,
      phase: input.phase,
    },
  ];
  saveRoutines(next);
  return next;
}

export function removeRoutine(id: string): DailyRoutine[] {
  const next = loadRoutines().filter((item) => item.id !== id);
  saveRoutines(next);
  return next;
}

export function resetDefaultRoutines(): DailyRoutine[] {
  saveRoutines(DEFAULT_ROUTINES);
  return DEFAULT_ROUTINES;
}

export function hasClockInReminded(date: string, clockInAt: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(IN_REMINDED_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { key?: string };
    return parsed.key === `${date}:${clockInAt}`;
  } catch {
    return false;
  }
}

export function markClockInReminded(date: string, clockInAt: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      IN_REMINDED_KEY,
      JSON.stringify({ key: `${date}:${clockInAt}` }),
    );
  } catch {
    /* ignore */
  }
}

/** 한국어 받침에 맞춰 '을/를' 붙이기 */
export function withObjectParticle(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "항목을";
  const last = trimmed.charCodeAt(trimmed.length - 1);
  if (last >= 0xac00 && last <= 0xd7a3) {
    const hasBatchim = (last - 0xac00) % 28 !== 0;
    return `${trimmed}${hasBatchim ? "을" : "를"}`;
  }
  const upper = trimmed.toUpperCase();
  if (upper.endsWith("IN") || upper.endsWith("OUT")) {
    return `${trimmed}을`;
  }
  return `${trimmed}을(를)`;
}

export function formatIncompleteRoutineMessage(labels: string[]): string {
  if (labels.length === 0) return "";
  const joined = labels.join(", ");
  return `${withObjectParticle(joined)} 완료하지 않으셨습니다.`;
}

export async function sendRoutinePushNotification(
  title: string,
  body: string,
  tag: string,
): Promise<void> {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return;
  }
  if (Notification.permission !== "granted") return;
  const options: NotificationOptions = {
    body,
    tag,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: "/" },
  };
  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, options);
      return;
    } catch {
      /* fallback */
    }
  }
  try {
    new Notification(title, options);
  } catch {
    /* ignore */
  }
}
