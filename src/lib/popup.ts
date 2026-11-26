/** 크롬 탭이 아닌, 커서처럼 따로 뜨는 작은 팝업 창 */
export function openTotdPopup(): Window | null {
  if (typeof window === "undefined") return null;

  const width = 400;
  const height = 760;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const url = new URL("/", window.location.origin);
  url.searchParams.set("popup", "1");

  const features = [
    "popup=yes",
    `width=${width}`,
    `height=${height}`,
    `left=${left}`,
    `top=${top}`,
  ].join(",");

  return window.open(url.toString(), "totd-popup", features);
}

export function isTotdPopupMode(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("popup") === "1";
}

type TotdDesktopBridge = {
  isDesktop?: boolean;
  setCollapsed?: (collapsed: boolean) => void;
  setAlwaysOnTop?: (on: boolean) => void;
  setMinimizeToTray?: (on: boolean) => void;
  getAutoLaunch?: () => Promise<boolean>;
  setAutoLaunch?: (on: boolean) => Promise<boolean>;
};

function getDesktopBridge(): TotdDesktopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { totdDesktop?: TotdDesktopBridge }).totdDesktop;
}

/** Electron 데스크톱 셸 (?desktop=1 또는 preload 플래그) */
export function isTotdDesktop(): boolean {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).get("desktop") === "1") {
    return true;
  }
  return Boolean(getDesktopBridge()?.isDesktop);
}

/** Electron 셸이 지원하면 창 높이를 접힘/펼침에 맞춰 조절 */
export function notifyDesktopCollapsed(collapsed: boolean): void {
  getDesktopBridge()?.setCollapsed?.(collapsed);
}

export function notifyDesktopAlwaysOnTop(on: boolean): void {
  getDesktopBridge()?.setAlwaysOnTop?.(on);
}

export function notifyDesktopMinimizeToTray(on: boolean): void {
  getDesktopBridge()?.setMinimizeToTray?.(on);
}

export async function getDesktopAutoLaunch(): Promise<boolean | null> {
  const fn = getDesktopBridge()?.getAutoLaunch;
  if (!fn) return null;
  try {
    return await fn();
  } catch {
    return null;
  }
}

export async function setDesktopAutoLaunch(on: boolean): Promise<boolean | null> {
  const fn = getDesktopBridge()?.setAutoLaunch;
  if (!fn) return null;
  try {
    return await fn(on);
  } catch {
    return null;
  }
}

export function hasDesktopNativeControls(): boolean {
  const bridge = getDesktopBridge();
  return Boolean(bridge?.setAlwaysOnTop || bridge?.setAutoLaunch);
}
