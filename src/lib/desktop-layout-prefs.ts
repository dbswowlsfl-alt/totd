const AUX_WIDTH_KEY = "totd-desktop-aux-width";

export const DESKTOP_AUX_WIDTH_DEFAULT = 400;
export const DESKTOP_AUX_WIDTH_MIN = 300;
export const DESKTOP_AUX_WIDTH_MAX = 560;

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