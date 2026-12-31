/**
 * 시험일 5단계 런북 — 단계 메타·타입·TSV 파서 (서버/클라이언트 공용, DB 접근 없음)
 * 개인 데이터는 사용자의 비공개 DB에만 저장되고, 이 파일에는 예시/양식만 둔다.
 */

export type ExamRunbookPhase = "pre" | "day" | "d1" | "d2" | "result";

export const EXAM_RUNBOOK_PHASES: { id: ExamRunbookPhase; label: string }[] = [
  { id: "pre", label: "시험일 전" },
  { id: "day", label: "시험일 당일" },
  { id: "d1", label: "D+1" },
  { id: "d2", label: "D+2" },
  { id: "result", label: "점수발표일" },
];

export const EXAM_RUNBOOK_PHASE_LABEL: Record<ExamRunbookPhase, string> = {
  pre: "시험일 전",
  day: "시험일 당일",
  d1: "D+1",
  d2: "D+2",
  result: "점수발표일",
};

export type ExamRunbookItem = {
  id: string;
  programId: string;
  phase: ExamRunbookPhase;
  area: string;
  timeLabel: string;
  title: string;
  linksText: string;
  templateCopyText: string;
  note: string;
  sortOrder: number;
};

export type ExamRunbookCheck = {
  itemId: string;
  occurrenceDate: string;
  checked: boolean;
  memo: string;
  checkedAt: string | null;
};

export type ExamRunbookTsvRow = {
  phase: ExamRunbookPhase;
  area: string;
  timeLabel: string;
  title: string;
  linksText: string;
  note: string;
  templateCopyText: string;
};

export type ExamRunbookFields = {
  phase: ExamRunbookPhase;
  area: string;
  timeLabel: string;
  title: string;
  linksText: string;
  templateCopyText: string;
  note: string;
};

export const RUNBOOK_LIMITS = {
  area: 80,
  timeLabel: 80,
  title: 2000,
  linksText: 4000,
  templateCopyText: 4000,
  note: 2000,
} as const;

export const RUNBOOK_MAX_IMPORT_ROWS = 500;

export class RunbookInputError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "RunbookInputError";
  }
}

const PHASE_ALIASES: Record<string, ExamRunbookPhase> = {
  pre: "pre",
  시험일전: "pre",
  시험전: "pre",
  준비: "pre",
  사전: "pre",
  day: "day",
  시험일당일: "day",
  당일: "day",
  시험일: "day",
  dday: "day",
  "d-day": "day",
  d0: "day",
  "d+0": "day",
  d1: "d1",
  "d+1": "d1",
  "1일후": "d1",
  d2: "d2",
  "d+2": "d2",
  "2일후": "d2",
  result: "result",
  점수발표: "result",
  점수발표일: "result",
  발표: "result",
  발표일: "result",
  성적발표: "result",
  성적발표일: "result",
};

export function isExamRunbookPhase(value: unknown): value is ExamRunbookPhase {
  return (
    value === "pre" ||
    value === "day" ||
    value === "d1" ||
    value === "d2" ||
    value === "result"
  );
}

/** "시험일 전", "D+1", "pre" 등 자유 표기를 5단계 코드로 */
export function normalizeExamRunbookPhase(
  raw: unknown,
): ExamRunbookPhase | null {
  if (typeof raw !== "string") return null;
  const base = raw.trim().toLowerCase().replace(/＋/g, "+");
  if (!base) return null;
  const compact = base.replace(/\s+/g, "");
  const bare = compact.replace(/^[()[\]{}<>·•*:]+|[()[\]{}<>·•*:]+$/g, "");
  return PHASE_ALIASES[compact] ?? PHASE_ALIASES[bare] ?? null;
}

export function clampRunbookText(value: unknown, max: number): string {
  return (typeof value === "string" ? value : "").trim().slice(0, max);
}

/** 입력 필드를 정리하고 검증한다. 잘못된 단계·빈 제목은 RunbookInputError. */
export function normalizeExamRunbookFields(
  input: Partial<Record<keyof ExamRunbookFields, unknown>>,
): ExamRunbookFields {
  const phase = isExamRunbookPhase(input.phase)
    ? input.phase
    : normalizeExamRunbookPhase(input.phase);
  if (!phase) throw new RunbookInputError("invalid_phase");
  const title = clampRunbookText(input.title, RUNBOOK_LIMITS.title);
  if (!title) throw new RunbookInputError("title_required");
  return {
    phase,
    area: clampRunbookText(input.area, RUNBOOK_LIMITS.area),
    timeLabel: clampRunbookText(input.timeLabel, RUNBOOK_LIMITS.timeLabel),
    title,
    linksText: clampRunbookText(input.linksText, RUNBOOK_LIMITS.linksText),
    templateCopyText: clampRunbookText(
      input.templateCopyText,
      RUNBOOK_LIMITS.templateCopyText,
    ),
    note: clampRunbookText(input.note, RUNBOOK_LIMITS.note),
  };
}

// ---------------------------------------------------------------------------
// TSV 파서 — 스프레드시트에서 복사한 탭 구분 텍스트를 그대로 붙여넣기
// ---------------------------------------------------------------------------

type ColumnKey =
  | "phase"
  | "area"
  | "timeLabel"
  | "title"
  | "linksText"
  | "note"
  | "templateCopyText";

const POSITIONAL_ORDER: ColumnKey[] = [
  "phase",
  "area",
  "title",
  "linksText",
  "note",
  "timeLabel",
  "templateCopyText",
];

const normalizeHeader = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/[()[\]]/g, "")
    .replace(/[\s_-]+/g, "");

