// totd 전체 JSON 백업/복원 스키마 정의 (하드코딩 화이트리스트)
// - 테이블·컬럼 식별자는 오직 이 파일의 상수에서만 나온다. (요청 본문의 식별자를 SQL에 쓰지 않음)
// - migrations/*.sql 로 실제 생성되는 테이블을 기준으로 하며, 배열 순서가 FK 의존 순서(부모 → 자식)다.
// - 스키마를 바꾸는 마이그레이션을 추가하면 이 파일도 함께 갱신할 것.

export const BACKUP_FORMAT = "totd-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_SCHEMA_VERSION = 1;

export type BackupColumnKind =
  | "text"
  | "uuid"
  | "int"
  | "smallint"
  | "bigint"
  | "numeric"
  | "bool"
  | "date"
  | "timestamptz"
  | "jsonb"
  | "smallint[]";

export type BackupColumn = {
  name: string;
  kind: BackupColumnKind;
  /** null 허용 컬럼 (JSON에서 null 가능) */
  nullable?: boolean;
};

export type BackupForeignKey = {
  column: string;
  table: string;
  refColumn: string;
};

export type BackupTableDef = {
  name: string;
  /** 설정 화면 미리보기용 한국어 이름 */
  label: string;
  columns: BackupColumn[];
  primaryKey: string[];
  /**
   * true면 owner_sub/stage 컬럼으로 본인 데이터 스코프가 정해진다.
   * false면 부모 테이블 소유권을 따라간다(scopeVia).
   */
  scoped: boolean;
  /** scoped=false인 조인 테이블의 소유권 판정 경로 */
  scopeVia?: { column: string; table: string; refColumn: string };
  foreignKeys?: BackupForeignKey[];
  /** PK 외 UNIQUE 제약(또는 UNIQUE 인덱스) — merge 복원 시 충돌 검사용 */
  uniqueKeys?: string[][];
};

const c = (
  name: string,
  kind: BackupColumnKind,
  nullable = false,
): BackupColumn => (nullable ? { name, kind, nullable: true } : { name, kind });

/**
 * 백업에 포함되는 사용자 도메인 테이블 (FK 부모 → 자식 순서).
 * 모두 owner_sub + stage 로 계정·스테이지가 분리된다.
 */
