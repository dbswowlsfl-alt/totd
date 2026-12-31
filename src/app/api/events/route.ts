import { requireViewer } from "@/lib/api-auth";
import {
  CALENDAR_WORK_EVENT_KINDS,
  listEnrichedCalendarEvents,
} from "@/lib/calendar-events-enrich";
import {
  guardLeaveRules,
  personalConflictsWithWork,
} from "@/lib/conflicts";
import { collectPublicHolidayDates } from "@/lib/korean-holidays";
import {
  addEvent,
  deleteEvent,
  deleteWorkEventsOnDate,
  listEvents,
} from "@/lib/event-store";
import { validateSubstituteSourceDay } from "@/lib/leave-suggest";
import { calendarNightOutFollowUp } from "@/lib/schedule";
import { todayKeyKst } from "@/lib/time";
import {
  isFullDayLeaveEventKind,
  isSubstituteEventKind,
  type CalendarEvent,
  type CalendarEventKind,
  type LeaveSlot,
} from "@/lib/types";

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

function isSyntheticEventId(id: string): boolean {
  return id.startsWith("exam-program:") || id.startsWith("exam-night-out:");
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const url = new URL(request.url);
  const today = todayKeyKst();
  const from = url.searchParams.get("from") ?? `${today.slice(0, 7)}-01`;
  const to = url.searchParams.get("to") ?? today;
  const events = await listEnrichedCalendarEvents(
    viewer.sub,
    viewer.stage,
    from,
    to,
  );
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
  let from = `${body.date.slice(0, 7)}-01`;
  let to = `${body.date.slice(0, 7)}-${String(last).padStart(2, "0")}`;
  const src = (body.sourceDay ?? "").trim();
  if (src && isSubstituteEventKind(body.kind)) {
    const srcFrom = `${src.slice(0, 7)}-01`;
    if (srcFrom < from) from = srcFrom;
    if (src > to) to = src;
  }
  const existing = await listEnrichedCalendarEvents(
    viewer.sub,
    viewer.stage,
    from,
    to,
  );
  const publicHolidays = collectPublicHolidayDates(existing);

  const dayEvents = existing.filter((e) => e.date === body.date);
  if (CALENDAR_WORK_EVENT_KINDS.includes(body.kind)) {
    if (dayEvents.some((e) => isFullDayLeaveEventKind(e.kind))) {
      return Response.json(
        { error: "이 날은 이미 종일 휴무·대휴·연차가 있어요. 근무는 겹칠 수 없어요." },
        { status: 400 },
      );
    }
  }

  if (body.kind === "personal") {
    const conflict = personalConflictsWithWork(
      body.date,
      body.startTime ?? "",
      dayEvents,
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
    if (isSubstituteEventKind(body.kind)) {
      const srcRule = validateSubstituteSourceDay(
        body.date,
        body.kind,
        body.sourceDay,
        existing,
        publicHolidays,
      );
      if (srcRule) {
        return Response.json({ error: srcRule }, { status: 400 });
      }
    }
  }

  const clearedWork: string[] = [];
  if (isFullDayLeaveEventKind(body.kind)) {
    const n = await deleteWorkEventsOnDate(
      viewer.sub,
      viewer.stage,
      body.date!,
    );
    if (n > 0) clearedWork.push(body.date!);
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
  const follow = calendarNightOutFollowUp(body.date, body.kind);
  if (follow) {
    const followLeave = await listEvents(
      viewer.sub,
      viewer.stage,
      follow.date,
      follow.date,
    );
    if (!followLeave.some((e) => isFullDayLeaveEventKind(e.kind))) {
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
  }

  return Response.json(
    { event, followUps, clearedWork },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "id_required" }, { status: 400 });
  if (isSyntheticEventId(id)) {
    return Response.json(
      {
        error:
          "시험 프로그램에서 자동 표시되는 일정은 여기서 지울 수 없어요. 시험 설정이나 대휴 등록으로 조정해 주세요.",
      },
      { status: 400 },
    );
  }
  const ok = await deleteEvent(viewer.sub, viewer.stage, id);
  if (!ok) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(
    { ok: true },
    { headers: { "cache-control": "private, no-store" } },
  );
}