import { setThemeMode, type ThemeMode } from "@/lib/theme";

export type { ThemeMode } from "@/lib/theme";
export { applyTheme, getTheme } from "@/lib/theme";

const WORK_REMINDERS_KEY = "totd-work-reminders";
const ALWAYS_ON_TOP_KEY = "totd-always-on-top";
const MINIMIZE_TO_TRAY_KEY = "totd-minimize-to-tray";
export const SETTINGS_EVENT = "totd-settings";

export function emitSettingsChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}

export function setTheme(mode: ThemeMode): void {
  setThemeMode(mode);
  emitSettingsChange();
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

export function isAlwaysOnTopEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(ALWAYS_ON_TOP_KEY) === "1";
}

export function setAlwaysOnTopEnabled(on: boolean): void {
  localStorage.setItem(ALWAYS_ON_TOP_KEY, on ? "1" : "0");
  emitSettingsChange();
}

export function isMinimizeToTrayEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const raw = localStorage.getItem(MINIMIZE_TO_TRAY_KEY);
  return raw === null ? true : raw === "1";
}

export function setMinimizeToTrayEnabled(on: boolean): void {
  localStorage.setItem(MINIMIZE_TO_TRAY_KEY, on ? "1" : "0");
  emitSettingsChange();
}