export const BACKUP_TABLES: BackupTableDef[] = [
  {
    name: "day_logs",
    label: "날짜별 출퇴근·루틴 기록",
    primaryKey: ["owner_sub", "stage", "day"],
    scoped: true,
    columns: [
      c("owner_sub", "text"),
      c("stage", "text"),
      c("day", "date"),
      c("clock_in_at", "timestamptz", true),
      c("clock_in_message", "text", true),
      c("clock_out_at", "timestamptz", true),
      c("clock_out_message", "text", true),
      c("clock_out_summary", "text", true),
      c("learned", "text"),
      c("work_form", "text"),
      c("leave_slot", "text", true),
      c("work_note", "text"),
      c("routine_checks", "jsonb"),
      c("checklist", "jsonb"),
      c("plan_meal_skipped", "bool"),
      c("plan_board", "jsonb", true),
      c("plan_run_prompted", "bool"),
      c("plan_run_declined", "bool"),
    ],
  },
  {
    name: "tasks",
    label: "할 일",
    primaryKey: ["id"],
    scoped: true,
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("day", "date"),
      c("title", "text"),
      c("time", "text"),
      c("status", "text"),
      c("created_at", "timestamptz"),
      c("category", "text"),
      c("due_date", "date", true),
      c("sort_order", "int"),
      c("scheduled_date", "date", true),
      c("scheduled_time", "text"),
      c("pinned", "bool"),
      c("priority", "text"),
      c("scheduled_end_time", "text"),
      c("link_memo", "text"),
      c("label_id", "uuid", true),
      c("exam_program_id", "uuid", true),
      c("exam_occurrence_date", "date", true),
      c("exam_template_id", "uuid", true),
      c("workflow_stage_id", "uuid", true),
      c("exam_step_index", "int"),
      c("list_rank", "int", true),
      c("plan_blocks", "numeric", true),
      c("plan_start_time", "text", true),
      c("plan_lane_index", "smallint", true),
    ],
  },
  {
    name: "salary_settings",
    label: "급여 설정",
    primaryKey: ["owner_sub", "stage"],
    scoped: true,
    columns: [
      c("owner_sub", "text"),
      c("stage", "text"),
      c("annual_salary", "numeric"),
      c("work_hours_per_day", "numeric"),
      c("work_days_per_month", "numeric"),
      c("tax_rate", "numeric"),
      c("payday", "int"),
      c("updated_at", "timestamptz"),
    ],
  },
  {
    name: "calendar_events",
    label: "캘린더 일정",
    primaryKey: ["id"],
    scoped: true,
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("day", "date"),
      c("kind", "text"),
      c("title", "text"),
      c("created_at", "timestamptz"),
      c("source_day", "date", true),
      c("start_time", "text"),
      c("leave_slot", "text", true),
    ],
  },
  {
    name: "leave_settings",
    label: "연차 설정",
    primaryKey: ["owner_sub", "stage"],
    scoped: true,
    columns: [
      c("owner_sub", "text"),
      c("stage", "text"),
      c("annual_balance", "numeric"),
      c("sub_full", "numeric"),
      c("sub_half", "numeric"),
      c("sub_quarter", "numeric"),
      c("updated_at", "timestamptz"),
    ],
  },
  {
    name: "learnings",
    label: "배운 것 메모",
    primaryKey: ["id"],
    scoped: true,
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("day", "date"),
      c("body", "text"),
      c("tip", "text"),
      c("created_at", "timestamptz"),
    ],
  },
  {
    name: "ledger_entries",
    label: "가계부 내역",
    primaryKey: ["id"],
    scoped: true,
    columns: [
      c("id", "text"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("entry_date", "date"),
      c("kind", "text"),
      c("category", "text"),
      c("payment", "text"),
      c("amount", "int"),
      c("title", "text"),
      c("place", "text"),
      c("rating", "smallint", true),
      c("review", "text"),
      c("created_at", "timestamptz"),
      c("photo_url", "text"),
    ],
  },
  {
    name: "ledger_budgets",
    label: "가계부 월 예산",
    primaryKey: ["owner_sub", "stage", "month_key"],
    scoped: true,
    columns: [
      c("owner_sub", "text"),
      c("stage", "text"),
      c("month_key", "text"),
      c("monthly_limit", "int"),
      c("updated_at", "timestamptz"),
    ],
  },
  {
    name: "checklist_templates",
    label: "체크리스트 템플릿",
    primaryKey: ["id"],
    scoped: true,
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("label", "text"),
      c("start_time", "text"),
      c("end_time", "text"),
      c("created_at", "timestamptz"),
      c("task_title", "text"),
      c("ask_time", "bool"),
    ],
  },
  {
    name: "checklist_template_meta",
    label: "체크리스트 기본 시드 상태",
    primaryKey: ["owner_sub", "stage"],
    scoped: true,
    columns: [
      c("owner_sub", "text"),
      c("stage", "text"),
      c("seeded", "bool"),
    ],
  },
  {
    name: "recurring_tasks",
    label: "반복 할 일 규칙",
    primaryKey: ["id"],
    scoped: true,
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("title", "text"),
      c("cadence", "text"),
      c("weekdays", "smallint[]"),
      c("start_time", "text"),
      c("end_time", "text"),
      c("enabled", "bool"),
      c("created_day", "date"),
      c("created_at", "timestamptz"),
      c("month_days", "smallint[]"),
    ],
  },
  {
    name: "sticky_notes",
    label: "스티키 노트",
    primaryKey: ["owner_sub", "stage"],
    scoped: true,
    columns: [
      c("owner_sub", "text"),
      c("stage", "text"),
      c("content", "text"),
      c("updated_at", "timestamptz"),
    ],
  },
  {
    name: "task_labels",
    label: "할 일 카테고리 라벨",
    primaryKey: ["id"],
    scoped: true,
    uniqueKeys: [["owner_sub", "stage", "name"]],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("name", "text"),
      c("color", "text"),
      c("sort_order", "int"),
      c("created_at", "timestamptz"),
    ],
  },
  {
    name: "auto_task_label_prefs",
    label: "자동 라벨 기본값",
    primaryKey: ["owner_sub", "stage"],
    scoped: true,
    columns: [
      c("owner_sub", "text"),
      c("stage", "text"),
      c("optalk_label_id", "uuid", true),
      c("channel_label_id", "uuid", true),
      c("feedback_label_id", "uuid", true),
      c("updated_at", "timestamptz"),
    ],
  },
  {
    name: "auto_task_label_rules",
    label: "자동 라벨 규칙",
    primaryKey: ["id"],
    scoped: true,
    uniqueKeys: [["owner_sub", "stage", "task_title"]],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("task_title", "text"),
      c("label_id", "uuid", true),
      c("sort_order", "int"),
    ],
  },
  {
    name: "task_label_color_themes",
    label: "카테고리 색 테마",
    primaryKey: ["id"],
    scoped: true,
    uniqueKeys: [["owner_sub", "stage", "name"]],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("name", "text"),
      c("colors", "jsonb"),
      c("created_at", "timestamptz"),
    ],
  },
  {
    name: "exam_programs",
    label: "시험 프로그램",
    primaryKey: ["id"],
    scoped: true,
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("name", "text"),
      c("interval_weeks", "int"),
      c("anchor_date", "date"),
      c("created_at", "timestamptz"),
      c("exam_day_checklist", "jsonb"),
    ],
  },
  {
    name: "exam_workflow_stages",
    label: "시험 워크플로 단계",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [{ column: "program_id", table: "exam_programs", refColumn: "id" }],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("program_id", "uuid"),
      c("name", "text"),
      c("sort_order", "int"),
    ],
  },
  {
    name: "exam_task_templates",
    label: "시험 할 일 템플릿",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [{ column: "program_id", table: "exam_programs", refColumn: "id" }],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("program_id", "uuid"),
      c("title", "text"),
      c("days_before_exam", "int", true),
      c("label_id", "uuid", true),
    ],
  },
  {
    name: "exam_stage_pools",
    label: "시험 단계 풀",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [{ column: "program_id", table: "exam_programs", refColumn: "id" }],
    uniqueKeys: [["program_id", "pool_code"]],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("program_id", "uuid"),
      c("pool_code", "text"),
    ],
  },
  {
    name: "exam_stage_chips",
    label: "시험 단계 칩",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [{ column: "pool_id", table: "exam_stage_pools", refColumn: "id" }],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("pool_id", "uuid"),
      c("name", "text"),
      c("sort_order", "int"),
    ],
  },
  {
    name: "exam_template_steps",
    label: "시험 템플릿 단계 구성",
    primaryKey: ["template_id", "sort_order"],
    scoped: false,
    scopeVia: {
      column: "template_id",
      table: "exam_task_templates",
      refColumn: "id",
    },
    foreignKeys: [
      { column: "template_id", table: "exam_task_templates", refColumn: "id" },
      { column: "chip_id", table: "exam_stage_chips", refColumn: "id" },
    ],
    columns: [
      c("template_id", "uuid"),
      c("chip_id", "uuid"),
      c("sort_order", "int"),
    ],
  },
  {
    name: "recurring_task_materialized",
    label: "반복 할 일 생성 기록",
    primaryKey: ["rule_id", "day"],
    scoped: true,
    foreignKeys: [{ column: "rule_id", table: "recurring_tasks", refColumn: "id" }],
    columns: [
      c("rule_id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("day", "date"),
    ],
  },
  {
    name: "exam_task_status_events",
    label: "시험 할 일 상태 이력",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [
      { column: "task_id", table: "tasks", refColumn: "id" },
      { column: "chip_id", table: "exam_stage_chips", refColumn: "id" },
    ],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("task_id", "uuid"),
      c("chip_id", "uuid"),
      c("source", "text"),
      c("sort_order", "bigint"),
      c("recorded_at", "timestamptz"),
    ],
  },
  {
    name: "task_memo_events",
    label: "할 일 메모 이력",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [{ column: "task_id", table: "tasks", refColumn: "id" }],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("task_id", "uuid"),
      c("body", "text"),
      c("sort_order", "bigint"),
      c("recorded_at", "timestamptz"),
    ],
  },
  {
    name: "exam_runbook_items",
    label: "시험일 런북 항목",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [{ column: "program_id", table: "exam_programs", refColumn: "id" }],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("program_id", "uuid"),
      c("phase", "text"),
      c("area", "text"),
      c("time_label", "text"),
      c("title", "text"),
      c("links_text", "text"),
      c("template_copy_text", "text"),
      c("note", "text"),
      c("sort_order", "int"),
      c("created_at", "timestamptz"),
      c("updated_at", "timestamptz"),
    ],
  },
  {
    name: "exam_runbook_checks",
    label: "시험일 런북 회차별 체크",
    primaryKey: ["id"],
    scoped: true,
    foreignKeys: [
      { column: "program_id", table: "exam_programs", refColumn: "id" },
      { column: "item_id", table: "exam_runbook_items", refColumn: "id" },
    ],
    uniqueKeys: [["owner_sub", "stage", "item_id", "occurrence_date"]],
    columns: [
      c("id", "uuid"),
      c("owner_sub", "text"),
      c("stage", "text"),
      c("program_id", "uuid"),
      c("occurrence_date", "date"),
      c("item_id", "uuid"),
      c("checked", "bool"),
      c("memo", "text"),
      c("checked_at", "timestamptz", true),
      c("updated_at", "timestamptz"),
    ],
  },
];

