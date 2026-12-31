/**
 * 담당 시험 키워드 필터 — localStorage `totd-exam-keyword` (기본 빈 값).
 * 키워드가 비어 있으면 아무것도 숨기지 않는다. 개인 담당 시험은 코드에 하드코딩하지 않는다.
 */

export const EXAM_KEYWORD_STORAGE_KEY = "totd-exam-keyword";

/** 시험·점수발표 공지로 판별하는 키워드 (공백·하이픈 제거 후 비교) */
export const EXAM_RELATED_KEYWORDS: readonly string[] = [
  "시험일",
  "점수발표",
  "점발",
  "성적발표",
  "토익",
  "토스",
  "텝스",
  "오픽",
  "지텔프",
  "gtelp",
];

/** 소문자 + 공백·하이픈·언더스코어 제거 (예: "G-TELP 점수발표" → "gtelp점수발표") */
function squashExamText(value: string): string {
  return (value ?? "").toLowerCase().replace(/[\s\-_]+/g, "");
}

export function loadExamKeyword(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(EXAM_KEYWORD_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveExamKeyword(value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EXAM_KEYWORD_STORAGE_KEY, value);
  } catch {
    /* ignore */
  }
}

/** 시험일·점수발표 등 시험 관련 공지 문구인지 (키워드 없이도 판별) */
export function isExamRelatedText(text: string): boolean {
  const normalized = squashExamText(text);
  if (!normalized) return false;
  return EXAM_RELATED_KEYWORDS.some((keyword) =>
    normalized.includes(keyword),
  );
}

/** 담당 시험 키워드와 공지 문구가 같은 시험을 가리키는지 (지텔프 ↔ G-TELP 별칭 포함) */
function keywordVariants(keyword: string): string[] {
  const normalized = squashExamText(keyword);
  if (!normalized) return [];
  const variants = new Set<string>([normalized]);
  if (normalized.includes("지텔프")) {
    variants.add(normalized.replace(/지텔프/g, "gtelp"));
  }
  if (normalized.includes("gtelp")) {
    variants.add(normalized.replace(/gtelp/g, "지텔프"));
  }
  return [...variants];
}

export function examKeywordMatches(text: string, keyword: string): boolean {
  const normalized = squashExamText(text);
  if (!normalized) return false;
  return keywordVariants(keyword).some((variant) =>
    normalized.includes(variant),
  );
}

/** 시험 관련 공지인데 담당 시험 키워드와 맞지 않아 숨겨야 하는지 */
export function isExamNoticeHidden(text: string, keyword: string): boolean {
  const trimmed = keyword.trim();
  if (!trimmed) return false;
  if (!isExamRelatedText(text)) return false;
  return !examKeywordMatches(text, trimmed);
}

/** 공지 이벤트(기타·휴무)만 필터링한다. 근무·휴가 이벤트는 유지 */
const NOTICE_EVENT_KINDS = new Set<string>(["other", "holiday"]);

export function filterEventsByExamKeyword<
  T extends { kind: string; title: string },
>(events: T[], keyword: string): T[] {
  const trimmed = keyword.trim();
  if (!trimmed) return events;
  return events.filter((event) => {
    if (!NOTICE_EVENT_KINDS.has(event.kind)) return true;
    return !isExamNoticeHidden(event.title ?? "", trimmed);
  });
}
