// totd 전체 JSON 백업/복원 — 복원 계획 수립(검증 + 테이블별 통계/충돌 예상)
// dryRun 미리보기와 실제 복원(트랜잭션 안)이 같은 preparePlan 로직을 공유한다.

import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_TABLE_BY_NAME,
  type BackupTableDef,
} from "@/lib/backup-schema";
import {
  normalizeRows,
  pkKey,
  scopedFromClause,
  selectExpression,
  uniqueKey,
  valueFromDb,
  type BackupMode,
  type BackupScope,
  type NormalizedRow,
  type RawBackup,
} from "@/lib/backup-format";

export type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

export type BackupTablePreview = {
  table: string;
  label: string;
  incoming: number;
  existing: number;
  conflicts: number;
  newCount: number;
  willDelete: number;
};

export type BackupSummary = {
  format: string;
  version: number;
  exportedAt: string | null;
  sourceOwnerSub: string | null;
  sourceStage: string | null;
  scopeRewritten: boolean;
  totalIncoming: number;
  totalExisting: number;
  totalConflicts: number;
  totalNew: number;
  totalWillDelete: number;
  tables: BackupTablePreview[];
};

export type BackupValidation = {
  valid: boolean;
  errors: string[];
  warnings: string[];
};

export type TablePlanItem = {
  def: BackupTableDef;
  rows: NormalizedRow[];
  incoming: number;
  existing: number;
  conflicts: number;
  newCount: number;
  willDelete: number;
};

export type PreparedPlan = {
  summary: BackupSummary;
  validation: BackupValidation;
  plan: TablePlanItem[];
};

async function validateForeignKeys(
  q: QueryFn,
  scope: BackupScope,
  tableRows: Map<string, NormalizedRow[]>,
  mode: BackupMode,
  errors: string[],
): Promise<void> {
  const referencedTables = new Set<string>();
  for (const def of BACKUP_TABLES) {
    if (!tableRows.has(def.name)) continue;
    for (const fk of def.foreignKeys ?? []) referencedTables.add(fk.table);
  }

  const ownedIds = new Map<string, Set<string>>();
  for (const tableName of referencedTables) {
    const def = BACKUP_TABLE_BY_NAME[tableName];
    const set = new Set<string>();
    if (mode === "merge" && def?.scoped) {
      const rows = await q<{ id: string }>(
        `select "id"::text as id from "${tableName}" where "owner_sub" = $1 and "stage" = $2`,
        [scope.sub, scope.stage],
      );
      for (const r of rows) set.add(r.id);
    }
    for (const row of tableRows.get(tableName) ?? []) {
      const idVal = row["id"];
      if (typeof idVal === "string") set.add(idVal);
    }
    ownedIds.set(tableName, set);
  }

  for (const def of BACKUP_TABLES) {
    const rows = tableRows.get(def.name);
    if (!rows) continue;
    for (const fk of def.foreignKeys ?? []) {
      const refSet = ownedIds.get(fk.table) ?? new Set<string>();
      rows.forEach((row, idx) => {
        const val = row[fk.column];
        if (val === null || val === undefined) return;
        if (!refSet.has(String(val))) {
          errors.push(
            `"${def.name}" 테이블 ${idx + 1}번째 행의 "${fk.column}"이(가) 가리키는 ${fk.table} 항목(${String(val)})이 백업과 현재 데이터에 없어요.`,
          );
        }
      });
    }
  }
}

/**
 * 현재 대상 스코프의 기본키/고유키 값만 읽어 충돌·중복을 계산한다.
 * (테이블 전체 컬럼을 읽지 않으므로 가볍고, DB를 변경하지 않는다)
 */
async function loadExistingKeyRows(
  q: QueryFn,
  scope: BackupScope,
  def: BackupTableDef,
): Promise<Record<string, unknown>[]> {
  const needCols = new Set<string>(def.primaryKey);
  for (const uk of def.uniqueKeys ?? []) {
    for (const colName of uk) needCols.add(colName);
  }
  const cols = def.columns.filter((c) => needCols.has(c.name));
  const colSql = cols.map(selectExpression).join(", ");
  const rawRows = await q<Record<string, unknown>>(
    `select ${colSql} ${scopedFromClause(def)}`,
    [scope.sub, scope.stage],
  );
  return rawRows.map((raw) => {
    const out: Record<string, unknown> = {};
    for (const col of cols) {
      out[col.name] = valueFromDb(col, raw[col.name]);
    }
    return out;
  });
}

