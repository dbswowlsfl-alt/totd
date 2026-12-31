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

/**
 * 블록·칩용 카테고리 색.
 * 실제 배경·글자색은 globals.css 의 `.plan-label-block` 이 `--label-color` 에서
 * 라이트/다크에 맞춰 파생한다(다크에서 밝은 파스텔 위 흰 글씨가 묻히던 문제 수정).
 */
export function softLabelBlockStyle(hex: string): {
  "--label-color": string;
} {
  const base = parseHex(hex);
  return {
    "--label-color": base ? toHex(base.r, base.g, base.b) : "#3182F6",
  };
}