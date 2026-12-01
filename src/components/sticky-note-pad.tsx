"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronUp, Eraser, RotateCcw, StickyNote } from "lucide-react";
import { cn } from "@/lib/utils";

const COLLAPSE_STORAGE_KEY = "totd-sticky-collapsed";

type Props = {
  initialValue: string;
  onSaved?: (next: string) => void;
  trailingAction?: ReactNode;
};

export function StickyNotePad({
  initialValue,
  onSaved,
  trailingAction,
}: Props) {
  const [text, setText] = useState(initialValue);
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  // 열릴 때·접힐 때 살짝 펼쳐지는 모션 상태
  const [expandedVisual, setExpandedVisual] = useState(!collapsed);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">(
    "idle",
  );
  const [undoText, setUndoText] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dirtyRef = useRef(false);
  const lastSavedRef = useRef(initialValue);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const onSavedRef = useRef(onSaved);

  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  // 외부에서 불러온 초기값 동기화 (입력 중이면 덮어쓰지 않음)
  useEffect(() => {
    if (dirtyRef.current) return;
    if (initialValue !== lastSavedRef.current) {
      lastSavedRef.current = initialValue;
      setText(initialValue);
    }
  }, [initialValue]);

  // 내용에 맞춰 textarea 높이 자동 조절
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(Math.max(el.scrollHeight, 38), 160);
    el.style.height = `${nextHeight}px`;
  }, []);

  useEffect(() => {
    if (!collapsed) resizeTextarea();
  }, [text, collapsed, resizeTextarea]);

  const flushSave = useCallback(async (nextValue: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (nextValue === lastSavedRef.current) {
      dirtyRef.current = false;
      return;
    }
    setSaveState("saving");
    try {
      const res = await fetch("/api/sticky-note", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: nextValue }),
        keepalive: true,
      });
      if (!res.ok) throw new Error("save_failed");
      const data = (await res.json()) as { content: string };
      lastSavedRef.current = data.content;
      dirtyRef.current = false;
      onSavedRef.current?.(data.content);
      setSaveState("saved");
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
      savedBadgeTimerRef.current = setTimeout(() => {
        setSaveState("idle");
      }, 1500);
    } catch {
      setSaveState("idle");
    }
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (closeAnimTimerRef.current) clearTimeout(closeAnimTimerRef.current);
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
    };
  }, []);

  function scheduleSave(nextValue: string) {
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void flushSave(nextValue);
    }, 400);
  }

  function handleChange(nextValue: string) {
    setText(nextValue);
    if (undoText !== null && nextValue.trim().length > 0) {
      setUndoText(null);
    }
    scheduleSave(nextValue);
  }

  function handleClear() {
    if (!text) return;
    setUndoText(text);
    setText("");
    dirtyRef.current = true;
    void flushSave("");
    textareaRef.current?.focus();
  }

  function handleUndoClear() {
    if (undoText === null) return;
    const restored = undoText;
    setUndoText(null);
    setText(restored);
    dirtyRef.current = true;
    void flushSave(restored);
  }

  function openNote() {
    if (closeAnimTimerRef.current) {
      clearTimeout(closeAnimTimerRef.current);
      closeAnimTimerRef.current = null;
    }
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, "0");
    } catch {
      // ignore storage errors
    }
    setCollapsed(false);
    setExpandedVisual(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setExpandedVisual(true);
        textareaRef.current?.focus();
      });
    });
  }

  function closeNote() {
    void flushSave(text);
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, "1");
    } catch {
      // ignore storage errors
    }
    setExpandedVisual(false);
    if (closeAnimTimerRef.current) clearTimeout(closeAnimTimerRef.current);
    closeAnimTimerRef.current = setTimeout(() => {
      setCollapsed(true);
      closeAnimTimerRef.current = null;
    }, 150);
  }

  const hasContent = text.trim().length > 0;

  if (collapsed) {
    return (
      <div className="flex items-center justify-between px-5 pt-0.5 pb-2">
        <button
          type="button"
          onClick={openNote}
          aria-expanded={false}
          aria-label="메모 열기"
          title="메모 열기"
          className="relative grid size-8 place-items-center rounded-xl bg-[#FFFBEB] text-[#D97706] shadow-[0_1px_2px_rgba(180,130,20,0.08)] ring-1 ring-[#FDE68A]/90 transition-transform duration-150 hover:scale-105 hover:bg-[#FEF3C7] active:scale-95 dark:bg-[#2A2518] dark:text-[#FBBF24] dark:ring-[#5A4B24]/80 dark:hover:bg-[#38301D]"
        >
          <StickyNote className="size-4" />
          {hasContent ? (
            <span
              className="absolute top-1 right-1 size-1.5 rounded-full bg-[#F59E0B] ring-2 ring-[#FFFBEB] dark:ring-[#2A2518]"
              aria-label="작성된 메모 있음"
            />
          ) : null}
        </button>
        {trailingAction ? (
          <div className="flex items-center">{trailingAction}</div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="px-5 pt-0.5 pb-2.5">
      <div
        className={cn(
          "origin-top-left rounded-2xl bg-[#FFFBEB] px-3 py-2 shadow-[0_1px_2px_rgba(180,130,20,0.06)] ring-1 ring-[#FDE68A]/90 transition-all duration-200 ease-out dark:bg-[#2A2518] dark:ring-[#5A4B24]/80",
          expandedVisual
            ? "translate-y-0 scale-100 opacity-100"
            : "-translate-y-1 scale-[0.96] opacity-0",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={closeNote}
            aria-expanded={true}
            className="flex min-w-0 items-center gap-1.5 text-left"
          >
            <StickyNote className="size-3.5 shrink-0 text-[#D97706] dark:text-[#FBBF24]" />
            <span className="text-[11px] font-bold tracking-tight text-[#92400E] dark:text-[#FDE68A]">
              메모
            </span>
            {saveState === "saving" ? (
              <span className="text-[10px] font-medium text-[#B45309]/70 dark:text-[#FCD34D]/60">
                저장 중…
              </span>
            ) : saveState === "saved" ? (
              <span className="text-[10px] font-medium text-[#B45309]/70 dark:text-[#FCD34D]/60">
                저장됨
              </span>
            ) : null}
          </button>

          <div className="flex shrink-0 items-center gap-1">
            {undoText !== null && !text ? (
              <button
                type="button"
                onClick={handleUndoClear}
                className="inline-flex h-6 items-center gap-1 rounded-md bg-[#FEF3C7] px-1.5 text-[10.5px] font-bold text-[#92400E] transition-colors hover:bg-[#FDE68A] dark:bg-[#3F341B] dark:text-[#FDE68A]"
              >
                <RotateCcw className="size-2.5" />
                되돌리기
              </button>
            ) : null}
            {text.length > 0 ? (
              <button
                type="button"
                onClick={handleClear}
                aria-label="메모 비우기"
                title="메모 비우기"
                className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[10.5px] font-semibold text-[#B45309]/80 transition-colors hover:bg-[#FEF3C7] hover:text-[#92400E] dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]"
              >
                <Eraser className="size-3" />
                비우기
              </button>
            ) : null}
            <button
              type="button"
              onClick={closeNote}
              aria-label="메모 접기"
              title="메모 접기"
              className="grid size-6 place-items-center rounded-md text-[#B45309]/75 transition-colors hover:bg-[#FEF3C7] hover:text-[#92400E] dark:text-[#FCD34D]/75 dark:hover:bg-[#3F341B]"
            >
              <ChevronUp className="size-3.5" />
            </button>
            {trailingAction}
          </div>
        </div>

        <textarea
          ref={textareaRef}
          value={text}
          rows={1}
          maxLength={5000}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={() => void flushSave(text)}
          placeholder="팀장님 1:30 자리로… 자유롭게 쓰고 지우는 메모장"
          aria-label="자유 메모장"
          className={cn(
            "mt-1 block w-full resize-none overflow-y-auto bg-transparent text-[13px] leading-[1.45] font-medium text-[#451A03] placeholder:font-normal placeholder:text-[#B45309]/45 focus:outline-none dark:text-[#FEF3C7] dark:placeholder:text-[#FCD34D]/35",
          )}
        />
      </div>
    </div>
  );
}
