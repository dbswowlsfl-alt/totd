const AUX_WIDTH_KEY = "totd-desktop-aux-width";
const TIMELINE_SIDE_KEY = "totd-desktop-timeline-side";
const REQUESTS_COLLAPSED_KEY = "totd-desktop-requests-collapsed";
const REQUESTS_POSITION_KEY = "totd-desktop-requests-position";

export const DESKTOP_AUX_WIDTH_DEFAULT = 400;
export const DESKTOP_AUX_WIDTH_MIN = 300;
export const DESKTOP_AUX_WIDTH_MAX = 560;

export type DesktopTimelineSide = "left" | "right";
export const DESKTOP_TIMELINE_SIDE_DEFAULT: DesktopTimelineSide = "right";

/** 오늘 보조 패널 '요청' 섹션 위치 — 위(top) / 아래(bottom). 기본은 아래(타임블록이 먼저) */
export type DesktopRequestsPosition = "top" | "bottom";
export const DESKTOP_REQUESTS_POSITION_DEFAULT: DesktopRequestsPosition = "bottom";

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

/** '요청' 섹션이 접혀 있는지 — 기본은 펼침 */
export function readDesktopRequestsCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(REQUESTS_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeDesktopRequestsCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(REQUESTS_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/** '요청' 섹션이 타임블록 위(top)인지 아래(bottom)인지 — 기본 아래 */
export function readDesktopRequestsPosition(): DesktopRequestsPosition {
  if (typeof window === "undefined") return DESKTOP_REQUESTS_POSITION_DEFAULT;
  try {
    const raw = localStorage.getItem(REQUESTS_POSITION_KEY);
    return raw === "top" ? "top" : DESKTOP_REQUESTS_POSITION_DEFAULT;
  } catch {
    return DESKTOP_REQUESTS_POSITION_DEFAULT;
  }
}

export function writeDesktopRequestsPosition(
  position: DesktopRequestsPosition,
): void {
  try {
    localStorage.setItem(REQUESTS_POSITION_KEY, position);
  } catch {
    /* ignore */
  }
}
