import { requireViewer } from "@/lib/api-auth";
import {
  getSalarySettings,
  saveSalarySettings,
  sumMonthWorkedMs,
} from "@/lib/salary-store";
import { hourlyNet, monthlyNet } from "@/lib/salary";
import { todayKeyKst } from "@/lib/time";
import type { SalarySettings } from "@/lib/types";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const settings = await getSalarySettings(viewer.sub, viewer.stage);
  const today = todayKeyKst();
  const monthPrefix = today.slice(0, 7);
  const workedMs = await sumMonthWorkedMs(
    viewer.sub,
    viewer.stage,
    monthPrefix,
    new Date().toISOString(),
  );
  const monthEarned = hourlyNet(settings) * (workedMs / (60 * 60 * 1000));

  return Response.json(
    {
      settings,
      monthEarned,
      monthlyNet: monthlyNet(settings.annualSalary, settings.taxRate),
      hourlyNet: hourlyNet(settings),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as Partial<SalarySettings>;
  const current = await getSalarySettings(viewer.sub, viewer.stage);
  const next: SalarySettings = {
    annualSalary: Number(body.annualSalary ?? current.annualSalary) || 0,
    workHoursPerDay:
      Number(body.workHoursPerDay ?? current.workHoursPerDay) || 8,
    workDaysPerMonth:
      Number(body.workDaysPerMonth ?? current.workDaysPerMonth) || 20,
    taxRate: Number(body.taxRate ?? current.taxRate) || 0,
    payday: Math.min(
      28,
      Math.max(1, Number(body.payday ?? current.payday) || 25),
    ),
  };
  const settings = await saveSalarySettings(viewer.sub, viewer.stage, next);
  return Response.json(
    { settings },
    { headers: { "cache-control": "private, no-store" } },
  );
}
