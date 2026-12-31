import { sql, withTransaction } from "@/lib/db";
import {
  EXAM_RUNBOOK_PHASES,
  isExamRunbookPhase,
  normalizeExamRunbookFields,
  RunbookInputError,
  RUNBOOK_MAX_IMPORT_ROWS,
  type ExamRunbookCheck,
  type ExamRunbookFields,
  type ExamRunbookItem,
  type ExamRunbookPhase,
  type ExamRunbookTsvRow,
} from "@/lib/exam-runbook";

const ITEM_COLUMNS = `id::text as id, program_id::text as program_id, phase, area, time_label,
  title, links_text, template_copy_text, note, sort_order`;

const CHECK_COLUMNS = `item_id::text as item_id, occurrence_date::text as occurrence_date,
  checked, memo, checked_at`;

type ItemRow = {
  id: string;
  program_id: string;
  phase: string;
  area: string;
  time_label: string;
  title: string;
  links_text: string;
  template_copy_text: string;
  note: string;
  sort_order: number | string;
};

type CheckRow = {
  item_id: string;
  occurrence_date: string | Date;
  checked: boolean;
  memo: string;
  checked_at: string | Date | null;
};

function toIsoOrNull(value: string | Date | null): string | null {
  if (value == null) return null;
  const dt = value instanceof Date ? value : new Date(value);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

function mapItem(row: ItemRow): ExamRunbookItem {
  return {
    id: row.id,
    programId: row.program_id,
    phase: isExamRunbookPhase(row.phase) ? row.phase : "pre",
    area: row.area ?? "",
    timeLabel: row.time_label ?? "",
    title: row.title,
    linksText: row.links_text ?? "",
    templateCopyText: row.template_copy_text ?? "",
    note: row.note ?? "",
    sortOrder: Number(row.sort_order) || 0,
  };
}

function mapCheck(row: CheckRow): ExamRunbookCheck {
  const occurrence =
    typeof row.occurrence_date === "string"
      ? row.occurrence_date.slice(0, 10)
      : row.occurrence_date.toISOString().slice(0, 10);
  return {
    itemId: row.item_id,
    occurrenceDate: occurrence,
    checked: Boolean(row.checked),
    memo: row.memo ?? "",
    checkedAt: toIsoOrNull(row.checked_at),
  };
}

const PHASE_ORDER_SQL = `case phase
  when 'pre' then 0 when 'day' then 1 when 'd1' then 2
  when 'd2' then 3 when 'result' then 4 else 5 end`;

async function ownsProgram(
  ownerSub: string,
  stage: string,
  programId: string,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `select id::text as id from exam_programs
     where id = $1::uuid and owner_sub = $2 and stage = $3`,
    [programId, ownerSub, stage],
  );
  return rows.length > 0;
}

async function programIdOfItem(
  ownerSub: string,
  stage: string,
  itemId: string,
): Promise<string | null> {
  const rows = await sql<{ program_id: string }>(
    `select program_id::text as program_id from exam_runbook_items
     where id = $1::uuid and owner_sub = $2 and stage = $3`,
    [itemId, ownerSub, stage],
  );
  return rows[0]?.program_id ?? null;
}

export async function listExamRunbook(
  ownerSub: string,
  stage: string,
  programId: string,
  occurrenceDate: string | null,
): Promise<{ items: ExamRunbookItem[]; checks: ExamRunbookCheck[] }> {
  const items = await sql<ItemRow>(
    `select ${ITEM_COLUMNS}
     from exam_runbook_items
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid
     order by ${PHASE_ORDER_SQL} asc, sort_order asc, created_at asc, id asc`,
    [ownerSub, stage, programId],
  );

  const checks = occurrenceDate
    ? await sql<CheckRow>(
        `select ${CHECK_COLUMNS}
         from exam_runbook_checks
         where owner_sub = $1 and stage = $2 and program_id = $3::uuid
           and occurrence_date = $4::date`,
        [ownerSub, stage, programId, occurrenceDate],
      )
    : [];

  return { items: items.map(mapItem), checks: checks.map(mapCheck) };
}

