import { sql } from "@/lib/db";
import type { CalendarEvent, CalendarEventKind, LeaveSlot } from "@/lib/types";

type Row = {
  id: string;
  day: string;
  kind: string;
  title: string;
  source_day: string | Date | null;
  start_time: string | null;
  leave_slot: string | null;
};

function mapSlot(value: string | null): LeaveSlot | null {
  return value === "am" || value === "pm" ? value : null;
}

function mapRow(row: Row): CalendarEvent {
  return {
    id: row.id,
    date: String(row.day).slice(0, 10),
    kind: row.kind as CalendarEventKind,
    title: row.title ?? "",
    sourceDay: row.source_day ? String(row.source_day).slice(0, 10) : null,
    startTime: row.start_time ?? "",
    leaveSlot: mapSlot(row.leave_slot),
  };
}

export async function listEvents(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const rows = await sql<Row>(
    `select id::text, day::text, kind, title, source_day::text, start_time, leave_slot
     from calendar_events
     where owner_sub = $1
       and stage = $2
       and day >= $3::date
       and day <= $4::date
     order by day asc,
              case when start_time = '' or start_time is null then 1 else 0 end,
              start_time asc,
              created_at asc`,
    [ownerSub, stage, from, to],
  );
  return rows.map(mapRow);
}

export async function addEvent(
  ownerSub: string,
  stage: string,
  day: string,
  kind: CalendarEventKind,
  title: string,
  sourceDay: string | null = null,
  startTime = "",
  leaveSlot: LeaveSlot | null = null,
): Promise<CalendarEvent> {
  const id = crypto.randomUUID();
  const trimmedTime = startTime.trim();
  await sql(
    `insert into calendar_events
       (id, owner_sub, stage, day, kind, title, source_day, start_time, leave_slot)
     values (
       $1::uuid, $2, $3, $4::date, $5, $6,
       case when $7::text is null or $7::text = '' then null else $7::date end,
       $8,
       $9
     )`,
    [
      id,
      ownerSub,
      stage,
      day,
      kind,
      title.trim(),
      sourceDay || null,
      trimmedTime,
      leaveSlot,
    ],
  );
  return {
    id,
    date: day,
    kind,
    title: title.trim(),
    sourceDay: sourceDay || null,
    startTime: trimmedTime,
    leaveSlot,
  };
}

const WORK_EVENT_KINDS = [
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
  "other",
] as const;

export async function deleteWorkEventsOnDate(
  ownerSub: string,
  stage: string,
  day: string,
): Promise<number> {
  const rows = await sql<{ id: string }>(
    `delete from calendar_events
     where owner_sub = $1 and stage = $2 and day = $3::date
       and kind = any($4::text[])
     returning id::text`,
    [ownerSub, stage, day, [...WORK_EVENT_KINDS]],
  );
  return rows.length;
}

export async function deleteEvent(
  ownerSub: string,
  stage: string,
  id: string,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from calendar_events
     where id = $3::uuid and owner_sub = $1 and stage = $2
     returning id::text`,
    [ownerSub, stage, id],
  );
  return rows.length > 0;
}
