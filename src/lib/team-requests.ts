/**
 * 오늘 오른쪽 보조 패널 '요청' 체크리스트 — 팀·담당자에게 받은 요청과 리마인드 날짜.
 * DB 스키마 변경 없이 브라우저 localStorage(JSON)에만 보관한다.
 * 저장값·가져온 JSON 이 손상돼도 화면이 깨지지 않도록 읽을 때마다 형식을 검증한다.
 */

export type RequestDirection = "receive" | "give";
export const REQUEST_DIRECTION_DEFAULT: RequestDirection = "receive";

/** 방향별 짧은 라벨 — receive: 내가 받아야 함(받), give: 내가 해줘야 함(해) */
export const REQUEST_DIRECTION_LABEL: Record<RequestDirection, string> = {
  receive: "받아야 함",
  give: "해줘야 함",
};

/** 방향 배지 한 글자 — receive: 받(받아야 함), give: 해(해줘야 함) */
export const REQUEST_DIRECTION_BADGE: Record<RequestDirection, string> = {
  receive: "받",
  give: "해",
};

export type TeamRequest = {
  id: string;
  /** 팀/담당자 (선택 · 짧은 라벨) */
  team: string;
  /** 요청 내용 (필수) */
  title: string;
  /** 방향 — 예전 저장값(방향 없음)은 receive(받아야 함)로 본다 */
  direction?: RequestDirection;
  /** 리마인드 날짜 YYYY-MM-DD (선택) */
  dueDate: string | null;
  done: boolean;
  createdAt: string;
  doneAt: string | null;
};

/** 저장값에 방향이 없어도 안전하게 방향을 돌려준다 (기본 receive) */
export function getRequestDirection(
  req: Pick<TeamRequest, "direction">,
): RequestDirection {
  return req.direction === "give" ? "give" : REQUEST_DIRECTION_DEFAULT;
}

export function otherRequestDirection(
  direction: RequestDirection,
): RequestDirection {
  return direction === "give" ? "receive" : "give";
}