export async function createExamRunbookItem(input: {
  ownerSub: string;
  stage: string;
  programId: string;
  fields: Partial<Record<keyof ExamRunbookFields, unknown>>;
}): Promise<ExamRunbookItem | null> {
  const fields = normalizeExamRunbookFields(input.fields);
  if (!(await ownsProgram(input.ownerSub, input.stage, input.programId))) {
    return null;
  }
  const orderRows = await sql<{ next_order: number | string }>(
    `select coalesce(max(sort_order), -1) + 1 as next_order
     from exam_runbook_items
     where owner_sub = $1 and stage = $2 and program_id = $3::uuid and phase = $4`,
    [input.ownerSub, input.stage, input.programId, fields.phase],
  );
  const nextOrder = Number(orderRows[0]?.next_order ?? 0);
  const rows = await sql<ItemRow>(
    `insert into exam_runbook_items
       (id, owner_sub, stage, program_id, phase, area, time_label, title,
        links_text, template_copy_text, note, sort_order)
     values ($1, $2, $3, $4::uuid, $5, $6, $7, $8, $9, $10, $11, $12)
     returning ${ITEM_COLUMNS}`,
    [
      crypto.randomUUID(),
      input.ownerSub,
      input.stage,
      input.programId,
      fields.phase,
      fields.area,
      fields.timeLabel,
      fields.title,
      fields.linksText,
      fields.templateCopyText,
      fields.note,
      nextOrder,
    ],
  );
  return rows[0] ? mapItem(rows[0]) : null;
}

export async function updateExamRunbookItem(input: {
  ownerSub: string;
  stage: string;
  id: string;
  fields: Partial<Record<keyof ExamRunbookFields, unknown>>;
}): Promise<ExamRunbookItem | null> {
  const fields = normalizeExamRunbookFields(input.fields);
  const rows = await sql<ItemRow>(
    `update exam_runbook_items
     set phase = $4, area = $5, time_label = $6, title = $7,
         links_text = $8, template_copy_text = $9, note = $10, updated_at = now()
     where id = $1::uuid and owner_sub = $2 and stage = $3
     returning ${ITEM_COLUMNS}`,
    [
      input.id,
      input.ownerSub,
      input.stage,
      fields.phase,
      fields.area,
      fields.timeLabel,
      fields.title,
      fields.linksText,
      fields.templateCopyText,
      fields.note,
    ],
  );
  return rows[0] ? mapItem(rows[0]) : null;
}

export async function deleteExamRunbookItem(input: {
  ownerSub: string;
  stage: string;
  id: string;
}): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from exam_runbook_items
     where id = $1::uuid and owner_sub = $2 and stage = $3
     returning id::text as id`,
    [input.id, input.ownerSub, input.stage],
  );
  return rows.length > 0;
}

/** 같은 단계(phase) 안의 항목 순서를 ids 순서대로 다시 매긴다 */
export async function reorderExamRunbookItems(input: {
  ownerSub: string;
  stage: string;
  programId: string;
  phase: ExamRunbookPhase;
  ids: string[];
}): Promise<number> {
  let changed = 0;
  await withTransaction(async (tx) => {
    for (let i = 0; i < input.ids.length; i++) {
      const rows = await tx.query<{ id: string }>(
        `update exam_runbook_items
         set sort_order = $4
         where id = $1::uuid and owner_sub = $2 and stage = $3
           and program_id = $5::uuid and phase = $6
         returning id::text as id`,
        [
          input.ids[i],
          input.ownerSub,
          input.stage,
          i,
          input.programId,
          input.phase,
        ],
      );
      changed += rows.length;
    }
  });
  return changed;
}

/** TSV/붙여넣기 행을 한 트랜잭션으로 추가 (기존 항목 뒤에 이어 붙임) */
export async function importExamRunbookRows(input: {
  ownerSub: string;
  stage: string;
  programId: string;
  rows: ExamRunbookTsvRow[];
}): Promise<{ imported: number } | null> {
  if (!(await ownsProgram(input.ownerSub, input.stage, input.programId))) {
    return null;
  }
  const rows: ExamRunbookTsvRow[] = [];
  for (const raw of input.rows.slice(0, RUNBOOK_MAX_IMPORT_ROWS)) {
    if (!isExamRunbookPhase(raw.phase)) continue;
    const title = raw.title.trim().slice(0, 2000);
    if (!title) continue;
    rows.push({ ...raw, title });
  }
  if (rows.length === 0) return { imported: 0 };

  await withTransaction(async (tx) => {
    const maxRows = await tx.query<{ phase: string; max_order: number | string | null }>(
      `select phase, max(sort_order) as max_order
       from exam_runbook_items
       where owner_sub = $1 and stage = $2 and program_id = $3::uuid
       group by phase`,
      [input.ownerSub, input.stage, input.programId],
    );
    const nextByPhase = new Map<ExamRunbookPhase, number>();
    for (const p of EXAM_RUNBOOK_PHASES) nextByPhase.set(p.id, 0);
    for (const r of maxRows) {
      if (isExamRunbookPhase(r.phase)) {
        nextByPhase.set(r.phase, Number(r.max_order ?? -1) + 1);
      }
    }
    for (const row of rows) {
      const order = nextByPhase.get(row.phase) ?? 0;
      nextByPhase.set(row.phase, order + 1);
      await tx.query(
        `insert into exam_runbook_items
           (id, owner_sub, stage, program_id, phase, area, time_label, title,
            links_text, template_copy_text, note, sort_order)
         values ($1, $2, $3, $4::uuid, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          crypto.randomUUID(),
          input.ownerSub,
          input.stage,
          input.programId,
          row.phase,
          row.area,
          row.timeLabel,
          row.title,
          row.linksText,
          row.templateCopyText,
          row.note,
          order,
        ],
      );
    }
  });
  return { imported: rows.length };
}

function assertOccurrenceDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RunbookInputError("invalid_occurrence_date");
  }
  return value;
}

/** 회차별 체크 상태 저장 (없으면 만든다) */
export async function setExamRunbookCheck(input: {
  ownerSub: string;
  stage: string;
  itemId: string;
  occurrenceDate: string;
  checked: boolean;
}): Promise<ExamRunbookCheck | null> {
  const occurrenceDate = assertOccurrenceDate(input.occurrenceDate);
  const programId = await programIdOfItem(
    input.ownerSub,
    input.stage,
    input.itemId,
  );
  if (!programId) return null;
  const rows = await sql<CheckRow>(
    `insert into exam_runbook_checks
       (id, owner_sub, stage, program_id, occurrence_date, item_id, checked, memo, checked_at, updated_at)
     values ($1, $2, $3, $4::uuid, $5::date, $6::uuid, $7, '', $8, now())
     on conflict (owner_sub, stage, item_id, occurrence_date)
     do update set checked = excluded.checked,
                   checked_at = excluded.checked_at,
                   updated_at = now()
     returning ${CHECK_COLUMNS}`,
    [
      crypto.randomUUID(),
      input.ownerSub,
      input.stage,
      programId,
      occurrenceDate,
      input.itemId,
      input.checked,
      input.checked ? new Date().toISOString() : null,
    ],
  );
  return rows[0] ? mapCheck(rows[0]) : null;
}

/** 회차별 빠른 메모 저장 (체크 상태는 유지) */
export async function setExamRunbookCheckMemo(input: {
  ownerSub: string;
  stage: string;
  itemId: string;
  occurrenceDate: string;
  memo: string;
}): Promise<ExamRunbookCheck | null> {
  const occurrenceDate = assertOccurrenceDate(input.occurrenceDate);
  const programId = await programIdOfItem(
    input.ownerSub,
    input.stage,
    input.itemId,
  );
  if (!programId) return null;
  const memo = input.memo.slice(0, 2000);
  const rows = await sql<CheckRow>(
    `insert into exam_runbook_checks
       (id, owner_sub, stage, program_id, occurrence_date, item_id, checked, memo, checked_at, updated_at)
     values ($1, $2, $3, $4::uuid, $5::date, $6::uuid, false, $7, null, now())
     on conflict (owner_sub, stage, item_id, occurrence_date)
     do update set memo = excluded.memo,
                   updated_at = now()
     returning ${CHECK_COLUMNS}`,
    [
      crypto.randomUUID(),
      input.ownerSub,
      input.stage,
      programId,
      occurrenceDate,
      input.itemId,
      memo,
    ],
  );
  return rows[0] ? mapCheck(rows[0]) : null;
}
