import { sql } from "@/lib/db";
import type { SubBuckets } from "@/lib/leave-balance";

export type LeaveSettings = {
  annualBalance: number;
  sub: SubBuckets;
};

type Row = {
  annual_balance: string | number;
  sub_full: string | number;
  sub_half: string | number;
  sub_quarter: string | number;
};

function num(value: string | number | undefined): number {
  if (value === undefined || value === null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export async function getLeaveSettings(
  ownerSub: string,
  stage: string,
): Promise<LeaveSettings> {
  const rows = await sql<Row>(
    `select annual_balance, sub_full, sub_half, sub_quarter
     from leave_settings
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  const row = rows[0];
  return {
    annualBalance: num(row?.annual_balance),
    sub: {
      full: num(row?.sub_full),
      half: num(row?.sub_half),
      quarter: num(row?.sub_quarter),
    },
  };
}

export async function saveLeaveSettings(
  ownerSub: string,
  stage: string,
  settings: LeaveSettings,
): Promise<LeaveSettings> {
  await sql(
    `insert into leave_settings
       (owner_sub, stage, annual_balance, sub_full, sub_half, sub_quarter, updated_at)
     values ($1, $2, $3, $4, $5, $6, now())
     on conflict (owner_sub, stage) do update set
       annual_balance = excluded.annual_balance,
       sub_full = excluded.sub_full,
       sub_half = excluded.sub_half,
       sub_quarter = excluded.sub_quarter,
       updated_at = now()`,
    [
      ownerSub,
      stage,
      settings.annualBalance,
      settings.sub.full,
      settings.sub.half,
      settings.sub.quarter,
    ],
  );
  return settings;
}
