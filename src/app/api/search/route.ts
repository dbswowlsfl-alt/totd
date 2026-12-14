import { requireViewer } from "@/lib/api-auth";
import { searchWorkspace } from "@/lib/day-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (!q) {
    return Response.json(
      { tasks: [], tips: [] },
      { headers: { "cache-control": "private, no-store" } },
    );
  }
  const result = await searchWorkspace(viewer.sub, viewer.stage, q);
  return Response.json(result, {
    headers: { "cache-control": "private, no-store" },
  });
}
