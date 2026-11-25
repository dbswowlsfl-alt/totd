import { requireViewer } from "@/lib/api-auth";
import {
  addTask,
  clockIn,
  clockOut,
  getDayLog,
  resetClock,
  saveLearned,
  setWorkForm,
} from "@/lib/day-store";
import { todayKeyKst } from "@/lib/time";
import type { LeaveSlot, WorkForm } from "@/lib/types";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const day = url.searchParams.get("date") || todayKeyKst();
  const log = await getDayLog(viewer.sub, viewer.stage, day);
  return Response.json(log, {
    headers: { "cache-control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    action?: string;
    date?: string;
    title?: string;
    time?: string;
    learned?: string;
    workForm?: WorkForm;
    leaveSlot?: LeaveSlot | null;
  };
  const day = body.date || todayKeyKst();

  try {
    if (body.action === "set_work_form") {
      if (!body.workForm) {
        return Response.json({ error: "work_form_required" }, { status: 400 });
      }
      const log = await setWorkForm(
        viewer.sub,
        viewer.stage,
        day,
        body.workForm,
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "clock_in") {
      const log = await clockIn(
        viewer.sub,
        viewer.stage,
        day,
        body.workForm,
        body.leaveSlot ?? null,
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "clock_out") {
      const log = await clockOut(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "reset_clock") {
      const log = await resetClock(viewer.sub, viewer.stage, day);
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "add_task") {
      const title = body.title?.trim() ?? "";
      if (!title) {
        return Response.json({ error: "title_required" }, { status: 400 });
      }
      const log = await addTask(
        viewer.sub,
        viewer.stage,
        day,
        title,
        body.time ?? "",
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    if (body.action === "save_learned") {
      const log = await saveLearned(
        viewer.sub,
        viewer.stage,
        day,
        body.learned ?? "",
      );
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    }
    return Response.json({ error: "unknown_action" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return Response.json({ error: message }, { status: 400 });
  }
}
