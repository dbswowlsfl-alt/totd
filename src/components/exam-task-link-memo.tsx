"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Link2,
  MessageSquare,
  X,
} from "lucide-react";
import { patchExamTaskMemo, updateTaskDetails } from "@/lib/client-api";
import { formatKstDateTime } from "@/lib/time";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type RootProps = {
  task: Task;
  viewDate: string;
  disabled?: boolean;
  onRefresh: () => void | Promise<void>;
  children: ReactNode;
};

type Ctx = {
  task: Task;
  disabled?: boolean;
  viewDate: string;
  onRefresh: () => void | Promise<void>;
  linkEdit: boolean;
  setLinkEdit: (v: boolean) => void;
  linkDraft: string;
  setLinkDraft: (v: string) => void;
  copiedLink: boolean;
  copyLink: () => void;
  saveLink: () => Promise<void>;
  linkText: string;
  memoExpanded: boolean;
  setMemoExpanded: (v: boolean | ((p: boolean) => boolean)) => void;
  memoEditing: boolean;
  setMemoEditing: (v: boolean) => void;
  memoDraft: string;
  setMemoDraft: (v: string) => void;
  startMemoEdit: () => void;
  saveMemo: () => Promise<void>;
  currentMemo: string;
  memoLog: NonNullable<Task["memoLog"]>;
};

const LinkMemoCtx = createContext<Ctx | null>(null);

function useLinkMemo() {
  const ctx = useContext(LinkMemoCtx);
  if (!ctx) {
    throw new Error("ExamTaskLinkMemo는 Root 안에서만 사용할 수 있어요.");
  }
  return ctx;
}

function latestMemo(task: Task): string {
  const log = task.memoLog ?? [];
  if (log.length === 0) return "";
  return log[log.length - 1]!.body;
}

export function ExamTaskLinkMemoRoot({
  task,
  viewDate,
  disabled,
  onRefresh,
  children,
}: RootProps) {
  const [linkEdit, setLinkEdit] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [memoExpanded, setMemoExpanded] = useState(false);
  const [memoEditing, setMemoEditing] = useState(false);
  const [memoDraft, setMemoDraft] = useState("");

  const linkText = (task.linkMemo ?? "").trim();
  const currentMemo = latestMemo(task);
  const memoLog = task.memoLog ?? [];

  async function saveLink() {
    const next = linkDraft.trim().slice(0, 2000);
    setLinkEdit(false);
    await updateTaskDetails(task.id, { linkMemo: next }, viewDate);
    await onRefresh();
  }

  async function copyLink() {
    const value = linkText || linkDraft;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1500);
    } catch {
      /* ignore */
    }
  }

  function startMemoEdit() {
    setMemoDraft(currentMemo);
    setMemoEditing(true);
    setMemoExpanded(true);
  }

  async function saveMemo() {
    const next = memoDraft.trim().slice(0, 2000);
    setMemoEditing(false);
    setMemoDraft("");
    if (!next || next === currentMemo) return;
    await patchExamTaskMemo(task.id, next);
    await onRefresh();
  }

  const value: Ctx = {
    task,
    disabled,
    viewDate,
    onRefresh,
    linkEdit,
    setLinkEdit,
    linkDraft,
    setLinkDraft,
    copiedLink,
    copyLink,
    saveLink,
    linkText,
    memoExpanded,
    setMemoExpanded,
    memoEditing,
    setMemoEditing,
    memoDraft,
    setMemoDraft,
    startMemoEdit,
    saveMemo,
    currentMemo,
    memoLog,
  };

  return (
    <LinkMemoCtx.Provider value={value}>{children}</LinkMemoCtx.Provider>
  );
}

export function ExamTaskLinkMemoToolbarIcons() {
  const {
    disabled,
    task,
    linkEdit,
    setLinkEdit,
    setLinkDraft,
    linkText,
    memoEditing,
    setMemoEditing,
    setMemoDraft,
    memoExpanded,
    setMemoExpanded,
    startMemoEdit,
    currentMemo,
    memoLog,
  } = useLinkMemo();

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (linkEdit) {
            setLinkEdit(false);
            return;
          }
          setLinkDraft(task.linkMemo ?? "");
          setLinkEdit(true);
        }}
        className={cn(
          "grid size-[28px] place-items-center rounded-lg",
          linkText || linkEdit
            ? "text-[#0F766E] hover:bg-[#ECFDF5]"
            : "text-[#6B7684] hover:bg-white hover:text-[#4E5968]",
        )}
        title={linkText ? "링크/복붙 수정" : "링크/복붙 추가"}
        aria-label="링크/복붙"
      >
        <Link2 className="size-4" />
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (memoEditing) {
            setMemoEditing(false);
            setMemoDraft("");
            return;
          }
          if (!memoExpanded && (memoLog.length > 0 || currentMemo)) {
            setMemoExpanded(true);
            return;
          }
          startMemoEdit();
        }}
        className={cn(
          "grid size-[28px] place-items-center rounded-lg",
          currentMemo || memoEditing || memoExpanded
            ? "text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)]"
            : "text-[#6B7684] hover:bg-white hover:text-[#4E5968]",
        )}
        title={currentMemo ? "메모" : "메모 추가"}
        aria-label="메모"
      >
        <MessageSquare className="size-4" />
      </button>
    </>
  );
}

