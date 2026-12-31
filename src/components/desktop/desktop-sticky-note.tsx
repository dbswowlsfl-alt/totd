"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  Eraser,
  Minus,
  RotateCcw,
  StickyNote,
  X,
} from "lucide-react";
import { parseMemoLineForTask } from "@/lib/sticky-time";
import { cn } from "@/lib/utils";

type PromotePayload = {
  title: string;
  startTime: string;
  endTime: string;
};

type Props = {
  value: string;
  onValueChange: (next: string) => void;
  onClose: () => void;
  onPromoteToTask?: (payload: PromotePayload) => Promise<boolean>;
  /** 값이 바뀔 때마다(>0) textarea로 포커스 이동 — Alt+M/사이드바로 열었을 때만 사용 */
  focusSignal?: number;
  /** 응원카드 옆처럼 좁은 자리에 놓일 때 기본 높이를 줄인다 (resize-y 유지) */
  compact?: boolean;
};

function lineIndexFromOffset(text: string, offset: number): number {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let idx = 0;
  for (let i = 0; i < clamped; i += 1) {
    if (text[i] === "\n") idx += 1;
  }
  return idx;
}

/**
 * PC 와이드(/desktop) 전용 스티커 메모.
 * 모바일 StickyNotePad 의 beside 변형은 textarea 높이를 132px 로 잠가 잘렸다.
 * 여기서는 /api/sticky-note GET/PUT 과 parseMemoLineForTask 를 그대로 재사용하되
 * 기본 높이를 충분히 주고 resize-y 로 사용자가 높이를 직접 조절할 수 있게 한다.
 */
