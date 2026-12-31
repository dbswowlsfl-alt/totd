import {
  isFridayKst,
  isWeekendKst,
  shiftDateKey,
  shortWeekdayLabel,
  weekdayKst,
} from "@/lib/schedule";
import {
  EVENT_KIND_LABEL,
  type CalendarEventKind,
  type LeaveSlot,
} from "@/lib/types";

/**
 * 월간 근무표 PDF(인트라넷 공지 출력본)에서 "내 이름"의 근무·휴무와 공지일을 뽑는 파서.
 *
 * - pdfjs 등으로 뽑은 텍스트 아이템(위치 포함)을 입력으로 받는다 (순수 함수).
 * - 개인 이름·회사명은 코드에 넣지 않으며, 이름은 인자로만 받는다.
 * - 표 구조: 왼쪽에 주말 근무(일근/야근/시험일 등) 서브표, 오른쪽에 요일별
 *   [평일 야근 / 대체휴무 / 연차·반차·반반차 / 야출] 행.
 */

export type PdfTextItem = {
  str: string;
  /** 왼쪽 기준 x (pt) */
  x: number;
  /** 페이지 위쪽 기준 y (pt, 아래로 갈수록 증가) */
  y: number;
  width: number;
  height: number;
  /** 1부터 시작하는 페이지 번호 */
  page: number;
  /** 페이지 가로 길이 (오른쪽 열이 잘렸는지 판단) */
  pageWidth?: number;
};

export type ParsedScheduleShift = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  kind: CalendarEventKind;
  /** 화면에는 "12.21 (월) · 대체휴무" 같은 라벨로 쓴다 */
  label: string;
  /** 원문 세부 내용 (예: 지텔프 시험일 (17~21)) */
  detail: string;
  leaveSlot: LeaveSlot | null;
  /** 금요일 야근 → 4H 대체반차 대상 */
  fridayNightHalf: boolean;
  /** 표의 요일 칸에서 읽었는지, 주말 서브표·댓글에서 읽었는지 */
  source: "cell" | "weekend" | "comment";
  /** 대체휴무·대체반차·대체반반차의 원근무일 (댓글에서 연결) */
  sourceDay: string | null;
};

export type ParsedScheduleNoticeKind = "exam" | "scoreRelease" | "holiday" | "event";

export type ParsedScheduleNotice = {
  id: string;
  date: string;
  kind: ParsedScheduleNoticeKind;
  /** 달력에 넣을 제목 (예: 토익점수발표일) */
  title: string;
  /** 화면 표시용 라벨 */
  label: string;
};

export type ParsedSchedule = {
  year: number;
  /** 1–12 */
  month: number;
  monthLabel: string;
  shifts: ParsedScheduleShift[];
  notices: ParsedScheduleNotice[];
  warnings: string[];
  /** 매칭에 쓴 이름 (정규화 전 원문) */
  name: string;
};

export type ScheduleApplyRow = {
  id: string;
  date: string;
  kind: CalendarEventKind;
  title: string;
  leaveSlot: LeaveSlot | null;
  /** 체크리스트에 보여줄 라벨 */
  label: string;
  category: "shift" | "notice";
};

type Token = {
  text: string;
  x0: number;
  x1: number;
  xc: number;
  y: number;
  page: number;
  pageWidth?: number;
};

const WEEKDAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"] as const;
const LINE_TOLERANCE = 1.5;
const MERGE_GAP = 1.5;
const SPACE_GAP = 1.5;

type RowKind = "weekdayNight" | "compOff" | "leave" | "nightOut";

const SHIFT_SORT_ORDER: Partial<Record<CalendarEventKind, number>> = {
  work_exam: 0,
  work_night: 1,
  work_night_out: 2,
  work_day: 3,
  substitute_holiday: 4,
  substitute_half: 5,
  substitute_quarter: 6,
  annual_leave: 7,
  half_day: 8,
  quarter_day: 9,
};

