import { requireViewer } from "@/lib/api-auth";
import {
  deleteTask,
  listOpenDueTasks,
  listTasksInRange,
  moveTaskDate,
  reorderTasks,
  updateTask,
  updateTaskStatus,
} from "@/lib/day-store";
import { todayKeyKst } from "@/lib/time";
import type { TaskPriority, TaskStatus } from "@/lib/types";

const STATUSES: TaskStatus[] = ["todo", "doing", "done"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const upcoming = url.searchParams.get("upcoming");
  if (upcoming === "1" || upcoming === "true") {
    const tasks = await listOpenDueTasks(viewer.sub, viewer.stage, 40);
    return Response.json(
      { tasks },
      { headers: { "cache-control": "private, no-store" } },
    );
  }
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from && to && DATE_RE.test(from) && DATE_RE.test(to)) {
    const tasks = await listTasksInRange(viewer.sub, viewer.stage, from, to);
    return Response.json(
      { tasks },
      { headers: { "cache-control": "private, no-store" } },
    );
  }
  return Response.json({ error: "unknown_query" }, { status: 400 });
}

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    action?: string;
    id?: string;
    status?: TaskStatus;
    viewDate?: string;
    orderedIds?: string[];
    date?: string;
    targetDate?: string;
    fromDate?: string | null;
    title?: string;
    dueDate?: string | null;
    time?: string;
    scheduledDate?: string | null;
    scheduledTime?: string;
    scheduledEndTime?: string;
    pinned?: boolean;
    priority?: TaskPriority;
    linkMemo?: string;
    labelId?: string | null;
    listRank?: number | null;
    planBlocks?: number | null;
    planStartTime?: string | null;
    planLaneIndex?: number | null;
  };

  if (body.action === "reorder") {
    const day = body.date || todayKeyKst();
    const ids = Array.isArray(body.orderedIds)
      ? body.orderedIds.filter((id): id is string => typeof id === "string")
      : [];
    if (ids.length === 0) {
      return Response.json({ error: "ordered_ids_required" }, { status: 400 });
    }
    const log = await reorderTasks(viewer.sub, viewer.stage, day, ids);
    return Response.json(log, {
      headers: { "cache-control": "private, no-store" },
    });
  }

  if (body.action === "move_date") {
    if (!body.id || !body.targetDate || !DATE_RE.test(body.targetDate)) {
      return Response.json({ error: "invalid_move_date" }, { status: 400 });
    }
    const log = await moveTaskDate(
      viewer.sub,
      viewer.stage,
      body.id,
      body.targetDate,
      { fromDate: body.fromDate ?? null, viewDate: body.viewDate ?? null },
    );
    if (!log) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json(log, {
      headers: { "cache-control": "private, no-store" },
    });
  }

  if (body.action === "update") {
    if (!body.id) {
      return Response.json({ error: "id_required" }, { status: 400 });
    }
    try {
      const log = await updateTask(
        viewer.sub,
        viewer.stage,
        body.id,
        {
          title: body.title,
          dueDate: body.dueDate,
          time: body.time,
          scheduledDate: body.scheduledDate,
          scheduledTime: body.scheduledTime,
          scheduledEndTime: body.scheduledEndTime,
          pinned: body.pinned,
          priority: body.priority,
          linkMemo: body.linkMemo,
          labelId: body.labelId,
          listRank: body.listRank,
          planBlocks: body.planBlocks,
          planStartTime: body.planStartTime,
          planLaneIndex: body.planLaneIndex,
        },
        body.viewDate,
      );
      if (!log) return Response.json({ error: "not_found" }, { status: 404 });
      return Response.json(log, {
        headers: { "cache-control": "private, no-store" },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "update_failed";
      return Response.json({ error: message }, { status: 400 });
    }
  }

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
