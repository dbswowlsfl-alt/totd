import type { SalarySettings } from "@/lib/types";

export function monthlyGross(annualSalary: number): number {
  return annualSalary / 12;
}

export function monthlyNet(annualSalary: number, taxRatePercent: number): number {
  const rate = Math.min(100, Math.max(0, taxRatePercent)) / 100;
  return monthlyGross(annualSalary) * (1 - rate);
}

export function hourlyNet(settings: SalarySettings): number {
  const hours = settings.workHoursPerDay * settings.workDaysPerMonth;
  if (hours <= 0) return 0;
  return monthlyNet(settings.annualSalary, settings.taxRate) / hours;
}

export function dailyNetTarget(settings: SalarySettings): number {
  return hourlyNet(settings) * settings.workHoursPerDay;
}

export function formatKrw(amount: number): string {
  const rounded = Math.max(0, Math.floor(amount));
  return new Intl.NumberFormat("ko-KR").format(rounded) + "원";
}

export function nextPaydayLabel(
  payday: number,
  now = new Date(),
  timeZone = "Asia/Seoul",
): { label: string; dateKey: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === "year")?.value);
  const m = Number(parts.find((p) => p.type === "month")?.value);
  const d = Number(parts.find((p) => p.type === "day")?.value);
  const day = Math.min(Math.max(1, payday), 28);

  let year = y;
  let month = m;
  if (d > day) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  const dateKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const label = `${year}년 ${month}월 ${day}일`;
  return { label, dateKey };
}

/** Elapsed work ms between clock-in and clock-out (or now). Caps at workHoursPerDay. */
export function earnedForShift(
  settings: SalarySettings,
  clockInAt: string | null,
  clockOutAt: string | null,
  nowMs = Date.now(),
): number {
  if (!clockInAt) return 0;
  const start = new Date(clockInAt).getTime();
  const end = clockOutAt ? new Date(clockOutAt).getTime() : nowMs;
  const elapsedMs = Math.max(0, end - start);
  const cappedMs = Math.min(
    elapsedMs,
    settings.workHoursPerDay * 60 * 60 * 1000,
  );
  return hourlyNet(settings) * (cappedMs / (60 * 60 * 1000));
}