export const TEAM_REQUESTS_STORAGE_KEY = "totd-team-requests-v1";
export const TEAM_REQUESTS_EVENT = "totd-team-requests-changed";
export const TEAM_REQUEST_TEAM_MAX = 24;
export const TEAM_REQUEST_TITLE_MAX = 120;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function newRequestId(): string {
  try {
    return `req-${crypto.randomUUID().slice(0, 12)}`;
  } catch {
    return `req-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
}

function clampText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalizeDueDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return DATE_KEY_RE.test(trimmed) ? trimmed : null;
}

/** 외부 JSON·손상된 저장값에서도 안전하게 한 항목을 정리한다 (형식이 아니면 null) */
export function sanitizeTeamRequest(raw: unknown): TeamRequest | null {
  if (!isRecord(raw)) return null;
  const title = clampText(raw.title, TEAM_REQUEST_TITLE_MAX);
  if (!title) return null;
  const done = raw.done === true;
  return {
    id: clampText(raw.id, 64) || newRequestId(),
    team: clampText(raw.team, TEAM_REQUEST_TEAM_MAX),
    title,
    direction: raw.direction === "give" ? "give" : REQUEST_DIRECTION_DEFAULT,
    dueDate: normalizeDueDate(raw.dueDate),
    done,
    createdAt:
      typeof raw.createdAt === "string" && raw.createdAt
        ? raw.createdAt
        : new Date().toISOString(),
    doneAt:
      done && typeof raw.doneAt === "string" && raw.doneAt ? raw.doneAt : null,
  };
}

function sanitizeTeamRequestList(raw: unknown): TeamRequest[] {
  const list = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.requests)
      ? raw.requests
      : [];
  const seen = new Set<string>();
  const out: TeamRequest[] = [];
  for (const item of list) {
    const req = sanitizeTeamRequest(item);
    if (!req) continue;
    let id = req.id;
    if (seen.has(id)) id = newRequestId();
    seen.add(id);
    out.push({ ...req, id });
  }
  return out;
}

/** JSON 문자열 → 요청 목록 (내보내기·가져오기용 · 형식이 아니면 예외) */
export function parseTeamRequestsJson(raw: string): TeamRequest[] {
  const parsed: unknown = JSON.parse(raw);
  const candidate =
    Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && "requests" in parsed
        ? parsed.requests
        : null;
  if (!Array.isArray(candidate)) {
    throw new Error("요청 목록 JSON 형식이 아니에요.");
  }
  return sanitizeTeamRequestList(candidate);
}

/** 요청 목록 → JSON 문자열 */
export function serializeTeamRequests(list: TeamRequest[]): string {
  return JSON.stringify(sanitizeTeamRequestList(list), null, 2);
}

export function loadTeamRequests(): TeamRequest[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TEAM_REQUESTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return sanitizeTeamRequestList(parsed);
  } catch {
    return [];
  }
}

function emitTeamRequestsChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TEAM_REQUESTS_EVENT));
}

export function saveTeamRequests(list: TeamRequest[]): TeamRequest[] {
  const clean = sanitizeTeamRequestList(list);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        TEAM_REQUESTS_STORAGE_KEY,
        JSON.stringify(clean),
      );
    } catch {
      /* 저장 공간 부족·비활성 — 화면 상태는 그대로 유지 */
    }
  }
  emitTeamRequestsChange();
  return clean;
}

export function addTeamRequest(input: {
  team: string;
  title: string;
  direction?: RequestDirection;
  dueDate?: string | null;
}): TeamRequest[] {
  const title = clampText(input.title, TEAM_REQUEST_TITLE_MAX);
  if (!title) return loadTeamRequests();
  const next: TeamRequest = {
    id: newRequestId(),
    team: clampText(input.team, TEAM_REQUEST_TEAM_MAX),
    title,
    direction:
      input.direction === "give" ? "give" : REQUEST_DIRECTION_DEFAULT,
    dueDate: normalizeDueDate(input.dueDate ?? null),
    done: false,
    createdAt: new Date().toISOString(),
    doneAt: null,
  };
  return saveTeamRequests([next, ...loadTeamRequests()]);
}

/** 기존 요청의 방향만 바꾼다 (받아야 함 ↔ 해줘야 함) */
export function setTeamRequestDirection(
  id: string,
  direction: RequestDirection,
): TeamRequest[] {
  return saveTeamRequests(
    loadTeamRequests().map((req) =>
      req.id === id
        ? { ...req, direction: direction === "give" ? "give" : "receive" }
        : req,
    ),
  );
}

export function setTeamRequestDone(
  id: string,
  done: boolean,
): TeamRequest[] {
  return saveTeamRequests(
    loadTeamRequests().map((req) =>
      req.id === id
        ? {
            ...req,
            done,
            doneAt: done ? new Date().toISOString() : null,
          }
        : req,
    ),
  );
}

export function removeTeamRequest(id: string): TeamRequest[] {
  return saveTeamRequests(loadTeamRequests().filter((req) => req.id !== id));
}

/** 리마인드 기한 톤 — 지남 / 오늘 / D-n(임박·여유) */
export type RequestDueTone = "overdue" | "today" | "soon" | "later";

export type RequestDueInfo = {
  label: string;
  tone: RequestDueTone;
  /** 오늘 기준 남은 일수 (음수 = 지남) */
  diff: number;
};

function dateKeyToUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function daysUntilDate(dateKey: string, today: string): number {
  return Math.round(
    (dateKeyToUtcMs(dateKey) - dateKeyToUtcMs(today)) / 86_400_000,
  );
}

export function getRequestDueInfo(
  dueDate: string | null,
  today: string,
): RequestDueInfo | null {
  if (!dueDate || !DATE_KEY_RE.test(dueDate) || !DATE_KEY_RE.test(today)) {
    return null;
  }
  const diff = daysUntilDate(dueDate, today);
  if (diff < 0) return { label: "지남", tone: "overdue", diff };
  if (diff === 0) return { label: "오늘", tone: "today", diff };
  return { label: `D-${diff}`, tone: diff <= 3 ? "soon" : "later", diff };
}

/**
 * 방향에 맞는 정중한 복사용 문구.
 * - receive(받 받아야 함): 리마인드 — "확인/리마인드 드립니다"
 * - give(해 해줘야 함): 확인 — "확인 중이며 완료 후 공유드리겠습니다"
 * 팀이 비어 있으면 `[팀] ` 접두를 뺀다.
 */
export function buildReminderMessage(
  req: Pick<TeamRequest, "team" | "title" | "direction">,
): string {
  const team = req.team.trim();
  const title = req.title.trim();
  const head = team ? `[${team}] ` : "";
  if (getRequestDirection(req) === "give") {
    return `안녕하세요! ${head}${title} 건 확인 중이며 완료 후 공유드리겠습니다 :)`;
  }
  return `안녕하세요! ${head}${title} 건 확인/리마인드 드립니다 :)`;
}

/** 진행 중(미완료) 요청 — 기한 임박·지난 것 우선, 같으면 최신순 */
export function sortOpenRequests(list: TeamRequest[]): TeamRequest[] {
  return [...list].sort((a, b) => {
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
}

/** 완료 요청 — 최근에 끝낸 것 우선 */
export function sortDoneRequests(list: TeamRequest[]): TeamRequest[] {
  return [...list].sort((a, b) =>
    (b.doneAt ?? b.createdAt).localeCompare(a.doneAt ?? a.createdAt),
  );
}

export function countOpenRequests(list: TeamRequest[]): number {
  return list.reduce((n, req) => (req.done ? n : n + 1), 0);
}

/** useSyncExternalStore용 — 같은 탭 변경 이벤트 + 다른 탭 storage 변경 구독 */
export function subscribeTeamRequests(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(TEAM_REQUESTS_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(TEAM_REQUESTS_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/** useSyncExternalStore용 스냅샷 — 미완료 요청 개수 (원시값이라 참조 안정성 문제 없음) */
export function getOpenRequestsCountSnapshot(): number {
  return countOpenRequests(loadTeamRequests());
}
