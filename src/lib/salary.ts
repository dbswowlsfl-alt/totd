import { isLeaveForm, leavePayFraction } from "@/lib/schedule";
import type { DayLog, SalarySettings, WorkForm } from "@/lib/types";

export function monthlyGross(annualSalary: number): number {
  return annualSalary / 12;
}

export function monthlyNet(annualSalary: number, taxRatePercent: number): number {
  const rate = Math.min(100, Math.max(0, taxRatePercent)) / 100;
  return monthlyGross(annualSalary) * (1 - rate);
}

/** 세후 월급 ÷ 월 근무일수 */
export function dailyNet(settings: SalarySettings): number {
  const days = Math.max(1, settings.workDaysPerMonth);
  return monthlyNet(settings.annualSalary, settings.taxRate) / days;
}

/** 하루치 ÷ 하루 근무시간 */
export function hourlyNet(settings: SalarySettings): number {
  const hours = Math.max(0.5, settings.workHoursPerDay);
  return dailyNet(settings) / hours;
}

export function dailyNetTarget(
  settings: SalarySettings,
  form: WorkForm = "day_office",
): number {
  if (isLeaveForm(form)) {
    return dailyNet(settings) * leavePayFraction(form);
  }
  return dailyNet(settings);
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

/**
 * 동기부여용 대략 계산 (포괄·주5일 가정)
 * - 휴무/연차: 하루치 × 비율 (유급)
 * - 근무: 시급 × 출근 후 경과시간 (하루치 상한)
 */
export function earnedForDay(
  settings: SalarySettings,
  day: Pick<DayLog, "workForm" | "clockInAt" | "clockOutAt">,
  nowMs = Date.now(),
): number {
  const form = day.workForm || "day_office";
  const dayPay = dailyNet(settings);

  if (isLeaveForm(form)) {
    // 기록만 있으면 유급 분량 적립 (출근 시각 없어도 OK)
    if (!day.clockInAt) return 0;
    return dayPay * leavePayFraction(form);
  }

  if (!day.clockInAt) return 0;
  const start = new Date(day.clockInAt).getTime();
  const end = day.clockOutAt ? new Date(day.clockOutAt).getTime() : nowMs;
  const hours = Math.max(0, end - start) / (60 * 60 * 1000);
  const capped = Math.min(settings.workHoursPerDay, hours);
  return Math.min(dayPay, hourlyNet(settings) * capped);
}