export const BACKUP_TABLE_BY_NAME: Record<string, BackupTableDef> =
  Object.fromEntries(BACKUP_TABLES.map((t) => [t.name, t]));

export const BACKUP_INCLUDED_TABLE_NAMES: string[] = BACKUP_TABLES.map(
  (t) => t.name,
);

/**
 * 백업에서 제외하는 테이블과 이유.
 * 보안 자격 증명(비밀번호/PIN 해시·salt)과 임시 보안 데이터, 운영 시스템 데이터는
 * 파일에 담지 않는다. 세션은 DB 테이블이 아니라 서명된 쿠키라 애초에 백업 대상이 아니다.
 */
export const BACKUP_EXCLUDED_TABLES: { name: string; reason: string }[] = [
  {
    name: "accounts",
    reason:
      "로그인 계정·비밀번호 해시·salt·세션 버전 (보안 자격 증명 — 새 환경에서 다시 가입·로그인)",
  },
  {
    name: "app_pin",
    reason: "앱 잠금 PIN 해시·salt (보안 자격 증명 — 새 환경에서 다시 설정)",
  },
  {
    name: "auth_rate_limits",
    reason: "로그인 시도 제한용 임시 데이터 (이전 불필요)",
  },
  {
    name: "admin_alerts",
    reason: "관리자 운영 알림 기록 (계정 승인·보안 이벤트 — 시스템 운영 데이터)",
  },
  {
    name: "schema_migrations",
    reason: "스키마 마이그레이션 이력 (새 DB에서 자동 생성)",
  },
];

