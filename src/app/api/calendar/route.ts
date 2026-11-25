import { requireViewer } from "@/lib/api-auth";
import { listCalendar } from "@/lib/day-store";
import { todayKeyKst } from "@/lib/time";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const today = todayKeyKst();
  const from = url.searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
  const to = url.searchParams.get("to") ?? today;
  const days = await listCalendar(viewer.sub, viewer.stage, from, to);
  return Response.json(
    { days },
    { headers: { "cache-control": "private, no-store" } },
  );
}
