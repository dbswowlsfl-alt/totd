// totd 전체 JSON 백업/복원 — 공통 타입·상수, 봉투(메타) 검증, 행 값 검증/정규화
// - 식별자는 backup-schema.ts 상수에서만 나오며, 요청 본문의 테이블/컬럼 이름은 검증 후 거부된다.

import {
  BACKUP_EXCLUDED_TABLE_NAMES,
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  BACKUP_TABLE_BY_NAME,
  BACKUP_VERSION,
  kindLabel,
  type BackupColumn,
  type BackupTableDef,
} from "@/lib/backup-schema";

export type BackupMode = "merge" | "replace";
export const REPLACE_CONFIRM_VALUE = "REPLACE_ALL_DATA";
export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

export type BackupPayload = {
  format: typeof BACKUP_FORMAT;
  version: number;
  schemaVersion: number;
  exportedAt: string;
  scope: { ownerSub: string; stage: string };
  includedTables: string[];
  excludedTables: { name: string; reason: string }[];
  counts: Record<string, number>;
  totalRows: number;
  tables: Record<string, Record<string, unknown>[]>;
};

export type BackupScope = { sub: string; stage: string };

export class BackupError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;
  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "BackupError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isPlainBackupObject(v: Record<string, unknown>): boolean {
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// ---------------------------------------------------------------------------
// DB 값 → 백업 JSON 값 변환 (날짜/시각/numeric/bigint는 정밀도 보존을 위해 문자열)
// ---------------------------------------------------------------------------

export function selectExpression(col: BackupColumn): string {
  const id = `"${col.name}"`;
  switch (col.kind) {
    case "date":
      return `to_char(${id}, 'YYYY-MM-DD') as ${id}`;
    case "timestamptz":
      return `to_char(${id} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as ${id}`;
    case "uuid":
    case "bigint":
    case "numeric":
    case "jsonb":
      return `${id}::text as ${id}`;
    case "smallint[]":
      return `array_to_json(${id})::text as ${id}`;
    default:
      return id;
  }
}

export function valueFromDb(col: BackupColumn, raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  switch (col.kind) {
    case "int":
    case "smallint":
      return Number(raw);
    case "bool":
      return Boolean(raw);
    case "jsonb":
    case "smallint[]":
      return JSON.parse(String(raw));
    default:
      // text, uuid, date, timestamptz, bigint, numeric → 문자열 그대로
      return String(raw);
  }
}

export function scopedFromClause(def: BackupTableDef): string {
  if (def.scoped) {
    return `from "${def.name}" where "owner_sub" = $1 and "stage" = $2`;
  }
  const via = def.scopeVia;
  if (!via) {
    throw new BackupError(500, "schema_error", `스코프 정보가 없는 테이블: ${def.name}`);
  }
  return `from "${def.name}" where "${via.column}" in (select "${via.refColumn}" from "${via.table}" where "owner_sub" = $1 and "stage" = $2)`;
}

// ---------------------------------------------------------------------------
// 백업 파일 봉투(format/version/tables) 검증
// ---------------------------------------------------------------------------

export type RawBackup = {
  version: number;
  schemaVersion: number | null;
  exportedAt: string | null;
  sourceOwnerSub: string | null;
  sourceStage: string | null;
  declaredCounts: Record<string, number> | null;
  tables: Map<string, Record<string, unknown>[]>;
  present: Set<string>;
};

