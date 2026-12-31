import { requireViewer } from "@/lib/api-auth";
import { listExamRunbook } from "@/lib/exam-runbook-store";
import { buildExamRunbookXlsx } from "@/lib/exam-runbook-xlsx";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE = { "cache-control": "private, no-store" };

/** 시험일 런북 — 5단계 시트로 스타일된 엑셀(.xlsx) 내려받기 */
export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const programId = url.searchParams.get("programId");
  const occurrenceDate = url.searchParams.get("occurrenceDate");
  if (!programId || !UUID_RE.test(programId)) {
    return Response.json(
      { error: "program_id_required" },
      { status: 400, headers: NO_STORE },
    );
  }
  if (!occurrenceDate || !DATE_RE.test(occurrenceDate)) {
    return Response.json(
      { error: "invalid_occurrence_date" },
      { status: 400, headers: NO_STORE },
    );
  }

  const data = await listExamRunbook(
    viewer.sub,
    viewer.stage,
    programId,
    occurrenceDate,
  );
  const buffer = await buildExamRunbookXlsx({
    items: data.items,
    checks: data.checks,
    occurrenceDate,
  });

  const filename = `exam-runbook-${occurrenceDate}.xlsx`;
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "content-type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${filename}"`,
      ...NO_STORE,
    },
  });
}