export async function preparePlan(
  q: QueryFn,
  scope: BackupScope,
  env: RawBackup,
  mode: BackupMode,
): Promise<PreparedPlan> {
  const errors: string[] = [];
  const warnings: string[] = [];

  const sourceOwnerSub = env.sourceOwnerSub;
  const sourceStage = env.sourceStage;
  const scopeRewritten = Boolean(
    (sourceOwnerSub && sourceOwnerSub !== scope.sub) ||
      (sourceStage && sourceStage !== scope.stage),
  );
  if (sourceOwnerSub && sourceOwnerSub !== scope.sub) {
    warnings.push(
      "다른 계정에서 내려받은 백업이에요. 지금 로그인한 계정의 데이터로 복원돼요.",
    );
  }
  if (sourceStage && sourceStage !== scope.stage) {
    warnings.push(
      `다른 스테이지(${sourceStage})에서 내려받은 백업이에요. 현재 스테이지(${scope.stage})로 복원돼요.`,
    );
  }

  if (mode === "replace") {
    const missing = BACKUP_TABLES.filter((t) => !env.present.has(t.name)).map(
      (t) => t.name,
    );
    if (missing.length > 0) {
      errors.push(
        `전체 교체(replace) 복원은 모든 테이블이 들어 있는 완전한 백업 파일이어야 해요. 빠진 테이블: ${missing.join(", ")}`,
      );
    }
  }

  if (env.declaredCounts) {
    for (const [name, declared] of Object.entries(env.declaredCounts)) {
      if (!BACKUP_TABLE_BY_NAME[name]) continue;
      const actual = env.tables.get(name)?.length ?? 0;
      if (declared !== actual) {
        warnings.push(
          `백업 메타의 "${name}" 건수(${declared})와 실제 행 수(${actual})가 달라요. 실제 행 수대로 복원해요.`,
        );
      }
    }
  }

  // 행 정규화 + 기본키 중복 검사
  const tableRows = new Map<string, NormalizedRow[]>();
  for (const def of BACKUP_TABLES) {
    const raw = env.tables.get(def.name);
    if (!raw) continue;
    const rows = normalizeRows(def, raw, scope, errors);
    tableRows.set(def.name, rows);
    const seen = new Map<string, number>();
    rows.forEach((row, idx) => {
      const key = pkKey(def, row);
      const prev = seen.get(key);
      if (prev !== undefined) {
        errors.push(
          `"${def.name}" 테이블 ${idx + 1}번째 행의 기본키(${def.primaryKey.join(", ")})가 ${prev}번째 행과 같아요.`,
        );
      } else {
        seen.set(key, idx + 1);
      }
    });
  }

  const plan: TablePlanItem[] = [];
  let totalIncoming = 0;
  let totalExisting = 0;
  let totalConflicts = 0;
  let totalNew = 0;
  let totalWillDelete = 0;

  for (const def of BACKUP_TABLES) {
    const rows = tableRows.get(def.name);
    if (!rows) continue;
    const existingRows = await loadExistingKeyRows(q, scope, def);
    const existingPkSet = new Set(existingRows.map((r) => pkKey(def, r)));
    let pkConflicts = 0;
    for (const row of rows) {
      if (existingPkSet.has(pkKey(def, row))) pkConflicts += 1;
    }

    const incoming = rows.length;
    const existing = existingRows.length;
    const willDelete = mode === "replace" ? existing : 0;
    const conflicts = mode === "merge" ? pkConflicts : 0;
    const newCount = incoming - conflicts;

    if (mode === "merge") {
      for (const uk of def.uniqueKeys ?? []) {
        const existingMap = new Map<string, string>();
        for (const ex of existingRows) {
          existingMap.set(uniqueKey(uk, ex), pkKey(def, ex));
        }
        const backupMap = new Map<string, string>();
        for (const row of rows) {
          const ukK = uniqueKey(uk, row);
          const pkK = pkKey(def, row);
          const prevPk = backupMap.get(ukK);
          if (prevPk !== undefined && prevPk !== pkK) {
            errors.push(
              `"${def.name}" 테이블에 고유값(${uk.join(", ")})이 같은 행이 두 개 있어요.`,
            );
          } else {
            backupMap.set(ukK, pkK);
          }
          const clashPk = existingMap.get(ukK);
          if (clashPk !== undefined && clashPk !== pkK) {
            errors.push(
              `"${def.name}" 테이블의 고유값(${uk.join(", ")})이 기존 데이터와 겹쳐요. 같은 항목이라면 같은 ID로 백업해 주세요.`,
            );
          }
        }
      }
    }

    plan.push({ def, rows, incoming, existing, conflicts, newCount, willDelete });
    totalIncoming += incoming;
    totalExisting += existing;
    totalConflicts += conflicts;
    totalNew += newCount;
    totalWillDelete += willDelete;
  }

  await validateForeignKeys(q, scope, tableRows, mode, errors);

  if (mode === "merge" && totalExisting > 0) {
    warnings.push(
      `현재 계정에 이미 있는 데이터 ${totalExisting}건 중 겹치는 항목은 백업 내용으로 덮어써요(merge).`,
    );
  }

  return {
    summary: {
      format: BACKUP_FORMAT,
      version: env.version,
      exportedAt: env.exportedAt,
      sourceOwnerSub,
      sourceStage,
      scopeRewritten,
      totalIncoming,
      totalExisting,
      totalConflicts,
      totalNew,
      totalWillDelete,
      tables: plan.map((item) => ({
        table: item.def.name,
        label: item.def.label,
        incoming: item.incoming,
        existing: item.existing,
        conflicts: item.conflicts,
        newCount: item.newCount,
        willDelete: item.willDelete,
      })),
    },
    validation: { valid: errors.length === 0, errors, warnings },
    plan,
  };
}
