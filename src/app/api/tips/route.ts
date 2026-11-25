import { requireViewer } from "@/lib/api-auth";
import { listTips } from "@/lib/day-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const tips = await listTips(viewer.sub, viewer.stage);
  return Response.json(
    { tips },
    { headers: { "cache-control": "private, no-store" } },
  );
}