export function DesktopStickyNote({
  value,
  onValueChange,
  onClose,
  onPromoteToTask,
  focusSignal = 0,
  compact = false,
}: Props) {
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">(
    "idle",
  );
  const [undoText, setUndoText] = useState<string | null>(null);
  const [cursorLine, setCursorLine] = useState(0);
  const [promoting, setPromoting] = useState(false);
  const [promotedNotice, setPromotedNotice] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dirtyRef = useRef(false);
  const valueRef = useRef(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const flushSave = useCallback(async (nextValue: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    setSaveState("saving");
    try {
      const res = await fetch("/api/sticky-note", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: nextValue }),
        keepalive: true,
      });
      if (!res.ok) throw new Error("save_failed");
      setSaveState("saved");
      if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
      badgeTimerRef.current = setTimeout(() => setSaveState("idle"), 1400);
    } catch {
      dirtyRef.current = true;
      setSaveState("idle");
    }
  }, []);

  // Alt+M · 사이드바 토글로 열렸을 때만 포커스 (첫 로드 때는 단축키를 위해 포커스하지 않음)
  useEffect(() => {
    if (!focusSignal) return;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    const end = el.value.length;
    el.setSelectionRange(end, end);
    setCursorLine(lineIndexFromOffset(el.value, end));
  }, [focusSignal]);

  // Esc: 메모 입력 중이거나 포커스가 없을 때만 닫기 (다른 다이얼로그·입력은 건드리지 않음)
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [aria-modal="true"]',
        )
      )
        return;
      const target = event.target as HTMLElement | null;
      if (target !== textareaRef.current && target !== document.body) return;
      event.preventDefault();
      void flushSave(valueRef.current);
      onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flushSave, onClose]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (dirtyRef.current) {
        dirtyRef.current = false;
        void fetch("/api/sticky-note", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ content: valueRef.current }),
          keepalive: true,
        }).catch(() => undefined);
      }
    };
  }, []);

  function scheduleSave(nextValue: string) {
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void flushSave(nextValue);
    }, 350);
  }

  function handleChange(nextValue: string, caret: number) {
    onValueChange(nextValue);
    setCursorLine(lineIndexFromOffset(nextValue, caret));
    if (undoText !== null && nextValue.trim().length > 0) {
      setUndoText(null);
    }
    scheduleSave(nextValue);
  }

  function handleClearAll() {
    if (!value) return;
    setUndoText(value);
    onValueChange("");
    setCursorLine(0);
    dirtyRef.current = true;
    void flushSave("");
    textareaRef.current?.focus();
  }

  function handleUndo() {
    if (undoText === null) return;
    const restored = undoText;
    setUndoText(null);
    onValueChange(restored);
    dirtyRef.current = true;
    void flushSave(restored);
    textareaRef.current?.focus();
  }

  const lines = useMemo(() => value.split("\n"), [value]);
  const nonEmptyLineCount = useMemo(
    () => lines.filter((line) => line.trim().length > 0).length,
    [lines],
  );

  // 현재 커서 줄이 비어 있으면 첫 번째 내용 있는 줄을 대상으로 선택
  const targetLineIndex = useMemo(() => {
    if (lines[cursorLine]?.trim()) return cursorLine;
    return lines.findIndex((line) => line.trim().length > 0);
  }, [lines, cursorLine]);

  const parsedTarget = useMemo(() => {
    if (targetLineIndex < 0) return null;
    const parsed = parseMemoLineForTask(lines[targetLineIndex] ?? "");
    return parsed.title ? parsed : null;
  }, [lines, targetLineIndex]);

  function removeLineAt(index: number) {
    if (index < 0 || index >= lines.length) return;
    setUndoText(value);
    const nextLines = lines.filter((_, i) => i !== index);
    const nextValue = nextLines.join("\n").replace(/^\n+|\n+$/g, "");
    onValueChange(nextValue);
    setCursorLine(Math.max(0, Math.min(index, nextLines.length - 1)));
    dirtyRef.current = true;
    void flushSave(nextValue);
    textareaRef.current?.focus();
  }

  async function handlePromote() {
    if (!parsedTarget || !onPromoteToTask || promoting) return;
    setPromoting(true);
    try {
      const ok = await onPromoteToTask(parsedTarget);
      if (ok) {
        removeLineAt(targetLineIndex);
        const timeTag = parsedTarget.startTime
          ? parsedTarget.endTime
            ? ` (${parsedTarget.startTime}~${parsedTarget.endTime})`
            : ` (${parsedTarget.startTime})`
          : "";
        setPromotedNotice(`할 일로 옮겼어요${timeTag}`);
        if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = setTimeout(() => setPromotedNotice(null), 2200);
      }
    } finally {
      setPromoting(false);
    }
  }

  function handleClose() {
    void flushSave(valueRef.current);
    onClose();
  }

  const targetTimeChip = parsedTarget?.startTime
    ? parsedTarget.endTime
      ? `${parsedTarget.startTime}~${parsedTarget.endTime}`
      : parsedTarget.startTime
    : "";

  return (
    <div
      role="region"
      aria-label="메모"
      className={cn(
        "flex w-full flex-col rounded-2xl bg-[#FFFBEB] shadow-[0_1px_3px_rgba(180,130,20,0.08)] ring-1 ring-[#FDE68A] dark:bg-[#322A1A] dark:ring-[#6B5528]",
        compact ? "p-2.5" : "p-3",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <StickyNote
            className="size-4 shrink-0 text-[#D97706] dark:text-[#FBBF24]"
            aria-hidden
          />
          {saveState === "saving" ? (
            <span className="truncate text-[11px] font-medium text-[#B45309]/70 dark:text-[#FCD34D]/60">
              저장 중…
            </span>
          ) : saveState === "saved" ? (
            <span className="truncate text-[11px] font-medium text-[#B45309]/70 dark:text-[#FCD34D]/60">
              저장됨
            </span>
          ) : promotedNotice ? (
            <span className="truncate text-[11px] font-semibold text-[#6E44FF] dark:text-[#A78BFA]">
              {promotedNotice}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          {undoText !== null ? (
            <button
              type="button"
              onClick={handleUndo}
              title="방금 지운 내용 되돌리기"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-[#FEF3C7] px-2.5 text-[12px] font-semibold text-[#92400E] transition-colors hover:bg-[#FDE68A] dark:bg-[#3F341B] dark:text-[#FDE68A] dark:hover:bg-[#4A3D20]"
            >
              <RotateCcw className="size-3.5" />
              <span>되돌리기</span>
            </button>
          ) : null}
          {value.length > 0 ? (
            <button
              type="button"
              onClick={handleClearAll}
              aria-label="메모 전체 비우기"
              title="전체 비우기"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-[12px] font-semibold text-[#B45309]/80 transition-colors hover:bg-[#FEF3C7] hover:text-[#92400E] dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]"
            >
              <Eraser className="size-3.5" />
              <span>비우기</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleClose}
            aria-label="메모 닫기"
            title="닫기 (Esc)"
            className="grid size-10 place-items-center rounded-lg text-[#B45309]/75 transition-colors hover:bg-[#FEF3C7] hover:text-[#92400E] dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <textarea
        ref={textareaRef}
        value={value}
        maxLength={5000}
        onChange={(event) =>
          handleChange(
            event.target.value,
            event.target.selectionStart ?? event.target.value.length,
          )
        }
        onClick={(event) =>
          setCursorLine(
            lineIndexFromOffset(
              event.currentTarget.value,
              event.currentTarget.selectionStart ?? 0,
            ),
          )
        }
        onKeyUp={(event) =>
          setCursorLine(
            lineIndexFromOffset(
              event.currentTarget.value,
              event.currentTarget.selectionStart ?? 0,
            ),
          )
        }
        onBlur={() => void flushSave(value)}
        placeholder={"팀장님 1:30 자리로\n자유롭게 적어 두세요"}
        aria-label="자유 메모 입력"
        className={cn(
          "mt-2 block w-full resize-y overflow-y-auto rounded-xl bg-white/70 px-3 py-2 text-[13px] leading-[1.55] font-medium text-[#451A03] placeholder:font-normal placeholder:text-[#B45309]/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]/40 dark:bg-white/[0.05] dark:text-[#FEF3C7] dark:placeholder:text-[#FDE68A]/50",
          compact
            ? "h-[112px] min-h-[88px] max-h-[60vh]"
            : "h-[200px] min-h-[180px] max-h-[60vh]",
        )}
      />

      {parsedTarget ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {onPromoteToTask ? (
            <button
              type="button"
              disabled={promoting}
              onClick={() => void handlePromote()}
              title={`"${parsedTarget.title}"을(를) 오늘 할 일로 등록`}
              className="inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-xl bg-white px-3 text-[12px] font-semibold text-[#191F28] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-[#FDE68A] transition-colors hover:bg-[#FFF8DE] disabled:opacity-50 dark:bg-[#3A321F] dark:text-[#FEF3C7] dark:ring-[#5A4B24] dark:hover:bg-[#463C24]"
            >
              <ArrowUpRight className="size-4 shrink-0 text-[#3182F6]" />
              <span className="shrink-0">할 일로 보내기</span>
              {targetTimeChip ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#F3EEFF] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#6E44FF]">
                  <Clock className="size-3" />
                  {targetTimeChip}
                </span>
              ) : null}
            </button>
          ) : (
            <span />
          )}

          {nonEmptyLineCount >= 2 ? (
            <button
              type="button"
              onClick={() => removeLineAt(targetLineIndex)}
              title="현재 커서가 있는 줄만 삭제"
              className={cn(
                "inline-flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-[12px] font-semibold text-[#B45309]/80 transition-colors hover:bg-[#FEF3C7] hover:text-[#92400E]",
                "dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]",
              )}
            >
              <Minus className="size-3.5" />
              줄 삭제
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