const NOTICE_SORT_ORDER: Record<ParsedScheduleNoticeKind, number> = {
  exam: 0,
  scoreRelease: 1,
  holiday: 2,
  event: 3,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizeName(name: string): string {
  return (name ?? "").replace(/\s+/g, "");
}

function shiftLabel(
  kind: CalendarEventKind,
  date: string,
  detail: string,
  leaveSlot: LeaveSlot | null,
): string {
  const slot = leaveSlot === "am" ? "오전" : leaveSlot === "pm" ? "오후" : "";
  switch (kind) {
    case "work_day":
      return isWeekendKst(date) ? "일근 (주말·재택)" : "일근";
    case "work_night":
      if (isFridayKst(date)) return "금 야근 (4H 대체반차)";
      return isWeekendKst(date) ? "야근 (주말)" : "야근";
    case "work_night_out":
      return "야출";
    case "work_exam":
      return detail ? `시험일 · ${detail}` : "시험일";
    case "substitute_holiday":
      return "대체휴무";
    case "substitute_half":
      return slot ? `대체반차 (${slot})` : "대체반차";
    case "substitute_quarter":
      return slot ? `대체반반차 (${slot})` : "대체반반차";
    case "annual_leave":
      return "연차";
    case "half_day":
      return slot ? `반차 (${slot})` : "반차";
    case "quarter_day":
      return slot ? `반반차 (${slot})` : "반반차";
    default:
      return EVENT_KIND_LABEL[kind] ?? "일정";
  }
}

function shortDateLabel(dateKey: string): string {
  return `${Number(dateKey.slice(5, 7))}.${dateKey.slice(8, 10)} (${shortWeekdayLabel(dateKey).slice(0, 1)})`;
}

/* ───────────────────────── 1. 토큰화 ───────────────────────── */

function tokenize(items: PdfTextItem[]): Token[] {
  const byPage = new Map<number, PdfTextItem[]>();
  for (const item of items) {
    const str = (item.str ?? "").replace(/\u00a0/g, " ");
    if (!str) continue;
    if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) continue;
    const list = byPage.get(item.page) ?? [];
    list.push({ ...item, str });
    byPage.set(item.page, list);
  }
  const tokens: Token[] = [];
  const pages = [...byPage.keys()].sort((a, b) => a - b);
  for (const page of pages) {
    const list = byPage.get(page)!;
    const sorted = [...list].sort((a, b) => a.y - b.y || a.x - b.x);
    const lines: { y: number; items: PdfTextItem[] }[] = [];
    for (const it of sorted) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(it.y - last.y) <= LINE_TOLERANCE) {
        last.items.push(it);
      } else {
        lines.push({ y: it.y, items: [it] });
      }
    }
    for (const line of lines) {
      const its = line.items.sort((a, b) => a.x - b.x);
      let cur: Token | null = null;
      let prevEnd = 0;
      for (const it of its) {
        if (it.str.trim() === "") {
          if (cur) {
            tokens.push(cur);
            cur = null;
          }
          prevEnd = Math.max(prevEnd, it.x + it.width);
          continue;
        }
        const startsNew = !cur || it.x - prevEnd > MERGE_GAP;
        if (startsNew) {
          if (cur) tokens.push(cur);
          cur = {
            text: it.str,
            x0: it.x,
            x1: it.x + it.width,
            xc: it.x + it.width / 2,
            y: it.y,
            page,
            pageWidth: it.pageWidth,
          };
        } else if (cur) {
          cur.text += it.str;
          cur.x1 = Math.max(cur.x1, it.x + it.width);
          cur.xc = (cur.x0 + cur.x1) / 2;
        }
        prevEnd = Math.max(prevEnd, it.x + it.width);
      }
      if (cur) tokens.push(cur);
    }
  }
  tokens.sort(
    (a, b) => a.page - b.page || a.y - b.y || a.x0 - b.x0,
  );
  return tokens;
}

/** 같은 줄 토큰들을 x 순서대로 이어 붙인 텍스트 (간격이 있으면 공백) */
function joinTokens(tokens: Token[]): string {
  const sorted = [...tokens].sort((a, b) => a.x0 - b.x0);
  let out = "";
  let prev: Token | null = null;
  for (const t of sorted) {
    if (prev) {
      const gap = t.x0 - prev.x1;
      if (gap > SPACE_GAP) out += " ";
    }
    out += t.text;
    prev = t;
  }
  return out.replace(/\s+/g, " ").trim();
}

type TextLine = { page: number; y: number; tokens: Token[]; text: string };

function buildLines(tokens: Token[], tolerance = 2): TextLine[] {
  const lines: TextLine[] = [];
  let current: Token[] = [];
  let refY = 0;
  let refPage = -1;
  const flush = () => {
    if (current.length === 0) return;
    lines.push({
      page: refPage,
      y: refY,
      tokens: current,
      text: joinTokens(current),
    });
    current = [];
  };
  for (const t of tokens) {
    if (t.page !== refPage || Math.abs(t.y - refY) > tolerance) {
      flush();
      refPage = t.page;
      refY = t.y;
    }
    current.push(t);
  }
  flush();
  return lines;
}

/* ───────────────────── 2. 연·월 감지 ───────────────────── */

