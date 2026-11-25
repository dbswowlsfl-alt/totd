import { requireViewer } from "@/lib/api-auth";
import { addEvent, deleteEvent, listEvents } from "@/lib/event-store";
import { todayKeyKst } from "@/lib/time";
import type { CalendarEventKind } from "@/lib/types";

const KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_night_out",
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "half_day",
  "quarter_day",
  "other",
  "personal",
];

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const today = todayKeyKst();
  const from = url.searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
  const to = url.searchParams.get("to") ?? today;
  const events = await listEvents(viewer.sub, viewer.stage, from, to);
  return Response.json(
    { events },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    date?: string;
    kind?: CalendarEventKind;
    title?: string;
    sourceDay?: string | null;
    startTime?: string;
  };
  if (!body.date || !body.kind || !KINDS.includes(body.kind)) {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }
  if (body.kind === "personal" && !(body.title ?? "").trim()) {
    return Response.json({ error: "title_required" }, { status: 400 });
  }
  const event = await addEvent(
    viewer.sub,
    viewer.stage,
    body.date,
    body.kind,
    body.title ?? "",
    body.sourceDay ?? null,
    body.startTime ?? "",
  );
  return Response.json(
    { event },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "id_required" }, { status: 400 });
  const ok = await deleteEvent(viewer.sub, viewer.stage, id);
  if (!ok) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(
    { ok: true },
    { headers: { "cache-control": "private, no-store" } },
  );
}
