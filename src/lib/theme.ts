/**
 * Totd 테마 도우미 — 라이트/다크 모드 × 5색 팔레트(기본·핑크·주황·연한 말차라떼·종이노트)
 *
 * - `totd-theme`  : "light" | "dark"  (기존 키 그대로 유지)
 * - `totd-palette`: "default" | "pink" | "orange" | "matcha" | "paper"
 *
 * html 요소에 `.dark` 클래스와 `data-palette` 속성을 붙이고, 실제 색 값은
 * `src/app/globals.css`의 CSS 커스텀 프로퍼티가 담당한다.
 */

export type ThemeMode = "light" | "dark";
export type ThemePalette = "default" | "pink" | "orange" | "matcha" | "paper";

export const THEME_KEY = "totd-theme";
export const PALETTE_KEY = "totd-palette";
export const DEFAULT_PALETTE: ThemePalette = "default";
export const THEME_CHANGE_EVENT = "totd-theme-change";

export type ThemePaletteMeta = {
  id: ThemePalette;
  /** 화면에 보여 주는 이름 (aria-label/title) */
  label: string;
  /** 팔레트 점 색 — 밝은/어두운 화면 모두에서 구분되도록 고른 대표색 */
  swatch: string;
};

export const THEME_PALETTES: readonly ThemePaletteMeta[] = [
  { id: "default", label: "기본", swatch: "#3182F6" },
  { id: "pink", label: "핑크", swatch: "#E85D90" },
  { id: "orange", label: "주황", swatch: "#EA7A2E" },
  { id: "matcha", label: "연한 말차라떼", swatch: "#7FA886" },
  { id: "paper", label: "종이노트", swatch: "#C9B99B" },
] as const;

const PALETTE_IDS: readonly ThemePalette[] = THEME_PALETTES.map((p) => p.id);

export function isThemePalette(value: unknown): value is ThemePalette {
  return typeof value === "string" && (PALETTE_IDS as readonly string[]).includes(value);
}

export function getTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function getPalette(): ThemePalette {
  if (typeof window === "undefined") return DEFAULT_PALETTE;
  try {
    const saved = localStorage.getItem(PALETTE_KEY);
    return isThemePalette(saved) ? saved : DEFAULT_PALETTE;
  } catch {
    return DEFAULT_PALETTE;
  }
}

export function applyTheme(
  mode: ThemeMode = getTheme(),
  palette: ThemePalette = getPalette(),
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.dataset.palette = palette;
}

function emitThemeChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/** 모드 저장 + 즉시 적용 + 구독자 알림 */
export function setThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    /* 저장소를 못 쓰는 환경에서도 화면에는 적용 */
  }
  applyTheme(mode, getPalette());
  emitThemeChange();
}

/** 팔레트 저장 + 즉시 적용 + 구독자 알림 */
export function setThemePalette(palette: ThemePalette): void {
  try {
    localStorage.setItem(PALETTE_KEY, palette);
  } catch {
    /* 저장소를 못 쓰는 환경에서도 화면에는 적용 */
  }
  applyTheme(getTheme(), palette);
  emitThemeChange();
}