function detectMonthAndYear(
  tokens: Token[],
  now: { year: number; month: number },
): { year: number; month: number } | null {
  const lines = buildLines(tokens);
  let month: number | null = null;
  for (const line of lines) {
    const m = /(\d{1,2})\s*월\s*근무표/.exec(line.text);
    if (!m) continue;
    const n = Number(m[1]);
    if (n >= 1 && n <= 12) {
      month = n;
      break;
    }
  }
  if (month == null) return null;

  // 기준 날짜: 게시일(2026.11.18) 우선, 없으면 출력일(26. 12. 31.) 사용
  let ref: { year: number; month: number } | null = null;
  for (const line of lines) {
    const m = /(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/.exec(line.text);
    if (!m) continue;
    const mm = Number(m[2]);
    if (mm < 1 || mm > 12) continue;
    ref = { year: Number(m[1]), month: mm };
    break;
  }
  if (!ref) {
    for (const line of lines) {
      const m = /(?:^|\D)(\d{2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\./.exec(
        line.text,
      );
      if (!m) continue;
      const mm = Number(m[2]);
      if (mm < 1 || mm > 12) continue;
      ref = { year: 2000 + Number(m[1]), month: mm };
      break;
    }
  }
  if (!ref) ref = now;
  const year = ref.year + (month < ref.month ? 1 : 0);
  return { year, month };
}

/* ───────────────────── 3. 표 구조 찾기 ───────────────────── */

type TableHeader = {
  page: number;
  c0: number;
  step: number;
  weekdayHeaderMaxY: number;
  labelX0: number;
  labelX1: number;
};

function findTableHeader(tokens: Token[]): TableHeader | null {
  for (const cand of tokens) {
    if (cand.text.trim() !== "구분") continue;
    const weekdayTokens = tokens.filter(
      (o) =>
        o.page === cand.page &&
        Math.abs(o.y - cand.y) <= 28 &&
        o.x0 > cand.x1 &&
        (WEEKDAY_NAMES as readonly string[]).includes(o.text.trim()),
    );
    if (weekdayTokens.length < 2) continue;
    const pts = weekdayTokens.map((o) => ({
      k: (WEEKDAY_NAMES as readonly string[]).indexOf(o.text.trim()),
      c: o.xc,
    }));
    const n = pts.length;
    const meanK = pts.reduce((s, p) => s + p.k, 0) / n;
    const meanC = pts.reduce((s, p) => s + p.c, 0) / n;
    let num = 0;
    let den = 0;
    for (const p of pts) {
      num += (p.k - meanK) * (p.c - meanC);
      den += (p.k - meanK) ** 2;
    }
    if (den === 0) continue;
    const step = num / den;
    if (!(step > 20)) continue;
    const c0 = meanC - step * meanK;
    return {
      page: cand.page,
      c0,
      step,
      weekdayHeaderMaxY: Math.max(cand.y, ...weekdayTokens.map((o) => o.y)),
      labelX0: c0 - step * 1.36,
      labelX1: c0 - step * 0.46,
    };
  }
  return null;
}

type LabelRow = { kind: RowKind; y: number; page: number };

function classifyLabelText(text: string): RowKind | null {
  const norm = text.replace(/\s+/g, "");
  if (norm === "평일야근") return "weekdayNight";
  if (norm === "대체휴무") return "compOff";
  if (norm.startsWith("연차") && norm.includes("반차")) return "leave";
  if (norm === "야출") return "nightOut";
  return null;
}

function findLabelRows(tokens: Token[], header: TableHeader): LabelRow[] {
  const labelTokens = tokens.filter(
    (t) => t.xc >= header.labelX0 && t.xc <= header.labelX1,
  );
  const lines = buildLines(labelTokens, 2);
  const rows: LabelRow[] = [];
  for (const line of lines) {
    const kind = classifyLabelText(line.text);
    if (!kind) continue;
    rows.push({ kind, y: line.y, page: line.page });
  }
  return rows;
}

type Block = {
  page: number;
  start: number;
  end: number;
  rows: LabelRow[];
};

function buildBlocks(rows: LabelRow[], header: TableHeader): Block[] {
  const starts = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.kind === "weekdayNight");
  const blocks: Block[] = [];
  starts.forEach(({ r: startRow }, idx) => {
    const nextStart = starts[idx + 1]?.r ?? null;
    const blockRows = rows.filter(
      (row) =>
        row.page === startRow.page &&
        row.y >= startRow.y - 0.5 &&
        (nextStart && nextStart.page === startRow.page
          ? row.y < nextStart.y - 0.5
          : true),
    );
    const nightOut = [...blockRows].reverse().find((r) => r.kind === "nightOut");
    const prev = blocks[blocks.length - 1];
    let start: number;
    if (prev && prev.page === startRow.page) {
      start = prev.end;
    } else if (startRow.page === header.page) {
      start = header.weekdayHeaderMaxY + 4;
    } else {
      start = Math.max(0, startRow.y - 40);
    }
    const end = nightOut ? nightOut.y + 6 : (nextStart && nextStart.page === startRow.page ? nextStart.y - 4 : startRow.y + 90);
    blocks.push({ page: startRow.page, start, end, rows: blockRows });
  });
  return blocks;
}

/* ───────────────────── 4. 날짜 계산 ───────────────────── */

function monthFirst(year: number, month: number): string {
  return `${year}-${pad2(month)}-01`;
}

function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

function blockMondayFromHeader(
  headerTokens: Token[],
  header: TableHeader,
  year: number,
  month: number,
): string | null {
  const firstOfMonth = monthFirst(year, month);
  const next = addMonths(year, month, 1);
  const firstOfNext = monthFirst(next.year, next.month);
  const prev = addMonths(year, month, -1);
  const firstOfPrev = monthFirst(prev.year, prev.month);

  for (const t of headerTokens) {
    const m = /^(\d{1,2})일$/.exec(t.text.trim());
    if (!m) continue;
    const n = Number(m[1]);
    if (n < 1 || n > 31) continue;
    const k = Math.round((t.xc - header.c0) / header.step);
    if (k < 0 || k > 6) continue;
    for (const base of [firstOfMonth, firstOfNext, firstOfPrev]) {
      const monday = shiftDateKey(base, n - 1 - k);
      if (weekdayKst(monday) === 1) return monday;
    }
  }
  return null;
}

function mondayOfWeekOf(dateKey: string): string {
  const w = weekdayKst(dateKey); // 0=Sun … 6=Sat
  const offset = (w + 6) % 7; // Monday = 0
  return shiftDateKey(dateKey, -offset);
}

/* ───────────────────── 5. 셀 텍스트 파싱 ───────────────────── */

type ParsedCellEntry = {
  name: string;
  qualifier: string;
};

function splitCellEntries(cellText: string): ParsedCellEntry[] {
  const cleaned = cellText.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/[\/,、\u3000]+|\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: ParsedCellEntry[] = [];
  for (const part of parts) {
    if (part === "　" || part === "-") continue;
    const m = /^(.+?)\s*[\(（]([^\)）]+)[\)）]$/.exec(part);
    if (m) {
      out.push({ name: m[1]!.trim(), qualifier: m[2]!.trim() });
    } else {
      out.push({ name: part, qualifier: "" });
    }
  }
  return out;
}

function leaveKindFromQualifier(
  rowKind: RowKind,
  qualifier: string,
): { kind: CalendarEventKind; leaveSlot: LeaveSlot | null } {
  const q = qualifier.replace(/\s+/g, "");
  const slot: LeaveSlot | null = q.includes("오전")
    ? "am"
    : q.includes("오후")
      ? "pm"
      : null;
  if (rowKind === "compOff") {
    if (q.includes("반반")) return { kind: "substitute_quarter", leaveSlot: slot };
    if (q.includes("반차")) return { kind: "substitute_half", leaveSlot: slot };
    if (slot) return { kind: "substitute_half", leaveSlot: slot };
    return { kind: "substitute_holiday", leaveSlot: null };
  }
  // leave row: 연차 / 반차 / 반반차
  if (q.includes("반반")) return { kind: "quarter_day", leaveSlot: slot };
  if (q.includes("반차")) return { kind: "half_day", leaveSlot: slot };
  if (slot) return { kind: "half_day", leaveSlot: slot };
  return { kind: "annual_leave", leaveSlot: null };
}

/* ───────────────────── 6. 댓글(신청 내역) 파싱 ───────────────────── */

type CommentLeave = {
  applyDate: string;
  sourceDate: string | null;
  kind: CalendarEventKind;
  leaveSlot: LeaveSlot | null;
};

type CommentParse = {
  leaves: CommentLeave[];
  /** 근무일 연결 (신청일 → 원근무일) */
  sourceByApply: Map<string, string>;
};

function dateFromMonthDay(
  year: number,
  month: number,
  mm: number,
  dd: number,
): string | null {
  if (dd < 1 || dd > 31) return null;
  if (mm === month) return `${year}-${pad2(mm)}-${pad2(dd)}`;
  if (mm === month - 1 || (month === 1 && mm === 12)) {
    const prev = addMonths(year, month, -1);
    return `${prev.year}-${pad2(mm)}-${pad2(dd)}`;
  }
  if (mm === month + 1 || (month === 12 && mm === 1)) {
    const next = addMonths(year, month, 1);
    return `${next.year}-${pad2(mm)}-${pad2(dd)}`;
  }
  return null;
}

const COMMENT_AUTHOR_RE =
  /^(.+?)\s*20\d{2}\/\d{1,2}\/\d{1,2}\s*\d{1,2}:\d{2}\s*\[답쪽\]/;

function parseUserComments(
  tokens: Token[],
  targetName: string,
  year: number,
  month: number,
): CommentParse {
  const lines = buildLines(tokens, 2);
  const want = normalizeName(targetName);
  const bodies: string[][] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    const m = COMMENT_AUTHOR_RE.exec(line.text);
    if (m) {
      const author = normalizeName(m[1]!);
      const isMe =
        author === want || author.replace(/[a-zA-Z]+$/, "") === want;
      if (current) bodies.push(current);
      current = isMe ? [] : null;
      continue;
    }
    if (!current) continue;
    // 페이지 머리글·바닥글은 건너뛴다
    if (
      /^26\.\s*\d{1,2}\.\s*\d{1,2}\./.test(line.text) ||
      line.text.includes("::") ||
      line.text.includes("https://") ||
      /^\d+\/\d+$/.test(line.text.trim()) ||
      line.text === "윗글 | 아랫글"
    ) {
      continue;
    }
    current.push(line.text);
  }
  if (current) bodies.push(current);

  const leaves: CommentLeave[] = [];
  const sourceByApply = new Map<string, string>();

  for (const body of bodies) {
    let pendingSource: string | null = null;
    for (const raw of body) {
      const line = raw.replace(/\s+/g, " ").trim();
      const workMatch = /근무일\s*:\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(line);
      if (workMatch) {
        pendingSource = dateFromMonthDay(
          year,
          month,
          Number(workMatch[1]),
          Number(workMatch[2]),
        );
        continue;
      }
      const subMatch =
        /(대체\s*반반차|대체\s*반차|대체\s*휴무)\s*신청일\s*:\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일(.*)$/.exec(
          line,
        );
      if (subMatch) {
        const label = subMatch[1]!.replace(/\s+/g, "");
        const applyDate = dateFromMonthDay(
          year,
          month,
          Number(subMatch[2]),
          Number(subMatch[3]),
        );
        const rest = subMatch[4] ?? "";
        const leaveSlot: LeaveSlot | null = rest.includes("오전")
          ? "am"
          : rest.includes("오후")
            ? "pm"
            : null;
        const kind: CalendarEventKind =
          label === "대체반반차"
            ? "substitute_quarter"
            : label === "대체반차"
              ? "substitute_half"
              : "substitute_holiday";
        if (applyDate) {
          leaves.push({
            applyDate,
            sourceDate: pendingSource,
            kind,
            leaveSlot,
          });
          if (pendingSource) sourceByApply.set(applyDate, pendingSource);
        }
        pendingSource = null;
        continue;
      }
      const annualMatch =
        /연차\s*신청일\s*:\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(line);
      if (annualMatch) {
        const applyDate = dateFromMonthDay(
          year,
          month,
          Number(annualMatch[1]),
          Number(annualMatch[2]),
        );
        if (applyDate) {
          leaves.push({
            applyDate,
            sourceDate: null,
            kind: "annual_leave",
            leaveSlot: null,
          });
        }
        pendingSource = null;
      }
    }
  }
  return { leaves, sourceByApply };
}

