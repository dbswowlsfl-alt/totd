import { requireViewer } from "@/lib/api-auth";
import {
  listTaskLabels,
  replaceTaskLabels,
} from "@/lib/task-label-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const labels = await listTaskLabels(viewer.sub, viewer.stage);
  return Response.json(
    { labels },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as {
    labels?: { id?: string; name?: string; color?: string }[];
  };
  if (!Array.isArray(body.labels)) {
    return Response.json({ error: "labels_required" }, { status: 400 });
  }

  const labels = await replaceTaskLabels(
    viewer.sub,
    viewer.stage,
    body.labels.map((l) => ({
      id: l.id,
      name: l.name ?? "",
      color: l.color ?? "#3182F6",
    })),
  );
  return Response.json(
    { labels },
    { headers: { "cache-control": "private, no-store" } },
  );
}
