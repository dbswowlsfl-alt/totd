import { requireViewer } from "@/lib/api-auth";
import { getStickyNote, saveStickyNote } from "@/lib/day-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const content = await getStickyNote(viewer.sub, viewer.stage);
  return Response.json(
    { content },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => null)) as {
    content?: unknown;
  } | null;
  if (!body || typeof body.content !== "string") {
    return Response.json({ error: "content_required" }, { status: 400 });
  }
  if (body.content.length > 5000) {
    return Response.json(
      { error: "메모는 5000자 이하로 적어 주세요." },
      { status: 400 },
    );
  }
  const saved = await saveStickyNote(viewer.sub, viewer.stage, body.content);
  return Response.json(
    { content: saved },
    { headers: { "cache-control": "private, no-store" } },
  );
}