/* ───────────────────── 7. 메인 파서 ───────────────────── */

function classifyNoticeText(
  text: string,
): { kind: ParsedScheduleNoticeKind; title: string } | null {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  if (cleaned.includes("점수발표")) {
    return { kind: "scoreRelease", title: cleaned };
  }
  if (cleaned.includes("시험일")) {
    return { kind: "exam", title: cleaned };
  }
  if (cleaned.includes("공휴일")) {
    return { kind: "holiday", title: cleaned.includes("·") ? cleaned : cleaned };
  }
  const bare = cleaned.replace(/^[\(（\[【]|[\)）\]】]$/g, "").trim();
  if (!bare) return null;
  return { kind: "event", title: bare };
}

function noticeLabel(kind: ParsedScheduleNoticeKind, title: string): string {
  switch (kind) {
    case "exam":
      return `시험일 · ${title}`;
    case "scoreRelease":
      return `점수발표일 · ${title}`;
    case "holiday":
      return title.includes("공휴일") ? title : `공휴일 · ${title}`;
    case "event":
      return `일정 · ${title}`;
  }
}

export function parseSchedulePdfItems(
  items: PdfTextItem[],
  name: string,
  now: { year: number; month: number } = defaultNow(),
): ParsedSchedule {
  const cleanName = (name ?? "").trim();
  const wantName = normalizeName(cleanName);
  const tokens = tokenize(items);
  const warnings: string[] = [];
  const empty = (year: number, month: number): ParsedSchedule => ({
    year,
    month,
    monthLabel: `${year}년 ${month}월`,
    shifts: [],
    notices: [],
    warnings,
    name: cleanName,
  });

  if (tokens.length === 0) {
    warnings.push("PDF에서 글자를 찾지 못했어요. 이미지로만 된 PDF는 읽을 수 없어요.");
    return empty(now.year, now.month);
  }

  const ym = detectMonthAndYear(tokens, now);
  if (!ym) {
    warnings.push("근무표 제목에서 연·월을 찾지 못했어요 (예: '■ 12월 근무표').");
    return empty(now.year, now.month);
  }
  const { year, month } = ym;
  const monthPrefix = `${year}-${pad2(month)}`;

  const header = findTableHeader(tokens);
  if (!header) {
    warnings.push("근무표 표(구분·요일 머리글)를 찾지 못했어요.");
    return empty(year, month);
  }

  const rows = findLabelRows(tokens, header);
  const blocks = buildBlocks(rows, header);
  if (blocks.length === 0) {
    warnings.push("근무표의 주차별 행(평일 야근·대체휴무·연차·야출)을 찾지 못했어요.");
    return empty(year, month);
  }
  if (!wantName) {
    warnings.push("먼저 '내 이름'을 입력해 주세요.");
  }

  const shifts: ParsedScheduleShift[] = [];
  const notices: ParsedScheduleNotice[] = [];
  const seenShift = new Set<string>();
  const seenNotice = new Set<string>();
  let clipped = false;
  let prevMonday: string | null = null;
  const blockPages = new Set(blocks.map((b) => b.page));
  let pageWidth: number | undefined;
  for (const t of tokens) {
    if (blockPages.has(t.page) && t.pageWidth) {
      pageWidth = Math.max(pageWidth ?? 0, t.pageWidth);
    }
  }

  const pushShift = (
    date: string,
    kind: CalendarEventKind,
    leaveSlot: LeaveSlot | null,
    detail: string,
    source: ParsedScheduleShift["source"],
  ) => {
    if (!date.startsWith(monthPrefix)) return;
    const key = `${date}|${kind}|${leaveSlot ?? ""}`;
    if (seenShift.has(key)) return;
    seenShift.add(key);
    shifts.push({
      id: `pdf-shift:${key}`,
      date,
      kind,
      label: shiftLabel(kind, date, detail, leaveSlot),
      detail,
      leaveSlot,
      fridayNightHalf: kind === "work_night" && isFridayKst(date),
      source,
      sourceDay: null,
    });
  };
  const pushNotice = (
    date: string,
    kind: ParsedScheduleNoticeKind,
    title: string,
  ) => {
    if (!date.startsWith(monthPrefix)) return;
    const key = `${date}|${kind}|${title}`;
    if (seenNotice.has(key)) return;
    seenNotice.add(key);
    notices.push({
      id: `pdf-notice:${key}`,
      date,
      kind,
      title,
      label: noticeLabel(kind, title),
    });
  };

  for (const block of blocks) {
    const blockTokens = tokens.filter(
      (t) => t.page === block.page && t.y >= block.start - 0.01 && t.y < block.end,
    );
    const rowOf = (kind: RowKind) => block.rows.find((r) => r.kind === kind);
    const weekdayNight = rowOf("weekdayNight");
    if (!weekdayNight) continue;

    // ── 4-1. 열 구분: 헤더 + 칸 토큰
    const headerBandTokens = blockTokens.filter(
      (t) => t.xc >= header.labelX1 && t.y < weekdayNight.y - 4,
    );
    let monday = blockMondayFromHeader(headerBandTokens, header, year, month);
    if (!monday) {
      if (prevMonday) {
        monday = shiftDateKey(prevMonday, 7);
      } else {
        monday = mondayOfWeekOf(monthFirst(year, month));
      }
    }
    prevMonday = monday;

    const dateForColumn = (k: number): string | null => {
      const d = shiftDateKey(monday!, k);
      return d.startsWith(monthPrefix) ? d : null;
    };

    // 잘린 열 판정 (페이지 오른쪽 밖으로 나간 열)
    const clippedCols = new Set<number>();
    if (pageWidth) {
      for (let k = 0; k < 7; k++) {
        const center = header.c0 + header.step * k;
        if (center + header.step * 0.45 > pageWidth - 2) clippedCols.add(k);
      }
      if (clippedCols.size > 0) clipped = true;
    }
    const columnOf = (t: Token): number | null => {
      const k = Math.round((t.xc - header.c0) / header.step);
      if (k < 0 || k > 6) return null;
      return k;
    };

    // ── 4-2. 요일 칸 헤더 공지 (열별로 묶어서 같은 줄을 날짜와 함께 읽는다)
    const headerByCol = new Map<number, Token[]>();
    for (const t of headerBandTokens) {
      const k = columnOf(t);
      if (k == null || clippedCols.has(k)) continue;
      const list = headerByCol.get(k) ?? [];
      list.push(t);
      headerByCol.set(k, list);
    }
    for (const [k, list] of headerByCol) {
      const date = dateForColumn(k);
      if (!date) continue;
      const lines = buildLines(list, 2);
      for (const line of lines) {
        const rest = line.tokens.filter(
          (t) => !/^\d{1,2}일?$/.test(t.text.trim()),
        );
        if (rest.length === 0) continue;
        const parsed = classifyNoticeText(joinTokens(rest));
        if (parsed) pushNotice(date, parsed.kind, parsed.title);
      }
    }

    // ── 4-3. 요일 칸 행 내용 (평일 야근 / 대체휴무 / 연차·반차·반반차 / 야출)
    const cellTokens = blockTokens.filter(
      (t) =>
        t.xc >= header.labelX1 &&
        t.y >= weekdayNight.y - 4 &&
        !clippedCols.has(columnOf(t) ?? -1),
    );
    const cellMap = new Map<string, Token[]>();
    for (const t of cellTokens) {
      const k = columnOf(t);
      if (k == null) continue;
      const date = dateForColumn(k);
      if (!date) continue;
      let best: LabelRow | null = null;
      let bestDiff = Infinity;
      for (const row of block.rows) {
        const diff = Math.abs(t.y - row.y);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = row;
        }
      }
      if (!best) continue;
      const key = `${date}|${best.kind}`;
      const list = cellMap.get(key) ?? [];
      list.push(t);
      cellMap.set(key, list);
    }
    for (const [key, list] of cellMap) {
      const [date, rowKind] = key.split("|") as [string, RowKind];
      const lines = buildLines(list, 1.5);
      let cellText = "";
      for (const line of lines) {
        const text = joinTokens(line.tokens);
        if (!text) continue;
        if (!cellText) cellText = text;
        else if (/[\/,、]$/.test(cellText) || /^[\/,、]/.test(text)) cellText += text;
        else cellText += ` ${text}`;
      }
      const entries = splitCellEntries(cellText);
      for (const entry of entries) {
        if (!wantName || normalizeName(entry.name) !== wantName) continue;
        if (rowKind === "weekdayNight") {
          pushShift(date, "work_night", null, "", "cell");
        } else if (rowKind === "nightOut") {
          pushShift(date, "work_night_out", null, "", "cell");
        } else {
          const { kind, leaveSlot } = leaveKindFromQualifier(rowKind, entry.qualifier);
          pushShift(date, kind, leaveSlot, "", "cell");
        }
      }
    }

    // ── 4-4. 왼쪽 주말 서브표 (N일 + 일근/야근/시험일/채널관리)
    const leftTokens = blockTokens.filter(
      (t) => t.x1 <= header.labelX0 && t.x0 > 24,
    );
    const leftLines = buildLines(leftTokens, 1.5);
    const nameColX0 = header.c0 - header.step * 2.1;

    // 주말 날짜 줄: "N일 <제목>"
    let weekendDay: number | null = null;
    let weekendLineY: number | null = null;
    let weekendTitle = "";
    for (const line of leftLines) {
      const dateTok = line.tokens.find((t) => /^(\d{1,2})일$/.test(t.text.trim()));
      if (!dateTok) continue;
      const n = Number(/^(\d{1,2})일$/.exec(dateTok.text.trim())![1]);
      if (n < 1 || n > 31) continue;
      weekendDay = n;
      weekendLineY = line.y;
      const rest = line.tokens.filter((t) => t.x0 > dateTok.x1);
      weekendTitle = joinTokens(rest);
      break;
    }
    if (weekendDay != null && weekendLineY != null) {
      const weekendDate = dateFromMonthDay(year, month, month, weekendDay);
      if (weekendDate && weekendDate.startsWith(monthPrefix)) {
        if (weekendTitle) {
          const parsed = classifyNoticeText(weekendTitle);
          if (parsed) pushNotice(weekendDate, parsed.kind, parsed.title);
        }
        // 서브 행 라벨
        type SubRow = { kind: "day" | "night" | "exam" | "skip"; y: number; text: string };
        const subRows: SubRow[] = [];
        for (const line of leftLines) {
          if (Math.abs(line.y - weekendLineY) <= 1.5) continue;
          const labelTokens = line.tokens.filter((t) => t.xc < nameColX0);
          const labelText = joinTokens(labelTokens);
          if (!labelText) continue;
          const norm = labelText.replace(/\s+/g, "");
          if (norm.startsWith("일근")) {
            subRows.push({ kind: "day", y: line.y, text: labelText });
          } else if (norm.startsWith("야근")) {
            subRows.push({ kind: "night", y: line.y, text: labelText });
          } else if (norm.includes("시험일")) {
            subRows.push({ kind: "exam", y: line.y, text: labelText });
          } else if (norm.includes("채널관리") || norm.includes("관리")) {
            subRows.push({ kind: "skip", y: line.y, text: labelText });
          }
        }
        for (const sub of subRows) {
          if (sub.kind === "skip") continue;
          const nameTokens = leftLines
            .filter((l) => Math.abs(l.y - sub.y) <= 7 && Math.abs(l.y - weekendLineY!) > 1.5)
            .flatMap((l) => l.tokens)
            .filter((t) => t.xc >= nameColX0);
          const entryText = joinTokens(nameTokens);
          if (!entryText) continue;
          for (const entry of splitCellEntries(entryText)) {
            if (!wantName || normalizeName(entry.name) !== wantName) continue;
            if (sub.kind === "day") {
              pushShift(weekendDate, "work_day", null, sub.text, "weekend");
            } else if (sub.kind === "night") {
              pushShift(weekendDate, "work_night", null, sub.text, "weekend");
            } else if (sub.kind === "exam") {
              pushShift(weekendDate, "work_exam", null, sub.text, "weekend");
            }
          }
        }
      }
    }
  }

  // ── 5. 댓글의 내 신청 내역에서 원근무일 연결 + 누락분 보완
  if (wantName) {
    const comment = parseUserComments(tokens, cleanName, year, month);
    for (const shift of shifts) {
      if (!isSubstituteKind(shift.kind)) continue;
      const linked = comment.sourceByApply.get(shift.date);
      if (linked) shift.sourceDay = linked;
    }
    for (const leaf of comment.leaves) {
      if (!leaf.applyDate.startsWith(monthPrefix)) continue;
      const key = `${leaf.applyDate}|${leaf.kind}|${leaf.leaveSlot ?? ""}`;
      if (seenShift.has(key)) continue;
      // 같은 날 이미 다른 종류의 대체가 표에서 읽혔으면 중복으로 넣지 않는다
      if (
        isSubstituteKind(leaf.kind) &&
        shifts.some((s) => s.date === leaf.applyDate && isSubstituteKind(s.kind))
      ) {
        continue;
      }
      seenShift.add(key);
      shifts.push({
        id: `pdf-shift:${key}`,
        date: leaf.applyDate,
        kind: leaf.kind,
        label: shiftLabel(leaf.kind, leaf.applyDate, "", leaf.leaveSlot),
        detail: "댓글 신청 내역",
        leaveSlot: leaf.leaveSlot,
        fridayNightHalf: false,
        source: "comment",
        sourceDay: leaf.sourceDate,
      });
    }
  }

  if (clipped) {
    warnings.push(
      "PDF 오른쪽 열이 페이지 밖으로 잘려 있어 일부 요일(목·금·토·일 등) 근무는 읽지 못했어요. 잘린 열은 반영하지 않았어요.",
    );
  }
  if (wantName && shifts.length === 0 && notices.length === 0) {
    warnings.push(`"${cleanName}" 이름으로 된 근무·휴무를 근무표에서 찾지 못했어요.`);
  } else if (wantName && shifts.length === 0) {
    warnings.push(`"${cleanName}" 이름으로 된 근무·휴무는 근무표에서 찾지 못했어요.`);
  }

  shifts.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (SHIFT_SORT_ORDER[a.kind] ?? 99) - (SHIFT_SORT_ORDER[b.kind] ?? 99),
  );
  notices.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      NOTICE_SORT_ORDER[a.kind] - NOTICE_SORT_ORDER[b.kind] ||
      a.title.localeCompare(b.title),
  );

  return {
    year,
    month,
    monthLabel: `${year}년 ${month}월`,
    shifts,
    notices,
    warnings,
    name: cleanName,
  };
}

