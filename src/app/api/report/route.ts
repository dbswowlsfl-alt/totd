import { requireViewer } from "@/lib/api-auth";
import { getWeeklyReport } from "@/lib/day-store";
import { todayKeyKst } from "@/lib/time";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const today = todayKeyKst();
  const from = url.searchParams.get("from") || today;
  const to = url.searchParams.get("to") || today;
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    return Response.json({ error: "invalid_range" }, { status: 400 });
  }
  const report = await getWeeklyReport(viewer.sub, viewer.stage, from, to);
  return Response.json(report, {
    headers: { "cache-control": "private, no-store" },
  });
}
