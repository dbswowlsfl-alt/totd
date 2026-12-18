import { requireViewer } from "@/lib/api-auth";
import {
  applyTaskLabelColorTheme,
  deleteTaskLabelColorTheme,
  listTaskLabelColorThemes,
  listTaskLabels,
  replaceTaskLabels,
  saveTaskLabelColorTheme,
} from "@/lib/task-label-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const [labels, themes] = await Promise.all([
    listTaskLabels(viewer.sub, viewer.stage),
    listTaskLabelColorThemes(viewer.sub, viewer.stage),
  ]);
  return Response.json(
    { labels, themes },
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
  const themes = await listTaskLabelColorThemes(viewer.sub, viewer.stage);
  return Response.json(
    { labels, themes },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    themeName?: string;
    themeId?: string;
    colors?: { name: string; color: string }[];
  };

  try {
    if (body.action === "save_theme") {
      const colors =
        body.colors ??
        (await listTaskLabels(viewer.sub, viewer.stage)).map((l) => ({
          name: l.name,
          color: l.color,
        }));
      const themes = await saveTaskLabelColorTheme(
        viewer.sub,
        viewer.stage,
        body.themeName ?? "",
        colors,
      );
      return Response.json({ themes });
    }

    if (body.action === "apply_theme" && body.themeId) {
      const labels = await applyTaskLabelColorTheme(
        viewer.sub,
        viewer.stage,
        body.themeId,
      );
      const themes = await listTaskLabelColorThemes(viewer.sub, viewer.stage);
      return Response.json({ labels, themes });
    }

    if (body.action === "delete_theme" && body.themeId) {
      const themes = await deleteTaskLabelColorTheme(
        viewer.sub,
        viewer.stage,
        body.themeId,
      );
      return Response.json({ themes });
    }

    return Response.json({ error: "invalid_action" }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "theme_failed";
    return Response.json({ error: msg }, { status: 400 });
  }
}