export function parseBackupEnvelope(input: unknown): RawBackup {
  if (!isPlainObject(input)) {
    throw new BackupError(
      400,
      "invalid_backup",
      "백업 파일 형식이 올바르지 않아요. JSON 객체여야 해요.",
    );
  }
  if (input.format !== BACKUP_FORMAT) {
    throw new BackupError(
      400,
      "invalid_format",
      `totd 전체 백업 파일이 아니에요. format 값이 "${BACKUP_FORMAT}"이어야 해요.`,
    );
  }
  const version = input.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new BackupError(
      400,
      "invalid_version",
      "백업 파일 버전(version) 정보가 없거나 올바르지 않아요.",
    );
  }
  if (version > BACKUP_VERSION) {
    throw new BackupError(
      400,
      "unsupported_version",
      `더 새로운 버전(v${version})의 백업이에요. 앱을 업데이트한 뒤 복원해 주세요.`,
    );
  }
  if (version !== BACKUP_VERSION) {
    throw new BackupError(
      400,
      "unsupported_version",
      `지원하지 않는 백업 버전이에요. (v${version})`,
    );
  }

  let schemaVersion: number | null = null;
  if (input.schemaVersion !== undefined && input.schemaVersion !== null) {
    if (
      typeof input.schemaVersion !== "number" ||
      !Number.isInteger(input.schemaVersion) ||
      input.schemaVersion < 1
    ) {
      throw new BackupError(
        400,
        "invalid_schema_version",
        "백업 파일의 schemaVersion 정보가 올바르지 않아요.",
      );
    }
    if (input.schemaVersion > BACKUP_SCHEMA_VERSION) {
      throw new BackupError(
        400,
        "unsupported_schema_version",
        `더 새로운 스키마(v${input.schemaVersion})의 백업이에요. 앱을 업데이트한 뒤 복원해 주세요.`,
      );
    }
    schemaVersion = input.schemaVersion;
  }

  const rawTables = input.tables;
  if (!isPlainObject(rawTables)) {
    throw new BackupError(
      400,
      "invalid_tables",
      "백업 파일에 tables 데이터가 없어요.",
    );
  }

  const tables = new Map<string, Record<string, unknown>[]>();
  for (const [name, value] of Object.entries(rawTables)) {
    if (BACKUP_EXCLUDED_TABLE_NAMES.has(name)) {
      throw new BackupError(
        400,
        "excluded_table",
        `"${name}" 테이블은 보안·운영상 백업에 담지 않는 테이블이라 복원할 수 없어요.`,
      );
    }
    if (!BACKUP_TABLE_BY_NAME[name]) {
      throw new BackupError(
        400,
        "unknown_table",
        `백업에 알 수 없는 테이블이 들어 있어요: "${name}"`,
      );
    }
    if (!Array.isArray(value)) {
      throw new BackupError(
        400,
        "invalid_table_rows",
        `"${name}" 테이블 데이터는 행(row) 배열이어야 해요.`,
      );
    }
    value.forEach((row, idx) => {
      if (!isPlainObject(row) || !isPlainBackupObject(row)) {
        throw new BackupError(
          400,
          "invalid_row",
          `"${name}" 테이블의 ${idx + 1}번째 행이 JSON 객체가 아니에요.`,
        );
      }
    });
    tables.set(name, value as Record<string, unknown>[]);
  }
  if (tables.size === 0) {
    throw new BackupError(
      400,
      "empty_tables",
      "백업 파일에 복원할 테이블 데이터가 하나도 없어요.",
    );
  }

  let sourceOwnerSub: string | null = null;
  let sourceStage: string | null = null;
  if (isPlainObject(input.scope)) {
    if (typeof input.scope.ownerSub === "string") {
      sourceOwnerSub = input.scope.ownerSub;
    }
    if (typeof input.scope.stage === "string") {
      sourceStage = input.scope.stage;
    }
  }

  let declaredCounts: Record<string, number> | null = null;
  if (isPlainObject(input.counts)) {
    declaredCounts = {};
    for (const [name, n] of Object.entries(input.counts)) {
      if (typeof n === "number" && Number.isFinite(n)) {
        declaredCounts[name] = n;
      }
    }
  }

  return {
    version,
    schemaVersion,
    exportedAt: typeof input.exportedAt === "string" ? input.exportedAt : null,
    sourceOwnerSub,
    sourceStage,
    declaredCounts,
    tables,
    present: new Set(tables.keys()),
  };
}

// ---------------------------------------------------------------------------
// 행 검증/정규화
// ---------------------------------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;
const NUMERIC_RE = /^-?\d+(\.\d+)?$/;
const BIGINT_RE = /^-?\d+$/;

function isValidDateKey(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m! - 1 &&
    dt.getUTCDate() === d
  );
}

type ValueResult =
  | { ok: true; dbValue: unknown }
  | { ok: false; expected: string };

