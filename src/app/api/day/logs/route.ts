import { requireViewer } from "@/lib/api-auth";
import { listDayClockLogs } from "@/lib/day-store";
import { todayKeyKst } from "@/lib/time";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** GET /api/day/logs?month=YYYY-MM — 월별 실제 출퇴근 기록 (읽기 전용) */
export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const requested = url.searchParams.get("month")?.trim() ?? "";
  const month = MONTH_RE.test(requested)
    ? requested
    : todayKeyKst().slice(0, 7);
  const [year, mon] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year!, mon!, 0)).getUTCDate();
  const from = `${month}-01`;
  const to = `${month}-${String(lastDay).padStart(2, "0")}`;

  const logs = await listDayClockLogs(viewer.sub, viewer.stage, from, to);
  return Response.json(
    { month, logs },
    { headers: { "cache-control": "private, no-store" } },
  );
}
