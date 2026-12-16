import { requireViewer } from "@/lib/api-auth";
import {
  getAutoTaskLabelPrefs,
  normalizeAutoTaskLabelPrefs,
  saveAutoTaskLabelPrefs,
} from "@/lib/auto-task-label-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const prefs = await getAutoTaskLabelPrefs(viewer.sub, viewer.stage);
  return Response.json(
    { prefs },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as { prefs?: unknown };
  const patch = normalizeAutoTaskLabelPrefs(body.prefs);
  const prefs = await saveAutoTaskLabelPrefs(
    viewer.sub,
    viewer.stage,
    patch,
  );
  return Response.json(
    { prefs },
    { headers: { "cache-control": "private, no-store" } },
  );
}