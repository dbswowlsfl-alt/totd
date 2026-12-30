// totd 전체 JSON 백업 / 복원
// - exportBackup: 로그인한 계정(owner_sub + stage)의 모든 사용자 도메인 테이블을 1장의 JSON으로.
// - previewBackupImport(dryRun): DB 변경 없이 검증·건수·충돌 예상만 반환.
// - applyBackupImport: 단일 트랜잭션(BEGIN~COMMIT/ROLLBACK) 안에서 검증 후 upsert(merge) 또는
//   명시적 confirmReplace 시 스코프 삭제 후 재삽입(replace).
// - 테이블·컬럼 식별자는 backup-schema.ts 상수만 사용한다.

import type { Viewer } from "@/lib/api-auth";
import {
  BACKUP_EXCLUDED_TABLES,
  BACKUP_FORMAT,
  BACKUP_INCLUDED_TABLE_NAMES,
  BACKUP_SCHEMA_VERSION,
  BACKUP_TABLES,
  BACKUP_TABLE_BY_NAME,
  BACKUP_VERSION,
  sqlCast,
  type BackupTableDef,
} from "@/lib/backup-schema";
import {
  BackupError,
  MAX_BACKUP_BYTES,
  parseBackupEnvelope,
  REPLACE_CONFIRM_VALUE,
  scopedFromClause,
  selectExpression,
  valueFromDb,
  type BackupMode,
  type BackupPayload,
  type NormalizedRow,
} from "@/lib/backup-format";
import {
  preparePlan,
  type BackupSummary,
  type BackupValidation,
  type QueryFn,
} from "@/lib/backup-plan";
import { sql, withTransaction } from "@/lib/db";

export {
  BackupError,
  MAX_BACKUP_BYTES,
  REPLACE_CONFIRM_VALUE,
  type BackupMode,
};

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

function rowFromDb(
  def: BackupTableDef,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const col of def.columns) {
    out[col.name] = valueFromDb(col, raw[col.name]);
  }
  return out;
}

export async function exportBackup(viewer: Viewer): Promise<BackupPayload> {
  const tables: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  let totalRows = 0;

  for (const def of BACKUP_TABLES) {
    const cols = def.columns.map(selectExpression).join(", ");
    const order = def.primaryKey.map((k) => `"${k}"`).join(", ");
    const rows = await sql<Record<string, unknown>>(
      `select ${cols} ${scopedFromClause(def)} order by ${order}`,
      [viewer.sub, viewer.stage],
    );
    const converted = rows.map((r) => rowFromDb(def, r));
    tables[def.name] = converted;
    counts[def.name] = converted.length;
    totalRows += converted.length;
  }

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    scope: { ownerSub: viewer.sub, stage: viewer.stage },
    includedTables: [...BACKUP_INCLUDED_TABLE_NAMES],
    excludedTables: BACKUP_EXCLUDED_TABLES.map((t) => ({ ...t })),
    counts,
    totalRows,
    tables,
  };
}

// ---------------------------------------------------------------------------
// 적용 (단일 트랜잭션)
// ---------------------------------------------------------------------------

async function deleteViewerScope(
  q: QueryFn,
  viewer: Viewer,
): Promise<number> {
  let deleted = 0;
  for (const def of [...BACKUP_TABLES].reverse()) {
    if (def.scoped) {
      const before = await q<{ n: string }>(
        `select count(*)::text as n from "${def.name}" where "owner_sub" = $1 and "stage" = $2`,
        [viewer.sub, viewer.stage],
      );
      deleted += Number(before[0]?.n ?? 0);
      await q(
        `delete from "${def.name}" where "owner_sub" = $1 and "stage" = $2`,
        [viewer.sub, viewer.stage],
      );
    } else if (def.scopeVia) {
      const via = def.scopeVia;
      const cond = `"${via.column}" in (select "${via.refColumn}" from "${via.table}" where "owner_sub" = $1 and "stage" = $2)`;
      const before = await q<{ n: string }>(
        `select count(*)::text as n from "${def.name}" where ${cond}`,
        [viewer.sub, viewer.stage],
      );
      deleted += Number(before[0]?.n ?? 0);
      await q(`delete from "${def.name}" where ${cond}`, [
        viewer.sub,
        viewer.stage,
      ]);
    }
  }
  return deleted;
}

function pgErrorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    if (cause) return pgErrorCode(cause);
  }
  return null;
}

function describeDbError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  const clean = msg.replace(/\s+/g, " ").trim();
  return clean.length > 200 ? `${clean.slice(0, 200)}…` : clean;
}

