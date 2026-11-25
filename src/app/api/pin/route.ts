import { requireViewer } from "@/lib/api-auth";
import {
  changePin,
  pinConfigured,
  setupPin,
  verifyPin,
} from "@/lib/pin-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const configured = await pinConfigured(viewer.sub, viewer.stage);
  return Response.json(
    { configured },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    action?: string;
    pin?: string;
    confirm?: string;
    current?: string;
    next?: string;
  };

  try {
    if (body.action === "setup") {
      const pin = body.pin ?? "";
      const confirm = body.confirm ?? "";
      if (pin !== confirm) {
        return Response.json(
          { error: "PIN이 서로 달라요." },
          { status: 400 },
        );
      }
      await setupPin(viewer.sub, viewer.stage, pin);
      return Response.json(
        { ok: true },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    if (body.action === "verify") {
      const ok = await verifyPin(viewer.sub, viewer.stage, body.pin ?? "");
      if (!ok) {
        return Response.json(
          { error: "PIN이 틀려요.", ok: false },
          { status: 401 },
        );
      }
      return Response.json(
        { ok: true },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    if (body.action === "change") {
      await changePin(
        viewer.sub,
        viewer.stage,
        body.current ?? "",
        body.next ?? "",
      );
      return Response.json(
        { ok: true },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    return Response.json({ error: "unknown_action" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return Response.json({ error: message }, { status: 400 });
  }
}
