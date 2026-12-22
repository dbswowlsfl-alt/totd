import { requireViewer } from "@/lib/api-auth";
import {
  guardLeaveRules,
  personalConflictsWithWork,
} from "@/lib/conflicts";
import { syntheticExamCalendarEvents } from "@/lib/exam-store";
import { addEvent, deleteEvent, listEvents } from "@/lib/event-store";
import { sundayNightFollowUp } from "@/lib/schedule";
import { todayKeyKst } from "@/lib/time";
import type { CalendarEvent, CalendarEventKind, LeaveSlot } from "@/lib/types";

const KINDS: CalendarEventKind[] = [
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
  "holiday",
  "annual_leave",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "half_day",
  "quarter_day",
  "other",
  "personal",
];

const LEAVE_KINDS: CalendarEventKind[] = [
  "annual_leave",
  "half_day",
  "quarter_day",
  "substitute_holiday",
  "substitute_half",
  "substitute_quarter",
  "holiday",
];

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const today = todayKeyKst();
  const from = url.searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
  const to = url.searchParams.get("to") ?? today;
  const [stored, examProgram] = await Promise.all([
    listEvents(viewer.sub, viewer.stage, from, to),
    syntheticExamCalendarEvents(viewer.sub, viewer.stage, from, to),
  ]);
  const manualExamDates = new Set(
    stored.filter((e) => e.kind === "work_exam").map((e) => e.date),
  );
  const events = [
    ...stored,
    ...examProgram.filter((e) => !manualExamDates.has(e.date)),
  ];
  return Response.json(
    { events },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    date?: string;
    kind?: CalendarEventKind;
    title?: string;
    sourceDay?: string | null;
    startTime?: string;
    leaveSlot?: LeaveSlot | null;
  };
  if (!body.date || !body.kind || !KINDS.includes(body.kind)) {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }
  if (body.kind === "personal" && !(body.title ?? "").trim()) {
    return Response.json({ error: "title_required" }, { status: 400 });
  }
  const leaveSlot =
    body.leaveSlot === "am" || body.leaveSlot === "pm" ? body.leaveSlot : null;

  // 가드용으로 같은 달 이벤트 로드
  const [yy, mm] = body.date.split("-").map(Number);
  const last = new Date(Date.UTC(yy!, mm!, 0)).getUTCDate();
  const from = `${body.date.slice(0, 7)}-01`;
  const to = `${body.date.slice(0, 7)}-${String(last).padStart(2, "0")}`;
  const existing = await listEvents(viewer.sub, viewer.stage, from, to);

  if (body.kind === "personal") {
    const conflict = personalConflictsWithWork(
      body.date,
      body.startTime ?? "",
      existing.filter((e) => e.date === body.date),
    );
    if (conflict) {
      return Response.json({ error: conflict }, { status: 400 });
    }
  }

  if (LEAVE_KINDS.includes(body.kind)) {
    const rule = guardLeaveRules(body.date, body.kind, existing);
    if (rule) {
      return Response.json({ error: rule }, { status: 400 });
    }
  }

  const event = await addEvent(
    viewer.sub,
    viewer.stage,
    body.date,
    body.kind,
    body.title ?? "",
    body.sourceDay ?? null,
    body.startTime ?? "",
    leaveSlot,
  );

  const followUps: CalendarEvent[] = [];
  const follow = sundayNightFollowUp(body.date, body.kind);
  if (follow) {
    // 월요일 범위도 커버 (말일 일요일 → 다음 달 1일)
    const monthEvents = await listEvents(
      viewer.sub,
      viewer.stage,
      follow.date.slice(0, 7) === body.date.slice(0, 7)
        ? from
        : `${follow.date.slice(0, 7)}-01`,
      follow.date.slice(0, 7) === body.date.slice(0, 7)
        ? to
        : follow.date,
    );
    const already = [...existing, ...monthEvents, event].some(
      (e) => e.date === follow.date && e.kind === "work_night_out",
    );
    if (!already) {
      const linked = await addEvent(
        viewer.sub,
        viewer.stage,
        follow.date,
        follow.kind,
        follow.title,
        null,
        "",
        null,
      );
      followUps.push(linked);
    }
  }

  return Response.json(
    { event, followUps },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "id_required" }, { status: 400 });
  const ok = await deleteEvent(viewer.sub, viewer.stage, id);
  if (!ok) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(
    { ok: true },
    { headers: { "cache-control": "private, no-store" } },
  );
}