export const BACKUP_EXCLUDED_TABLE_NAMES = new Set(
  BACKUP_EXCLUDED_TABLES.map((t) => t.name),
);

/** DB 컬럼 타입 캐스트 (하드코딩된 kind → SQL 타입) */
export function sqlCast(kind: BackupColumnKind): string {
  switch (kind) {
    case "text":
      return "text";
    case "uuid":
      return "uuid";
    case "int":
      return "integer";
    case "smallint":
      return "smallint";
    case "bigint":
      return "bigint";
    case "numeric":
      return "numeric";
    case "bool":
      return "boolean";
    case "date":
      return "date";
    case "timestamptz":
      return "timestamptz";
    case "jsonb":
      return "jsonb";
    case "smallint[]":
      return "smallint[]";
  }
}

/** 백업 파일 안에서 값이 가져야 하는 JSON 타입 설명 */
export function kindLabel(kind: BackupColumnKind): string {
  switch (kind) {
    case "text":
      return "문자열";
    case "uuid":
      return "UUID 문자열";
    case "int":
    case "smallint":
      return "정수";
    case "bigint":
      return "정수 문자열";
    case "numeric":
      return "숫자 문자열";
    case "bool":
      return "true/false";
    case "date":
      return "YYYY-MM-DD 날짜 문자열";
    case "timestamptz":
      return "ISO 8601 시각 문자열";
    case "jsonb":
      return "JSON 값";
    case "smallint[]":
      return "정수 배열";
  }
}
