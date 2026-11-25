import { sql } from "@/lib/db";
import type { CalendarEvent, CalendarEventKind } from "@/lib/types";

type Row = {
  id: string;
  day: string;
  kind: string;
  title: string;
};

function mapRow(row: Row): CalendarEvent {
  return {
    id: row.id,
    date: String(row.day).slice(0, 10),
    kind: row.kind as CalendarEventKind,
    title: row.title ?? "",
  };
}

export async function listEvents(
  ownerSub: string,
  stage: string,
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const rows = await sql<Row>(
    `select id::text, day::text, kind, title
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
): Promise<CalendarEvent> {
  const id = crypto.randomUUID();
  await sql(
    `insert into calendar_events (id, owner_sub, stage, day, kind, title)
     values ($1::uuid, $2, $3, $4::date, $5, $6)`,
    [id, ownerSub, stage, day, kind, title.trim()],
  );
  return { id, date: day, kind, title: title.trim() };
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
