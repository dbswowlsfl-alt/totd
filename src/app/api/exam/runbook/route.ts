import { requireViewer } from "@/lib/api-auth";
import {
  isExamRunbookPhase,
  normalizeExamRunbookPhase,
  parseRunbookTsv,
  RunbookInputError,
  type ExamRunbookPhase,
} from "@/lib/exam-runbook";
import {
  createExamRunbookItem,
  deleteExamRunbookItem,
  importExamRunbookRows,
  listExamRunbook,
  reorderExamRunbookItems,
  setExamRunbookCheck,
  setExamRunbookCheckMemo,
  updateExamRunbookItem,
} from "@/lib/exam-runbook-store";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { headers: { "cache-control": "private, no-store" } };
const MAX_TSV_CHARS = 200_000;

type FieldsBody = {
  phase?: unknown;
  area?: unknown;
  timeLabel?: unknown;
  title?: unknown;
  linksText?: unknown;
  templateCopyText?: unknown;
  note?: unknown;
};

function pickFields(body: FieldsBody) {
  return {
    phase: body.phase,
    area: body.area,
    timeLabel: body.timeLabel,
    title: body.title,
    linksText: body.linksText,
    templateCopyText: body.templateCopyText,
    note: body.note,
  };
}

function errorResponse(error: unknown): Response {
  if (error instanceof RunbookInputError) {
    return Response.json({ error: error.code }, { status: 400, ...NO_STORE });
  }
  throw error;
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const programId = url.searchParams.get("programId");
  const occurrenceDate = url.searchParams.get("occurrenceDate");
  if (!programId || !UUID_RE.test(programId)) {
    return Response.json(
      { error: "program_id_required" },
      { status: 400, ...NO_STORE },
    );
  }
  if (occurrenceDate && !DATE_RE.test(occurrenceDate)) {
    return Response.json(
      { error: "invalid_occurrence_date" },
      { status: 400, ...NO_STORE },
    );
  }

  const data = await listExamRunbook(
    viewer.sub,
    viewer.stage,
    programId,
    occurrenceDate,
  );
  return Response.json(data, NO_STORE);
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as FieldsBody & {
    programId?: string;
  };
  if (!body.programId || !UUID_RE.test(body.programId)) {
    return Response.json(
      { error: "program_id_required" },
      { status: 400, ...NO_STORE },
    );
  }

  try {
    const item = await createExamRunbookItem({
      ownerSub: viewer.sub,
      stage: viewer.stage,
      programId: body.programId,
      fields: pickFields(body),
    });
    if (!item) {
      return Response.json(
        { error: "program_not_found" },
        { status: 404, ...NO_STORE },
      );
    }
    return Response.json({ item }, NO_STORE);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as FieldsBody & {
    action?: string;
    id?: string;
    programId?: string;
    phase?: unknown;
    ids?: unknown;
    tsv?: unknown;
    defaultPhase?: unknown;
    itemId?: string;
    occurrenceDate?: string;
    checked?: boolean;
    memo?: string;
  };

  const action = body.action;

  try {
    if (action === "update_item") {
      if (!body.id || !UUID_RE.test(body.id)) {
        return Response.json(
          { error: "item_id_required" },
          { status: 400, ...NO_STORE },
        );
      }
      const item = await updateExamRunbookItem({
        ownerSub: viewer.sub,
        stage: viewer.stage,
        id: body.id,
        fields: pickFields(body),
      });
      if (!item) {
        return Response.json(
          { error: "item_not_found" },
          { status: 404, ...NO_STORE },
        );
      }
      return Response.json({ item }, NO_STORE);
    }

    if (action === "delete_item") {
      if (!body.id || !UUID_RE.test(body.id)) {
        return Response.json(
          { error: "item_id_required" },
          { status: 400, ...NO_STORE },
        );
      }
      const deleted = await deleteExamRunbookItem({
        ownerSub: viewer.sub,
        stage: viewer.stage,
        id: body.id,
      });
      if (!deleted) {
        return Response.json(
          { error: "item_not_found" },
          { status: 404, ...NO_STORE },
        );
      }
      return Response.json({ ok: true }, NO_STORE);
    }

    if (action === "reorder_items") {
      if (!body.programId || !UUID_RE.test(body.programId)) {
        return Response.json(
          { error: "program_id_required" },
          { status: 400, ...NO_STORE },
        );
      }
      const phase = isExamRunbookPhase(body.phase)
        ? body.phase
        : normalizeExamRunbookPhase(body.phase);
      if (!phase) {
        return Response.json(
          { error: "invalid_phase" },
          { status: 400, ...NO_STORE },
        );
      }
      const ids = Array.isArray(body.ids)
        ? body.ids.filter(
            (id): id is string => typeof id === "string" && UUID_RE.test(id),
          )
        : [];
      if (ids.length === 0) {
        return Response.json(
          { error: "ids_required" },
          { status: 400, ...NO_STORE },
        );
      }
      const changed = await reorderExamRunbookItems({
        ownerSub: viewer.sub,
        stage: viewer.stage,
        programId: body.programId,
        phase: phase as ExamRunbookPhase,
        ids,
      });
      return Response.json({ ok: true, changed }, NO_STORE);
    }

    if (action === "import_tsv") {
      if (!body.programId || !UUID_RE.test(body.programId)) {
        return Response.json(
          { error: "program_id_required" },
          { status: 400, ...NO_STORE },
        );
      }
      if (typeof body.tsv !== "string" || !body.tsv.trim()) {
        return Response.json(
          { error: "tsv_required" },
          { status: 400, ...NO_STORE },
        );
      }
      const defaultPhase = isExamRunbookPhase(body.defaultPhase)
        ? body.defaultPhase
        : normalizeExamRunbookPhase(body.defaultPhase);
      const parsed = parseRunbookTsv(
        body.tsv.slice(0, MAX_TSV_CHARS),
        defaultPhase,
      );
      if (parsed.rows.length === 0) {
        return Response.json(
          { error: "no_rows", skipped: parsed.skipped },
          { status: 400, ...NO_STORE },
        );
      }
      const result = await importExamRunbookRows({
        ownerSub: viewer.sub,
        stage: viewer.stage,
        programId: body.programId,
        rows: parsed.rows,
      });
      if (!result) {
        return Response.json(
          { error: "program_not_found" },
          { status: 404, ...NO_STORE },
        );
      }
      return Response.json(
        { imported: result.imported, skipped: parsed.skipped },
        NO_STORE,
      );
    }

    if (action === "set_check") {
      if (!body.itemId || !UUID_RE.test(body.itemId)) {
        return Response.json(
          { error: "item_id_required" },
          { status: 400, ...NO_STORE },
        );
      }
      if (!body.occurrenceDate || !DATE_RE.test(body.occurrenceDate)) {
        return Response.json(
          { error: "invalid_occurrence_date" },
          { status: 400, ...NO_STORE },
        );
      }
      const check = await setExamRunbookCheck({
        ownerSub: viewer.sub,
        stage: viewer.stage,
        itemId: body.itemId,
        occurrenceDate: body.occurrenceDate,
        checked: Boolean(body.checked),
      });
      if (!check) {
        return Response.json(
          { error: "item_not_found" },
          { status: 404, ...NO_STORE },
        );
      }
      return Response.json({ check }, NO_STORE);
    }

    if (action === "save_memo") {
      if (!body.itemId || !UUID_RE.test(body.itemId)) {
        return Response.json(
          { error: "item_id_required" },
          { status: 400, ...NO_STORE },
        );
      }
      if (!body.occurrenceDate || !DATE_RE.test(body.occurrenceDate)) {
        return Response.json(
          { error: "invalid_occurrence_date" },
          { status: 400, ...NO_STORE },
        );
      }
      const check = await setExamRunbookCheckMemo({
        ownerSub: viewer.sub,
        stage: viewer.stage,
        itemId: body.itemId,
        occurrenceDate: body.occurrenceDate,
        memo: typeof body.memo === "string" ? body.memo : "",
      });
      if (!check) {
        return Response.json(
          { error: "item_not_found" },
          { status: 404, ...NO_STORE },
        );
      }
      return Response.json({ check }, NO_STORE);
    }

    return Response.json(
      { error: "unknown_action" },
      { status: 400, ...NO_STORE },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
