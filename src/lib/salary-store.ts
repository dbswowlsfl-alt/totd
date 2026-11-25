import { sql } from "@/lib/db";
import type { SalarySettings } from "@/lib/types";

type Row = {
  annual_salary: number | string;
  work_hours_per_day: number | string;
  work_days_per_month: number | string;
  tax_rate: number | string;
  payday: number | string;
};

const DEFAULTS: SalarySettings = {
  annualSalary: 0,
  workHoursPerDay: 8,
  workDaysPerMonth: 20,
  taxRate: 10,
  payday: 25,
};

function mapRow(row: Row | undefined): SalarySettings {
  if (!row) return { ...DEFAULTS };
  return {
    annualSalary: Number(row.annual_salary) || 0,
    workHoursPerDay: Number(row.work_hours_per_day) || 8,
    workDaysPerMonth: Number(row.work_days_per_month) || 20,
    taxRate: Number(row.tax_rate) || 0,
    payday: Number(row.payday) || 25,
  };
}

export async function getSalarySettings(
  ownerSub: string,
  stage: string,
): Promise<SalarySettings> {
  const rows = await sql<Row>(
    `select annual_salary, work_hours_per_day, work_days_per_month, tax_rate, payday
     from salary_settings
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  return mapRow(rows[0]);
}

export async function saveSalarySettings(
  ownerSub: string,
  stage: string,
  settings: SalarySettings,
): Promise<SalarySettings> {
  await sql(
    `insert into salary_settings (
       owner_sub, stage, annual_salary, work_hours_per_day,
       work_days_per_month, tax_rate, payday, updated_at
     ) values ($1, $2, $3, $4, $5, $6, $7, now())
     on conflict (owner_sub, stage) do update set
       annual_salary = excluded.annual_salary,
       work_hours_per_day = excluded.work_hours_per_day,
       work_days_per_month = excluded.work_days_per_month,
       tax_rate = excluded.tax_rate,
       payday = excluded.payday,
       updated_at = now()`,
    [
      ownerSub,
      stage,
      settings.annualSalary,
      settings.workHoursPerDay,
      settings.workDaysPerMonth,
      settings.taxRate,
      settings.payday,
    ],
  );
  return getSalarySettings(ownerSub, stage);
}

export async function sumMonthWorkedMs(
  ownerSub: string,
  stage: string,
  monthPrefix: string,
  nowIso: string,
): Promise<number> {
  const rows = await sql<{
    clock_in_at: string | Date | null;
    clock_out_at: string | Date | null;
  }>(
    `select clock_in_at, clock_out_at
     from day_logs
     where owner_sub = $1
       and stage = $2
       and day >= $3::date
       and day < ($3::date + interval '1 month')
       and clock_in_at is not null`,
    [ownerSub, stage, `${monthPrefix}-01`],
  );

  const now = new Date(nowIso).getTime();
  let total = 0;
  for (const row of rows) {
    if (!row.clock_in_at) continue;
    const start = new Date(row.clock_in_at).getTime();
    const end = row.clock_out_at ? new Date(row.clock_out_at).getTime() : now;
    total += Math.max(0, end - start);
  }
  return total;
}
