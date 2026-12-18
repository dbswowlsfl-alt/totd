/** 설정에서 카테고리 저장 후 다른 탭이 색을 다시 읽도록 */
export const TASK_LABELS_UPDATED_EVENT = "totd-task-labels-updated";

export function notifyTaskLabelsUpdated(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TASK_LABELS_UPDATED_EVENT));
}

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9A-Fa-f]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = m[1]!;
  return {
    r: parseInt(n.slice(0, 2), 16),
    g: parseInt(n.slice(2, 4), 16),
    b: parseInt(n.slice(4, 6), 16),
  };
}

function toHex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mix(
  fg: { r: number; g: number; b: number },
  bg: { r: number; g: number; b: number },
  t: number,
) {
  return {
    r: fg.r * t + bg.r * (1 - t),
    g: fg.g * t + bg.g * (1 - t),
    b: fg.b * t + bg.b * (1 - t),
  };
}

/** 블록·칩용 연한 카테고리 색 */
export function softLabelBlockStyle(hex: string): {
  backgroundColor: string;
  borderColor: string;
  color: string;
} {
  const base = parseHex(hex);
  if (!base) {
    return {
      backgroundColor: "#EDF5FF",
      borderColor: "#C5DCFF",
      color: "#1B3A66",
    };
  }
  const white = { r: 255, g: 255, b: 255 };
  const bg = mix(base, white, 0.22);
  const border = mix(base, white, 0.45);
  const text = mix(base, { r: 25, g: 35, b: 50 }, 0.75);
  return {
    backgroundColor: toHex(bg.r, bg.g, bg.b),
    borderColor: toHex(border.r, border.g, border.b),
    color: toHex(text.r, text.g, text.b),
  };
}