async function insertTableRows(
  q: QueryFn,
  def: BackupTableDef,
  rows: NormalizedRow[],
): Promise<void> {
  const cols = def.columns;
  const colSql = cols.map((c) => `"${c.name}"`).join(", ");
  const conflictCols = def.primaryKey.map((k) => `"${k}"`).join(", ");
  const nonPk = cols.filter((c) => !def.primaryKey.includes(c.name));
  const updateSql =
    nonPk.length > 0
      ? `do update set ${nonPk.map((c) => `"${c.name}" = excluded."${c.name}"`).join(", ")}`
      : "do nothing";
  const maxParams = 1000;
  const batchSize = Math.max(1, Math.floor(maxParams / cols.length));

  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const params: unknown[] = [];
    const tuples: string[] = [];
    for (const row of batch) {
      const placeholders = cols.map((col) => {
        params.push(row[col.name] ?? null);
        return `$${params.length}::${sqlCast(col.kind)}`;
      });
      tuples.push(`(${placeholders.join(", ")})`);
    }
    const text = `insert into "${def.name}" (${colSql}) values ${tuples.join(", ")} on conflict (${conflictCols}) ${updateSql}`;
    try {
      await q(text, params);
    } catch (error) {
      const code = pgErrorCode(error);
      if (code && (code.startsWith("22") || code.startsWith("23"))) {
        throw new BackupError(
          400,
          "apply_failed",
          `"${def.name}" 테이블 ${start + 1}~${start + batch.length}번째 행을 적용하지 못해 전체 복원을 취소했어요(롤백). ${describeDbError(error)}`,
        );
      }
      throw error;
    }
  }
}

/**
 * serial/identity 시퀀스가 있는 컬럼(현재 스키마에는 없음)을 위해
 * 복원 후 시퀀스 값을 테이블 최댓값에 맞춘다.
 */
async function syncSequences(q: QueryFn): Promise<number> {
  const rows = await q<{ seq: string; table_name: string; column_name: string }>(
    `select s.relname as seq, t.relname as table_name, a.attname as column_name
       from pg_class s
       join pg_depend d
         on d.objid = s.oid
        and d.classid = 'pg_class'::regclass
        and d.refclassid = 'pg_class'::regclass
       join pg_class t on t.oid = d.refobjid and d.refobjsubid > 0
       join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
      where s.relkind = 'S'
        and t.relnamespace = 'public'::regnamespace`,
  );
  const ident = /^[a-z_][a-z0-9_]*$/i;
  let synced = 0;
  for (const r of rows) {
    if (
      !ident.test(r.seq) ||
      !ident.test(r.table_name) ||
      !ident.test(r.column_name)
    ) {
      continue;
    }
    const def = BACKUP_TABLE_BY_NAME[r.table_name];
    if (!def) continue;
    const col = def.columns.find((c) => c.name === r.column_name);
    if (
      !col ||
      (col.kind !== "int" && col.kind !== "smallint" && col.kind !== "bigint")
    ) {
      continue;
    }
    await q(
      `select setval('"${r.seq}"'::regclass,
         coalesce((select max("${r.column_name}") from "${r.table_name}"), 1),
         (select max("${r.column_name}") from "${r.table_name}") is not null)`,
    );
    synced += 1;
  }
  return synced;
}

// ---------------------------------------------------------------------------
// 공개 API
// ---------------------------------------------------------------------------

export type BackupPreviewResponse = {
  ok: true;
  dryRun: true;
  mode: BackupMode;
  summary: BackupSummary;
  validation: BackupValidation;
};

export type BackupImportResponse = {
  ok: true;
  dryRun: false;
  mode: BackupMode;
  summary: BackupSummary;
  validation: BackupValidation;
  applied: {
    inserted: number;
    updated: number;
    deletedExisting: number;
    totalApplied: number;
  };
};

/** 실제 DB를 변경하지 않고 검증·건수·충돌 예상만 반환 */
export async function previewBackupImport(
  viewer: Viewer,
  input: unknown,
  mode: BackupMode = "merge",
): Promise<BackupPreviewResponse> {
  const env = parseBackupEnvelope(input);
  const prepared = await preparePlan(sql, viewer, env, mode);
  return {
    ok: true,
    dryRun: true,
    mode,
    summary: prepared.summary,
    validation: prepared.validation,
  };
}

/** 단일 트랜잭션으로 검증 + (replace 시 스코프 삭제) + 업서트 적용 */
export async function applyBackupImport(
  viewer: Viewer,
  input: unknown,
  mode: BackupMode = "merge",
): Promise<BackupImportResponse> {
  const env = parseBackupEnvelope(input);
  try {
    return await withTransaction(async (tx) => {
      const prepared = await preparePlan(tx.query, viewer, env, mode);
      if (!prepared.validation.valid) {
        throw new BackupError(
          400,
          "validation_failed",
          `백업 검증에 실패해 복원하지 않았어요. ${prepared.validation.errors[0]}`,
          {
            validation: prepared.validation,
            summary: prepared.summary,
          },
        );
      }

      let deletedExisting = 0;
      if (mode === "replace") {
        deletedExisting = await deleteViewerScope(tx.query, viewer);
      }

      let inserted = 0;
      let updated = 0;
      for (const item of prepared.plan) {
        if (item.rows.length === 0) continue;
        await insertTableRows(tx.query, item.def, item.rows);
        inserted += item.newCount;
        updated += item.conflicts;
      }
      await syncSequences(tx.query);

      return {
        ok: true as const,
        dryRun: false as const,
        mode,
        summary: prepared.summary,
        validation: prepared.validation,
        applied: {
          inserted,
          updated,
          deletedExisting: mode === "replace" ? deletedExisting : 0,
          totalApplied: inserted + updated,
        },
      };
    });
  } catch (error) {
    if (error instanceof BackupError) throw error;
    const code = pgErrorCode(error);
    if (code && (code.startsWith("22") || code.startsWith("23"))) {
      throw new BackupError(
        400,
        "apply_failed",
        `데이터 제약 조건에 맞지 않아 전체 복원을 취소했어요(롤백). ${describeDbError(error)}`,
      );
    }
    throw error;
  }
}
