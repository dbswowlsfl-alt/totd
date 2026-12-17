import { requireViewer } from "@/lib/api-auth";
import {
  listAutoTaskLabelRules,
  replaceAutoTaskLabelRules,
} from "@/lib/auto-task-label-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const rules = await listAutoTaskLabelRules(viewer.sub, viewer.stage);
  return Response.json(
    { rules },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as {
    rules?: { id?: string; taskTitle?: string; labelId?: string | null }[];
  };
  if (!Array.isArray(body.rules)) {
    return Response.json({ error: "rules_required" }, { status: 400 });
  }

  const rules = await replaceAutoTaskLabelRules(
    viewer.sub,
    viewer.stage,
    body.rules.map((r) => ({
      id: r.id,
      taskTitle: r.taskTitle ?? "",
      labelId: r.labelId,
    })),
  );
  return Response.json(
    { rules },
    { headers: { "cache-control": "private, no-store" } },
  );
}