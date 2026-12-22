import type { CalendarEventKind } from "@/lib/types";

const STORAGE_KEY = "totd-work-shift-colors-v1";
export const WORK_SHIFT_COLORS_EVENT = "totd-work-shift-colors";

export type WorkShiftColorKey =
  | "work_day"
  | "work_night"
  | "work_night_out"
  | "work_exam";

export const WORK_SHIFT_COLOR_ORDER: WorkShiftColorKey[] = [
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
];

export const WORK_SHIFT_COLOR_LABEL: Record<WorkShiftColorKey, string> = {
  work_day: "일근",
  work_night: "야근",
  work_night_out: "야출",
  work_exam: "시험일",
};

export type WorkShiftColors = Record<WorkShiftColorKey, string>;

export const DEFAULT_WORK_SHIFT_COLORS: WorkShiftColors = {
  work_day: "#3DDC97",
  work_night: "#5B8DEF",
  work_night_out: "#F25C9B",
  work_exam: "#F5B942",
};

const WORK_SHIFT_KIND_SET = new Set<CalendarEventKind>(WORK_SHIFT_COLOR_ORDER);

export function isWorkShiftSurfaceKind(
  kind: CalendarEventKind,
): kind is WorkShiftColorKey {
  return WORK_SHIFT_KIND_SET.has(kind);
}

export function textColorOnBar(hex: string): string {
  const raw = hex.replace("#", "");
  if (raw.length !== 6) return "#191F28";
  const n = Number.parseInt(raw, 16);
  if (Number.isNaN(n)) return "#191F28";
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luma > 0.72 ? "#191F28" : "#ffffff";
}

export type WorkShiftBubble = {
  glyph: string;
  bg: string;
  text: string;
  ink: string;
  label: string;
};

const GLYPH: Record<WorkShiftColorKey, string> = {
  work_day: "일",
  work_night: "야",
  work_night_out: "얓",
  work_exam: "시",
};

export function buildWorkShiftBubbles(
  colors: WorkShiftColors,
): Partial<Record<WorkShiftColorKey, WorkShiftBubble>> {
  const out: Partial<Record<WorkShiftColorKey, WorkShiftBubble>> = {};
  for (const key of WORK_SHIFT_COLOR_ORDER) {
    const bg = colors[key];
    out[key] = {
      glyph: GLYPH[key],
      bg,
      text: textColorOnBar(bg),
      ink: bg,
      label: WORK_SHIFT_COLOR_LABEL[key],
    };
  }
  return out;
}

/** #RGB, #RRGGBB, RRGGBB → #RRGGBB (대문자). 잘못된 값은 null */
export function normalizeHexColor(input: string): string | null {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  const body = withHash.slice(1);
  if (/^[0-9a-fA-F]{6}$/.test(body)) {
    return `#${body.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(body)) {
    const [r, g, b] = body.split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function parseWorkShiftColors(
  raw: unknown,
): WorkShiftColors | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const next = { ...DEFAULT_WORK_SHIFT_COLORS };
  for (const key of WORK_SHIFT_COLOR_ORDER) {
    const v = obj[key];
    if (typeof v !== "string") return null;
    const hex = normalizeHexColor(v);
    if (!hex) return null;
    next[key] = hex;
  }
  return next;
}

export function getWorkShiftColors(): WorkShiftColors {
  if (typeof window === "undefined") return { ...DEFAULT_WORK_SHIFT_COLORS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WORK_SHIFT_COLORS };
    const parsed = parseWorkShiftColors(JSON.parse(raw));
    return parsed ?? { ...DEFAULT_WORK_SHIFT_COLORS };
  } catch {
    return { ...DEFAULT_WORK_SHIFT_COLORS };
  }
}

export function setWorkShiftColors(colors: WorkShiftColors): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(colors));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WORK_SHIFT_COLORS_EVENT));
  }
}

export function resetWorkShiftColors(): void {
  localStorage.removeItem(STORAGE_KEY);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WORK_SHIFT_COLORS_EVENT));
  }
}

export function formatHexForInput(hex: string): string {
  return normalizeHexColor(hex) ?? hex;
}