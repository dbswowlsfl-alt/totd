import { requireViewer } from "@/lib/api-auth";
import { deleteTask, updateTaskStatus } from "@/lib/day-store";
import type { TaskStatus } from "@/lib/types";

const STATUSES: TaskStatus[] = ["todo", "doing", "done"];

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    id?: string;
    status?: TaskStatus;
    viewDate?: string;
  };
  if (!body.id || !body.status || !STATUSES.includes(body.status)) {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  const log = await updateTaskStatus(
    viewer.sub,
    viewer.stage,
    body.id,
    body.status,
    body.viewDate,
  );
  if (!log) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(log, {
    headers: { "cache-control": "private, no-store" },
  });
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const viewDate = url.searchParams.get("viewDate");
  if (!id) return Response.json({ error: "id_required" }, { status: 400 });

  const log = await deleteTask(viewer.sub, viewer.stage, id, viewDate);
  if (!log) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(log, {
    headers: { "cache-control": "private, no-store" },
  });
}