export function ExamTaskLinkMemoPanels() {
  const {
    disabled,
    linkEdit,
    setLinkEdit,
    linkDraft,
    setLinkDraft,
    saveLink,
    linkText,
    copiedLink,
    copyLink,
    memoExpanded,
    setMemoExpanded,
    memoEditing,
    setMemoEditing,
    memoDraft,
    setMemoDraft,
    startMemoEdit,
    saveMemo,
    currentMemo,
    memoLog,
    task,
  } = useLinkMemo();

  const showMemoBox =
    memoExpanded || memoEditing || memoLog.length > 0;

  return (
    <>
      {linkEdit ? (
        <div className="mt-2 flex w-full items-center gap-1">
          <input
            autoFocus
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void saveLink();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setLinkEdit(false);
              }
            }}
            maxLength={2000}
            placeholder="링크·텍스트 붙여넣기 · Enter 저장"
            className="h-8 min-w-0 flex-1 rounded-lg bg-[var(--totd-gray-100)] px-2 text-[12px] text-[#191F28] outline-none placeholder:text-[#6B7684] focus:bg-white focus:outline-2 focus:outline-solid focus:outline-[var(--totd-accent)]"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => void saveLink()}
            className="grid size-8 place-items-center rounded-lg text-[var(--totd-accent)] hover:bg-[var(--totd-soft)]"
            aria-label="저장"
          >
            <Check className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setLinkEdit(false)}
            className="grid size-8 place-items-center rounded-lg text-[#6B7684] hover:bg-[var(--totd-gray-100)]"
            aria-label="취소"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : linkText ? (
        <div className="mt-2 flex w-full items-start gap-1">
          <p className="min-w-0 flex-1 break-all text-[12px] leading-snug text-[#4E5968]">
            {linkText}
          </p>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-[#6B7684] hover:bg-[var(--totd-gray-100)]"
            aria-label="복사"
          >
            {copiedLink ? (
              <Check className="size-4 text-[#1D8560]" />
            ) : (
              <Copy className="size-4" />
            )}
          </button>
        </div>
      ) : null}

      {showMemoBox ? (
        <div className="mt-2 w-full rounded-lg bg-[var(--totd-gray-50)]">
          <div className="flex items-center gap-1 pr-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setMemoExpanded((v) => !v)}
              className="flex min-h-8 min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left"
            >
              <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[#4E5968]">
                {currentMemo || "메모 없음"}
              </span>
              {memoLog.length > 1 ? (
                <span className="text-[11px] font-semibold text-[#6B7684]">
                  {memoLog.length}건
                </span>
              ) : null}
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-[#6B7684] transition-transform",
                  memoExpanded && "rotate-180",
                )}
              />
            </button>
            {memoExpanded ? (
              <button
                type="button"
                onClick={() => {
                  setMemoEditing(false);
                  setMemoDraft("");
                  setMemoExpanded(false);
                }}
                aria-label="메모 닫기"
                title="닫기 (Esc)"
                className="grid size-8 min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>

          {memoExpanded ? (
            <div
              className="px-2 pb-2"
              onKeyDown={(e) => {
                if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
                if (memoEditing) {
                  e.preventDefault();
                  setMemoEditing(false);
                  setMemoDraft("");
                } else {
                  e.preventDefault();
                  setMemoExpanded(false);
                }
              }}
            >
              {memoLog.length > 0 ? (
                <ul className="mb-2 max-h-32 space-y-2 overflow-y-auto">
                  {memoLog.map((entry, i) => (
                    <li
                      key={`${task.id}-memo-${entry.at}-${i}`}
                      className={cn(
                        "rounded-lg px-2 py-2 text-[12px] leading-snug break-words",
                        i === memoLog.length - 1
                          ? "bg-[var(--totd-accent-soft)] text-[#4E5968]"
                          : "bg-[var(--totd-gray-100)] text-[#6B7684]",
                      )}
                    >
                      <p className="whitespace-pre-wrap">{entry.body}</p>
                      <p className="mt-1 text-[11px] font-medium text-[#6B7684]">
                        {formatKstDateTime(new Date(entry.at).toISOString())}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-2 text-[12px] text-[#6B7684]">
                  저장한 메모가 여기 쌓입니다.
                </p>
              )}

              {memoEditing ? (
                <div className="flex items-end gap-1">
                  <textarea
                    autoFocus
                    value={memoDraft}
                    onChange={(e) => setMemoDraft(e.target.value)}
                    maxLength={2000}
                    rows={2}
                    placeholder="메모 입력 · 저장 시 히스토리에 추가"
                    className="min-h-[52px] min-w-0 flex-1 resize-y rounded-lg bg-white px-2 py-2 text-[12px] text-[#191F28] outline-none placeholder:text-[#6B7684] focus:outline-2 focus:outline-solid focus:outline-[var(--totd-accent)]"
                  />
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void saveMemo()}
                      className="grid size-8 place-items-center rounded-lg bg-[var(--totd-accent)] text-white"
                      aria-label="메모 저장"
                    >
                      <Check className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMemoEditing(false);
                        setMemoDraft("");
                      }}
                      className="grid size-8 place-items-center rounded-lg text-[#6B7684]"
                      aria-label="취소"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={startMemoEdit}
                  className="min-h-8 w-full rounded-lg py-2 text-[12px] font-semibold text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)]"
                >
                  메모 추가/수정
                </button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}