import { sql } from "@/lib/db";
import type { CalendarEvent, CalendarEventKind } from "@/lib/types";

type Row = {
  id: string;
  day: string;
  kind: string;
  title: string;
  source_day: string | Date | null;
};

function mapRow(row: Row): CalendarEvent {
  return {
    id: row.id,
    date: String(row.day).slice(0, 10),
    kind: row.kind as CalendarEventKind,
    title: row.title ?? "",
    sourceDay: row.source_day ? String(row.source_day).slice(0, 10) : null,
  };
}

export async function listEvents(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const rows = await sql<Row>(
    `select id::text, day::text, kind, title, source_day::text
     from calendar_events
     where owner_sub = $1
       and stage = $2
       and day >= $3::date
       and day <= $4::date
     order by day asc, created_at asc`,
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
): Promise<CalendarEvent> {
  const id = crypto.randomUUID();
  await sql(
    `insert into calendar_events (id, owner_sub, stage, day, kind, title, source_day)
     values (
       $1::uuid, $2, $3, $4::date, $5, $6,
       case when $7::text is null or $7::text = '' then null else $7::date end
     )`,
    [
      id,
      ownerSub,
      stage,
      day,
      kind,
      title.trim(),
      sourceDay || null,
    ],
  );
  return {
    id,
    date: day,
    kind,
    title: title.trim(),
    sourceDay: sourceDay || null,
  };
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