function validateAndNormalizeValue(
  col: BackupColumn,
  value: unknown,
): ValueResult {
  if (value === null) {
    if (!col.nullable) {
      return { ok: false, expected: `null이 아닌 ${kindLabel(col.kind)}` };
    }
    return { ok: true, dbValue: null };
  }
  switch (col.kind) {
    case "text":
      return typeof value === "string"
        ? { ok: true, dbValue: value }
        : { ok: false, expected: kindLabel(col.kind) };
    case "uuid":
      return typeof value === "string" && UUID_RE.test(value)
        ? { ok: true, dbValue: value }
        : { ok: false, expected: kindLabel(col.kind) };
    case "date":
      return typeof value === "string" && isValidDateKey(value)
        ? { ok: true, dbValue: value }
        : { ok: false, expected: kindLabel(col.kind) };
    case "timestamptz":
      return typeof value === "string" &&
        TIMESTAMP_RE.test(value) &&
        !Number.isNaN(Date.parse(value))
        ? { ok: true, dbValue: value }
        : { ok: false, expected: kindLabel(col.kind) };
    case "int":
      return typeof value === "number" &&
        Number.isInteger(value) &&
        value >= -2147483648 &&
        value <= 2147483647
        ? { ok: true, dbValue: value }
        : { ok: false, expected: kindLabel(col.kind) };
    case "smallint":
      return typeof value === "number" &&
        Number.isInteger(value) &&
        value >= -32768 &&
        value <= 32767
        ? { ok: true, dbValue: value }
        : { ok: false, expected: kindLabel(col.kind) };
    case "bigint":
      if (typeof value === "string" && BIGINT_RE.test(value)) {
        return { ok: true, dbValue: value };
      }
      if (typeof value === "number" && Number.isInteger(value)) {
        return { ok: true, dbValue: String(value) };
      }
      return { ok: false, expected: kindLabel(col.kind) };
    case "numeric":
      if (typeof value === "string" && NUMERIC_RE.test(value)) {
        return { ok: true, dbValue: value };
      }
      if (typeof value === "number" && Number.isFinite(value)) {
        return { ok: true, dbValue: String(value) };
      }
      return { ok: false, expected: kindLabel(col.kind) };
    case "bool":
      return typeof value === "boolean"
        ? { ok: true, dbValue: value }
        : { ok: false, expected: kindLabel(col.kind) };
    case "jsonb":
      return { ok: true, dbValue: JSON.stringify(value) };
    case "smallint[]":
      if (
        Array.isArray(value) &&
        value.every(
          (v) =>
            typeof v === "number" &&
            Number.isInteger(v) &&
            v >= -32768 &&
            v <= 32767,
        )
      ) {
        return { ok: true, dbValue: `{${value.join(",")}}` };
      }
      return { ok: false, expected: kindLabel(col.kind) };
  }
}

export type NormalizedRow = Record<string, unknown>;

export function normalizeRows(
  def: BackupTableDef,
  rawRows: Record<string, unknown>[],
  scope: BackupScope,
  errors: string[],
): NormalizedRow[] {
  const colNames = new Set(def.columns.map((c) => c.name));
  return rawRows.map((raw, idx) => {
    const n = idx + 1;
    for (const key of Object.keys(raw)) {
      if (!colNames.has(key)) {
        errors.push(
          `"${def.name}" 테이블 ${n}번째 행에 알 수 없는 컬럼이 있어요: "${key}"`,
        );
      }
    }
    const row: NormalizedRow = {};
    for (const col of def.columns) {
      if (!Object.prototype.hasOwnProperty.call(raw, col.name)) {
        errors.push(
          `"${def.name}" 테이블 ${n}번째 행에 컬럼 "${col.name}"이(가) 없어요.`,
        );
        continue;
      }
      let value: unknown = raw[col.name];
      // 복원 대상은 항상 현재 로그인한 계정/스테이지로 귀속 (새 DB의 새 계정 스코프로 이사)
      if (def.scoped && col.name === "owner_sub") value = scope.sub;
      if (def.scoped && col.name === "stage") value = scope.stage;
      const result = validateAndNormalizeValue(col, value);
      if (!result.ok) {
        errors.push(
          `"${def.name}" 테이블 ${n}번째 행의 "${col.name}" 값이 올바르지 않아요. (${result.expected} 필요)`,
        );
        continue;
      }
      row[col.name] = result.dbValue;
    }
    return row;
  });
}

export function pkKey(def: BackupTableDef, row: Record<string, unknown>): string {
  return JSON.stringify(def.primaryKey.map((k) => row[k] ?? null));
}

export function uniqueKey(cols: string[], row: Record<string, unknown>): string {
  return JSON.stringify(cols.map((k) => row[k] ?? null));
}
