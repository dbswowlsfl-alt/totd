export type InputShortcut = {
  id: string;
  /** 입력 트리거 (예: "회의", "ㅈㅎ", "보안") */
  trigger: string;
  /** 치환될 문구 (예: "주간 팀 회의") */
  replacement: string;
  /** 선택: 자동 채울 기본 시각 HH:mm */
  defaultTime?: string;
};

const STORAGE_KEY = "totd-input-shortcuts-v1";
export const SHORTCUTS_EVENT = "totd-shortcuts-changed";

export const DEFAULT_SHORTCUTS: InputShortcut[] = [
  { id: "preset-meeting", trigger: "회의", replacement: "주간 팀 회의" },
  { id: "preset-edu", trigger: "교육", replacement: "사내 교육 참석" },
  { id: "preset-report", trigger: "보고", replacement: "업무 보고서 작성" },
];

function emitShortcutsChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SHORTCUTS_EVENT));
}

export function loadShortcuts(): InputShortcut[] {
  if (typeof window === "undefined") return DEFAULT_SHORTCUTS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SHORTCUTS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_SHORTCUTS;
    return parsed
      .filter(
        (item): item is InputShortcut =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as InputShortcut).trigger === "string" &&
          typeof (item as InputShortcut).replacement === "string",
      )
      .map((item) => ({
        id: item.id || crypto.randomUUID(),
        trigger: item.trigger.trim(),
        replacement: item.replacement.trim(),
        defaultTime: item.defaultTime?.trim() || "",
      }))
      .filter((item) => item.trigger.length > 0 && item.replacement.length > 0);
  } catch {
    return DEFAULT_SHORTCUTS;
  }
}

export function saveShortcuts(list: InputShortcut[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  emitShortcutsChange();
}

export function addShortcut(input: {
  trigger: string;
  replacement: string;
  defaultTime?: string;
}): InputShortcut[] {
  const trigger = input.trigger.trim();
  const replacement = input.replacement.trim();
  const defaultTime = input.defaultTime?.trim() ?? "";
  if (!trigger || !replacement) return loadShortcuts();
  const current = loadShortcuts().filter(
    (item) => item.trigger.toLowerCase() !== trigger.toLowerCase(),
  );
  const next: InputShortcut[] = [
    {
      id: crypto.randomUUID(),
      trigger,
      replacement,
      defaultTime: /^\d{1,2}:\d{2}$/.test(defaultTime) ? defaultTime : "",
    },
    ...current,
  ];
  saveShortcuts(next);
  return next;
}

export function removeShortcut(id: string): InputShortcut[] {
  const next = loadShortcuts().filter((item) => item.id !== id);
  saveShortcuts(next);
  return next;
}

export function resetDefaultShortcuts(): InputShortcut[] {
  saveShortcuts(DEFAULT_SHORTCUTS);
  return DEFAULT_SHORTCUTS;
}

export type ShortcutMatch = {
  shortcut: InputShortcut;
  /** 치환이 적용될 입력 내 시작 인덱스 */
  startIndex: number;
  /** 치환이 적용될 입력 내 끝 인덱스 */
  endIndex: number;
  /** 적용했을 때의 전체 결과 문자열 */
  appliedValue: string;
};

/**
 * 아이폰 자동완성식 단축어 매칭:
 * - 현재 입력 전체 또는 마지막 단어(공백 기준)가 등록된 trigger와 일치(또는 접두 일치)하면 제안
 * - 이미 replacement가 그대로 들어가 있으면 제안하지 않음
 */
export function matchShortcut(
  inputValue: string,
  shortcuts: InputShortcut[],
  dismissedKey?: string | null,
): ShortcutMatch | null {
  if (!inputValue || shortcuts.length === 0) return null;
  // 끝에 공백이 있으면 방금 단어를 끝내고 계속 타이핑 중이므로 제안 해제
  if (/\s$/.test(inputValue)) return null;

  const trimmed = inputValue.trim();
  if (!trimmed) return null;

  // 마지막 단어 범위 계산
  const lastSpace = inputValue.lastIndexOf(" ");
  const tokenStart = lastSpace + 1;
  const token = inputValue.slice(tokenStart);
  if (!token) return null;

  const tokenLower = token.toLowerCase();
  const fullLower = trimmed.toLowerCase();

  // 1) 정확히 일치하는 단축어 우선 (전체 또는 마지막 단어)
  let best: { shortcut: InputShortcut; start: number; end: number } | null =
    null;

  for (const sc of shortcuts) {
    const trigLower = sc.trigger.toLowerCase();
    if (fullLower === trigLower && trimmed !== sc.replacement) {
      best = {
        shortcut: sc,
        start: inputValue.indexOf(trimmed),
        end: inputValue.length,
      };
      break;
    }
  }

  if (!best) {
    for (const sc of shortcuts) {
      const trigLower = sc.trigger.toLowerCase();
      if (tokenLower === trigLower && token !== sc.replacement) {
        best = { shortcut: sc, start: tokenStart, end: inputValue.length };
        break;
      }
    }
  }

  // 2) 접두 일치 (2글자 이상이거나 트리거가 1글자 이상일 때, 이미 완성 문구와 다르면)
  if (!best && token.length >= 1) {
    for (const sc of shortcuts) {
      const trigLower = sc.trigger.toLowerCase();
      if (
        trigLower.startsWith(tokenLower) &&
        tokenLower !== sc.replacement.toLowerCase()
      ) {
        best = { shortcut: sc, start: tokenStart, end: inputValue.length };
        break;
      }
    }
  }

  if (!best) return null;
  if (dismissedKey && dismissedKey === `${best.shortcut.id}:${inputValue}`) {
    return null;
  }

  const appliedValue =
    inputValue.slice(0, best.start) + best.shortcut.replacement;
  if (appliedValue === inputValue) return null;

  return {
    shortcut: best.shortcut,
    startIndex: best.start,
    endIndex: best.end,
    appliedValue,
  };
}