const HEADER_ALIASES: Record<ColumnKey, string[]> = {
  phase: ["phase", "단계", "시기", "구분", "stage", "스테이지"],
  area: ["area", "영역", "구역", "분류", "그룹", "파트"],
  timeLabel: [
    "timelabel",
    "time",
    "시간",
    "시각",
    "시간대",
    "타임",
    "시간표시",
  ],
  title: ["title", "항목", "제목", "내용", "할일", "항목명", "체크", "체크항목"],
  linksText: ["linkstext", "links", "link", "링크", "url", "링크들"],
  note: ["note", "비고", "메모", "주의", "참고", "유의", "유의사항"],
  templateCopyText: [
    "templatecopytext",
    "copytext",
    "복사",
    "복사문구",
    "문구",
    "템플릿",
    "복사텍스트",
    "복사할말",
  ],
};

const HEADER_LOOKUP: Map<string, ColumnKey> = (() => {
  const map = new Map<string, ColumnKey>();
  for (const key of Object.keys(HEADER_ALIASES) as ColumnKey[]) {
    for (const alias of HEADER_ALIASES[key]) {
      map.set(normalizeHeader(alias), key);
    }
  }
  return map;
})();

/** 따옴표("")로 감싼 여러 줄 셀까지 읽는 최소 TSV 행/열 분리기 */
function splitTsvRows(text: string): string[][] {
  const src = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === "") {
      inQuotes = true;
    } else if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function headerColumnMap(cells: string[]): Map<ColumnKey, number> | null {
  const map = new Map<ColumnKey, number>();
  for (let i = 0; i < cells.length; i++) {
    const raw = cells[i]?.trim() ?? "";
    if (!raw) continue;
    const key = HEADER_LOOKUP.get(normalizeHeader(raw));
    if (key && !map.has(key)) map.set(key, i);
  }
  if (map.size < 2) return null;
  return map;
}

export type ParseRunbookTsvResult = {
  rows: ExamRunbookTsvRow[];
  skipped: number;
};

/**
 * TSV 붙여넣기 텍스트 → 런북 항목 행.
 * - 첫 행이 머리글(단계/영역/항목/링크/비고/시간/복사문구 등)이면 열 순서는 자유.
 * - 머리글이 없으면 `단계·영역·항목·링크·비고·시간·복사문구` 순서로 읽는다.
 * - 단계 칸이 비어 있으면 같은 열의 위 단계를 이어 받고,
 *   그래도 없으면 defaultPhase를 쓴다.
 */
export function parseRunbookTsv(
  text: string,
  defaultPhase: ExamRunbookPhase | null = null,
): ParseRunbookTsvResult {
  const table = splitTsvRows(text ?? "");
  if (table.length === 0) return { rows: [], skipped: 0 };

  let colMap: Map<ColumnKey, number>;
  let startRow = 0;
  const detected = table[0] ? headerColumnMap(table[0]) : null;
  if (detected) {
    colMap = detected;
    startRow = 1;
  } else {
    colMap = new Map<ColumnKey, number>();
    POSITIONAL_ORDER.forEach((key, idx) => colMap.set(key, idx));
  }

  const getCol = (cells: string[], key: ColumnKey): string => {
    const idx = colMap.get(key);
    if (idx == null) return "";
    return (cells[idx] ?? "").trim();
  };

  const rows: ExamRunbookTsvRow[] = [];
  let skipped = 0;
  let currentPhase: ExamRunbookPhase | null = defaultPhase;

  for (let r = startRow; r < table.length; r++) {
    const cells = table[r]!;
    if (cells.every((c) => c.trim() === "")) continue;

    const nonEmpty = cells.filter((c) => c.trim() !== "");
    const phaseRaw = getCol(cells, "phase");
    let phase: ExamRunbookPhase | null = null;
    if (phaseRaw) {
      phase = normalizeExamRunbookPhase(phaseRaw);
      if (!phase) {
        // 단계만 적은 구분선 행(예: "시험일 전" 은 위에서 인식됨)이 아니면 건너뛴다
        skipped++;
        continue;
      }
      currentPhase = phase;
    } else if (nonEmpty.length === 1) {
      // 단계 칸에 값이 없는데 한 칸짜리 행이면 구분선으로 보고 건너뛴다
      skipped++;
      continue;
    } else {
      phase = currentPhase;
    }

    const resolvedPhase = phase ?? currentPhase;
    if (!resolvedPhase) {
      skipped++;
      continue;
    }

    const title = getCol(cells, "title");
    if (!title) {
      // 단계 이름만 있는 구분선 행은 건너뛰되 오류로 세지 않는다
      if (nonEmpty.length > 1) skipped++;
      continue;
    }

    const row: ExamRunbookTsvRow = {
      phase: resolvedPhase,
      area: clampRunbookText(getCol(cells, "area"), RUNBOOK_LIMITS.area),
      timeLabel: clampRunbookText(
        getCol(cells, "timeLabel"),
        RUNBOOK_LIMITS.timeLabel,
      ),
      title: clampRunbookText(title, RUNBOOK_LIMITS.title),
      linksText: clampRunbookText(
        getCol(cells, "linksText"),
        RUNBOOK_LIMITS.linksText,
      ),
      note: clampRunbookText(getCol(cells, "note"), RUNBOOK_LIMITS.note),
      templateCopyText: clampRunbookText(
        getCol(cells, "templateCopyText"),
        RUNBOOK_LIMITS.templateCopyText,
      ),
    };
    if (!row.title) {
      skipped++;
      continue;
    }
    rows.push(row);
    if (rows.length >= RUNBOOK_MAX_IMPORT_ROWS) break;
  }

  return { rows, skipped };
}