function isSubstituteKind(kind: CalendarEventKind): boolean {
  return (
    kind === "substitute_holiday" ||
    kind === "substitute_half" ||
    kind === "substitute_quarter"
  );
}

function defaultNow(): { year: number; month: number } {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

/** 미리보기 체크리스트 → /api/events 로 반영할 행 목록 */
export function scheduleApplyRows(result: ParsedSchedule): ScheduleApplyRow[] {
  const rows: ScheduleApplyRow[] = [];
  for (const s of result.shifts) {
    rows.push({
      id: s.id,
      date: s.date,
      kind: s.kind,
      title: EVENT_KIND_LABEL[s.kind],
      leaveSlot: s.leaveSlot,
      label: `${shortDateLabel(s.date)} · ${s.label}`,
      category: "shift",
    });
  }
  for (const n of result.notices) {
    if (n.kind === "holiday") {
      rows.push({
        id: n.id,
        date: n.date,
        kind: "holiday",
        title: n.title.includes("공휴일") ? n.title : `공휴일 · ${n.title}`,
        leaveSlot: null,
        label: `${shortDateLabel(n.date)} · ${noticeLabel(n.kind, n.title)}`,
        category: "notice",
      });
    } else {
      rows.push({
        id: n.id,
        date: n.date,
        kind: "other",
        title: n.title,
        leaveSlot: null,
        label: `${shortDateLabel(n.date)} · ${noticeLabel(n.kind, n.title)}`,
        category: "notice",
      });
    }
  }
  return rows;
}
