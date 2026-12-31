import { requireViewer } from "@/lib/api-auth";
import { collectPublicHolidayDates } from "@/lib/korean-holidays";
import { computeLeaveBalance } from "@/lib/leave-balance";
import { getLeaveSettings, saveLeaveSettings } from "@/lib/leave-store";
import { listEnrichedCalendarEvents } from "@/lib/calendar-events-enrich";
import { sql } from "@/lib/db";
import type { WorkForm } from "@/lib/types";

async function listWorkLogs(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
) {
  // work_form 기본값이 day_office라서, 날짜만 열어본 날(ensureDay)까지
  // 주말 일근으로 잡혀 대체휴무가 잘못 발생하지 않게 — 실제 출근 기록만 사용
  const rows = await sql<{ day: string; work_form: string | null }>(
    `select day::text, work_form
     from day_logs
     where owner_sub = $1
       and stage = $2
       and day >= $3::date
       and day <= $4::date
       and clock_in_at is not null
       and work_form is not null`,
    [ownerSub, stage, from, to],
  );
  return rows.map((row) => ({
    date: String(row.day).slice(0, 10),
    workForm: (row.work_form as WorkForm) || null,
  }));
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!from || !to) {
    return Response.json({ error: "range_required" }, { status: 400 });
  }

  const [settings, events, dayLogs] = await Promise.all([
    getLeaveSettings(viewer.sub, viewer.stage),
    listEnrichedCalendarEvents(viewer.sub, viewer.stage, from, to),
    listWorkLogs(viewer.sub, viewer.stage, from, to),
  ]);

  const holidays = collectPublicHolidayDates(events);

  const report = computeLeaveBalance({
    events,
    dayLogs,
    annualStart: settings.annualBalance,
    subStart: settings.sub,
    publicHolidays: holidays,
  });

  return Response.json(
    { settings, report },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    annualBalance?: number;
    sub?: { full?: number; half?: number; quarter?: number };
  };

  const settings = await saveLeaveSettings(viewer.sub, viewer.stage, {
    annualBalance: Number(body.annualBalance) || 0,
    sub: {
      full: Number(body.sub?.full) || 0,
      half: Number(body.sub?.half) || 0,
      quarter: Number(body.sub?.quarter) || 0,
    },
  });

  return Response.json(
    { settings },
    { headers: { "cache-control": "private, no-store" } },
  );
}
