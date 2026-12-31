const AUX_WIDTH_KEY = "totd-desktop-aux-width";
const TIMELINE_SIDE_KEY = "totd-desktop-timeline-side";
const AUX_TAB_KEY = "totd-desktop-aux-tab";

export const DESKTOP_AUX_WIDTH_DEFAULT = 400;
export const DESKTOP_AUX_WIDTH_MIN = 300;
export const DESKTOP_AUX_WIDTH_MAX = 560;

export type DesktopTimelineSide = "left" | "right";
export const DESKTOP_TIMELINE_SIDE_DEFAULT: DesktopTimelineSide = "right";

/** 오늘 오른쪽 보조 패널의 보기 — 타임블록 / 요청 체크리스트 (기본 타임블록) */
export type DesktopAuxTab = "blocks" | "requests";
export const DESKTOP_AUX_TAB_DEFAULT: DesktopAuxTab = "blocks";

export function clampDesktopAuxWidth(px: number): number {
  return Math.round(
    Math.min(DESKTOP_AUX_WIDTH_MAX, Math.max(DESKTOP_AUX_WIDTH_MIN, px)),
  );
}

export function readDesktopAuxWidth(): number {
  if (typeof window === "undefined") return DESKTOP_AUX_WIDTH_DEFAULT;
  try {
    const raw = localStorage.getItem(AUX_WIDTH_KEY);
    if (!raw) return DESKTOP_AUX_WIDTH_DEFAULT;
    const n = Number(raw);
    if (!Number.isFinite(n)) return DESKTOP_AUX_WIDTH_DEFAULT;
    return clampDesktopAuxWidth(n);
  } catch {
    return DESKTOP_AUX_WIDTH_DEFAULT;
  }
}

export function writeDesktopAuxWidth(px: number): void {
  try {
    localStorage.setItem(AUX_WIDTH_KEY, String(clampDesktopAuxWidth(px)));
  } catch {
    /* ignore */
  }
}

/** 오늘 타임라인(타임블록) 열이 할 일 영역의 왼쪽인지 오른쪽인지 — 기본 오른쪽 */
export function readDesktopTimelineSide(): DesktopTimelineSide {
  if (typeof window === "undefined") return DESKTOP_TIMELINE_SIDE_DEFAULT;
  try {
    const raw = localStorage.getItem(TIMELINE_SIDE_KEY);
    return raw === "left" ? "left" : DESKTOP_TIMELINE_SIDE_DEFAULT;
  } catch {
    return DESKTOP_TIMELINE_SIDE_DEFAULT;
  }
}

export function writeDesktopTimelineSide(side: DesktopTimelineSide): void {
  try {
    localStorage.setItem(TIMELINE_SIDE_KEY, side);
  } catch {
    /* ignore */
  }
}

/** 보조 패널에서 마지막으로 보던 탭 — 새로고침해도 유지 */
export function readDesktopAuxTab(): DesktopAuxTab {
  if (typeof window === "undefined") return DESKTOP_AUX_TAB_DEFAULT;
  try {
    const raw = localStorage.getItem(AUX_TAB_KEY);
    return raw === "requests" ? "requests" : DESKTOP_AUX_TAB_DEFAULT;
  } catch {
    return DESKTOP_AUX_TAB_DEFAULT;
  }
}

export function writeDesktopAuxTab(tab: DesktopAuxTab): void {
  try {
    localStorage.setItem(AUX_TAB_KEY, tab);
  } catch {
    /* ignore */
  }
}
