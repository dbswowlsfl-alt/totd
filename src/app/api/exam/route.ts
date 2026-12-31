import { requireViewer } from "@/lib/api-auth";
import {
  deleteExamProgram,
  listExamOccurrences,
  listExamTasksForOccurrence,
  loadExamBundle,
  advanceExamTaskStep,
  logExamTaskStatusChip,
  appendTaskMemoEvent,
  saveExamTaskMemoLatest,
  patchExamTaskStatus,
  saveExamDayChecklist,
  saveExamProgram,
  syncExamOccurrenceTasks,
} from "@/lib/exam-store";
import { normalizeExamDayChecklist } from "@/lib/exam-day-checklist";
import { listExamOccurrencesForPanel } from "@/lib/exam-occurrences";
import { todayKeyKst } from "@/lib/time";
import type { TaskStatus } from "@/lib/types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const programId = url.searchParams.get("programId");
  const occurrence = url.searchParams.get("occurrence");
  const withTasks = url.searchParams.get("tasks") === "1";

  const bundle = await loadExamBundle(viewer.sub, viewer.stage);

  if (withTasks && programId && UUID_RE.test(programId) && occurrence && DATE_RE.test(occurrence)) {
    if (url.searchParams.get("sync") === "1") {
      await syncExamOccurrenceTasks(
        viewer.sub,
        viewer.stage,
        programId,
        occurrence,
      );
    }
    const tasks = await listExamTasksForOccurrence(
      viewer.sub,
      viewer.stage,
      programId,
      occurrence,
    );
    return Response.json(
      { bundle, tasks, occurrence },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const today = todayKeyKst();
  const horizon = `${Number(today.slice(0, 4)) + 2}-${today.slice(5)}`;
  const occurrences = bundle.programs.map((p) => ({
    programId: p.id,
    dates: listExamOccurrencesForPanel(p, today, horizon, 16),
  }));

  return Response.json(
    { bundle, occurrences },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as {
    programId?: string;
    name?: string;
    intervalWeeks?: number;
    anchorDate?: string;
    poolChips?: { A?: string[]; B?: string[] };
    templates?: {
      id?: string;
      title?: string;
      daysBeforeExam?: number | null;
      stepChipIds?: string[];
      labelId?: string | null;
    }[];
  };

  const poolChips = body.poolChips ?? { A: [], B: [] };
  const bundle = await saveExamProgram({
    ownerSub: viewer.sub,
    stage: viewer.stage,
    programId: body.programId,
    name: body.name ?? "",
    intervalWeeks: Number(body.intervalWeeks ?? 2),
    anchorDate: body.anchorDate ?? todayKeyKst(),
    poolChips: {
      A: Array.isArray(poolChips.A) ? poolChips.A.map(String) : [],
      B: Array.isArray(poolChips.B) ? poolChips.B.map(String) : [],
    },
    templates: Array.isArray(body.templates)
      ? body.templates.map((t) => ({
          id: t.id,
          title: t.title ?? "",
          daysBeforeExam: t.daysBeforeExam ?? null,
          stepChipIds: Array.isArray(t.stepChipIds) ? t.stepChipIds : [],
          labelId: t.labelId,
        }))
      : [],
  });

  return Response.json(
    { bundle },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const programId = url.searchParams.get("programId");
  if (!programId || !UUID_RE.test(programId)) {
    return Response.json({ error: "program_id_required" }, { status: 400 });
  }

  await deleteExamProgram(viewer.sub, viewer.stage, programId);
  const bundle = await loadExamBundle(viewer.sub, viewer.stage);
  return Response.json(
    { bundle },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    programId?: string;
    occurrenceDate?: string;
    taskId?: string;
    workflowStageId?: string | null;
    statusChipId?: string;
    status?: TaskStatus;
    memoBody?: string;
    examDayChecklist?: { id?: string; label?: string }[];
  };

  if (body.action === "sync_occurrence") {
    if (
      !body.programId ||
      !UUID_RE.test(body.programId) ||
      !body.occurrenceDate ||
      !DATE_RE.test(body.occurrenceDate)
    ) {
      return Response.json({ error: "invalid_sync" }, { status: 400 });
    }
    await syncExamOccurrenceTasks(
      viewer.sub,
      viewer.stage,
      body.programId,
      body.occurrenceDate,
    );
    const tasks = await listExamTasksForOccurrence(
      viewer.sub,
      viewer.stage,
      body.programId,
      body.occurrenceDate,
    );
    return Response.json(
      { tasks },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (body.action === "append_memo") {
    if (!body.taskId || !UUID_RE.test(body.taskId)) {
      return Response.json({ error: "task_id_required" }, { status: 400 });
    }
    const memoBody = typeof body.memoBody === "string" ? body.memoBody : "";
    await appendTaskMemoEvent(
      viewer.sub,
      viewer.stage,
      body.taskId,
      memoBody,
    );
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (body.action === "save_memo") {
    if (!body.taskId || !UUID_RE.test(body.taskId)) {
      return Response.json({ error: "task_id_required" }, { status: 400 });
    }
    const memoBody = typeof body.memoBody === "string" ? body.memoBody : "";
    await saveExamTaskMemoLatest(
      viewer.sub,
      viewer.stage,
      body.taskId,
      memoBody,
    );
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (body.action === "log_status") {
    if (!body.taskId || !UUID_RE.test(body.taskId)) {
      return Response.json({ error: "task_id_required" }, { status: 400 });
    }
    if (!body.statusChipId || !UUID_RE.test(body.statusChipId)) {
      return Response.json({ error: "chip_id_required" }, { status: 400 });
    }
    await logExamTaskStatusChip(
      viewer.sub,
      viewer.stage,
      body.taskId,
      body.statusChipId,
    );
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (body.action === "advance_step") {
    if (!body.taskId || !UUID_RE.test(body.taskId)) {
      return Response.json({ error: "task_id_required" }, { status: 400 });
    }
    await advanceExamTaskStep(viewer.sub, viewer.stage, body.taskId);
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (body.action === "status") {
    if (!body.taskId || !UUID_RE.test(body.taskId)) {
      return Response.json({ error: "task_id_required" }, { status: 400 });
    }
    if (body.status !== "todo" && body.status !== "doing" && body.status !== "done") {
      return Response.json({ error: "invalid_status" }, { status: 400 });
    }
    await patchExamTaskStatus(
      viewer.sub,
      viewer.stage,
      body.taskId,
      body.status,
    );
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (body.action === "day_checklist") {
    if (!body.programId || !UUID_RE.test(body.programId)) {
      return Response.json({ error: "program_id_required" }, { status: 400 });
    }
    const items = normalizeExamDayChecklist(body.examDayChecklist ?? []);
    const bundle = await saveExamDayChecklist(
      viewer.sub,
      viewer.stage,
      body.programId,
      items,
    );
    return Response.json(
      { bundle },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  return Response.json({ error: "unknown_action" }, { status: 400 });
}