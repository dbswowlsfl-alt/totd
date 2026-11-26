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
};

/** Electron 데스크톱 셸 (?desktop=1 또는 preload 플래그) */
export function isTotdDesktop(): boolean {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).get("desktop") === "1") {
    return true;
  }
  return Boolean(
    (window as Window & { totdDesktop?: TotdDesktopBridge }).totdDesktop
      ?.isDesktop,
  );
}

/** Electron 셸이 지원하면 창 높이를 접힘/펼침에 맞춰 조절 */
export function notifyDesktopCollapsed(collapsed: boolean): void {
  if (typeof window === "undefined") return;
  const bridge = (window as Window & { totdDesktop?: TotdDesktopBridge })
    .totdDesktop;
  bridge?.setCollapsed?.(collapsed);
}
