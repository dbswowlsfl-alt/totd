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

type PromotePayload = {
  title: string;
  startTime: string;
  endTime: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  value: string;
  onValueChange: (next: string) => void;
  onPromoteToTask?: (payload: PromotePayload) => Promise<boolean>;
  /** beside: 사진 오른쪽 문구 자리를 대체 / inline: 사진 없는 탭 상단 인라인 */
  variant?: "inline" | "beside";
};

function lineIndexFromOffset(text: string, offset: number): number {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let idx = 0;
  for (let i = 0; i < clamped; i += 1) {
    if (text[i] === "\n") idx += 1;
  }
  return idx;
}

export function StickyNotePad({
  open,
  onClose,
  value,
  onValueChange,
  onPromoteToTask,
  variant = "inline",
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

  const beside = variant === "beside";

  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const minH = beside ? 46 : 48;
    const maxH = beside ? 132 : 160;
    const nextHeight = Math.min(Math.max(el.scrollHeight, minH), maxH);
    el.style.height = `${nextHeight}px`;
  }, [beside]);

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

  // 열리자마자 0ms 즉시 포커스 + 높이 맞춤, Esc로 즉시 닫기
  useEffect(() => {
    if (!open) return;
    resizeTextarea();
    const el = textareaRef.current;
    if (el) {
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
      setCursorLine(lineIndexFromOffset(el.value, end));
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        void flushSave(valueRef.current);
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, flushSave, resizeTextarea]);

  useEffect(() => {
    if (open) resizeTextarea();
  }, [value, open, resizeTextarea]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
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
        noticeTimerRef.current = setTimeout(() => setPromotedNotice(null), 2000);
      }
    } finally {
      setPromoting(false);
    }
  }

  function handleClose() {
    void flushSave(valueRef.current);
    onClose();
  }

  if (!open) return null;

  const targetTimeChip = parsedTarget?.startTime
    ? parsedTarget.endTime
      ? `${parsedTarget.startTime}~${parsedTarget.endTime}`
      : parsedTarget.startTime
    : "";

  return (
    <div
      role="region"
      aria-label="자유 메모장"
      className={beside ? "w-full" : "px-5 pt-0.5 pb-2.5"}
    >
      <div
        className={
          beside
            ? "flex min-h-[100px] flex-col rounded-2xl bg-[#FFFBEB] px-3 py-2 shadow-[0_1px_3px_rgba(180,130,20,0.08)] ring-1 ring-[#FDE68A] dark:bg-[#2A2518] dark:ring-[#5A4B24]"
            : "rounded-2xl bg-[#FFFBEB] px-3.5 py-2 shadow-[0_1px_3px_rgba(180,130,20,0.08)] ring-1 ring-[#FDE68A] dark:bg-[#2A2518] dark:ring-[#5A4B24]"
        }
      >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <StickyNote className="size-3.5 shrink-0 text-[#D97706] dark:text-[#FBBF24]" />
              <span className="text-[11.5px] font-bold tracking-tight text-[#92400E] dark:text-[#FDE68A]">
                메모
              </span>
              {saveState === "saving" ? (
                <span className="truncate text-[10px] font-medium text-[#B45309]/70 dark:text-[#FCD34D]/60">
                  저장 중…
                </span>
              ) : saveState === "saved" ? (
                <span className="truncate text-[10px] font-medium text-[#B45309]/70 dark:text-[#FCD34D]/60">
                  저장됨
                </span>
              ) : promotedNotice ? (
                <span className="truncate text-[10.5px] font-bold text-[#6E44FF] dark:text-[#A78BFA]">
                  {promotedNotice}
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {undoText !== null ? (
                <button
                  type="button"
                  onClick={handleUndo}
                  title="방금 지운 내용 되돌리기"
                  className="inline-flex h-6 items-center gap-1 rounded-md bg-[#FEF3C7] px-1.5 text-[10.5px] font-bold text-[#92400E] hover:bg-[#FDE68A] dark:bg-[#3F341B] dark:text-[#FDE68A]"
                >
                  <RotateCcw className="size-2.5" />
                  <span>되돌리기</span>
                </button>
              ) : null}
              {value.length > 0 ? (
                <button
                  type="button"
                  onClick={handleClearAll}
                  aria-label="메모 전체 비우기"
                  title="전체 비우기"
                  className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[10.5px] font-semibold text-[#B45309]/80 hover:bg-[#FEF3C7] hover:text-[#92400E] dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]"
                >
                  <Eraser className="size-3" />
                  {!beside ? <span>비우기</span> : null}
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleClose}
                aria-label="메모 닫기"
                title="닫기 (Esc)"
                className="grid size-6 place-items-center rounded-md text-[#B45309]/75 hover:bg-[#FEF3C7] hover:text-[#92400E] dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          <textarea
            ref={textareaRef}
            value={value}
            rows={2}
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
            placeholder={
              beside
                ? "팀장님 1:30 자리로\nEsc로 바로 닫기"
                : "팀장님 1:30 자리로\n자유롭게 적고 Esc로 바로 닫으세요"
            }
            aria-label="자유 메모 입력"
            className="mt-1 block w-full flex-1 resize-none overflow-y-auto bg-transparent text-[13px] leading-[1.45] font-medium text-[#451A03] placeholder:font-normal placeholder:text-[#B45309]/45 focus:outline-none dark:text-[#FEF3C7] dark:placeholder:text-[#FCD34D]/35"
          />

          {parsedTarget ? (
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 border-t border-[#FDE68A]/70 pt-1.5 dark:border-[#5A4B24]/60">
              {onPromoteToTask ? (
                <button
                  type="button"
                  disabled={promoting}
                  onClick={() => void handlePromote()}
                  title={`"${parsedTarget.title}" 을(를) 오늘 할 일로 등록`}
                  className="inline-flex h-6 max-w-full items-center gap-1 rounded-lg bg-white/90 px-2 text-[10.5px] font-bold text-[#191F28] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-[#FDE68A] hover:bg-white disabled:opacity-50 dark:bg-[#3A321F] dark:text-[#FEF3C7] dark:ring-[#5A4B24]"
                >
                  <ArrowUpRight className="size-3 shrink-0 text-[#3182F6]" />
                  <span>할 일로</span>
                  {targetTimeChip ? (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#F3EEFF] px-1 py-0.5 text-[9.5px] font-bold tabular-nums text-[#6E44FF]">
                      <Clock className="size-2.5" />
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
                  className="inline-flex h-6 items-center gap-0.5 rounded-lg px-1.5 text-[10.5px] font-semibold text-[#B45309]/80 hover:bg-[#FEF3C7] hover:text-[#92400E] dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]"
                >
                  <Minus className="size-3" />줄 삭제
                </button>
              ) : !beside ? (
                <span className="text-[10px] font-medium text-[#B45309]/55 dark:text-[#FCD34D]/45">
                  Alt+M · Esc
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
  );
}
