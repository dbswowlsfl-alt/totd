export type ThemeMode = "light" | "dark";

const THEME_KEY = "totd-theme";
const WORK_REMINDERS_KEY = "totd-work-reminders";
export const SETTINGS_EVENT = "totd-settings";

export function emitSettingsChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}

export function getTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
}

export function setTheme(mode: ThemeMode): void {
  localStorage.setItem(THEME_KEY, mode);
  applyTheme(mode);
  emitSettingsChange();
}

export function applyTheme(mode: ThemeMode = getTheme()): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", mode === "dark");
}

export function isWorkRemindersEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const raw = localStorage.getItem(WORK_REMINDERS_KEY);
  if (raw === null) return true;
  return raw === "1";
}

export function setWorkRemindersEnabled(on: boolean): void {
  localStorage.setItem(WORK_REMINDERS_KEY, on ? "1" : "0");
  emitSettingsChange();
}
