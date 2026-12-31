"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { patchTask, saveExamTaskMemoPad } from "@/lib/client-api";
import { daysBeforeExam } from "@/lib/exam-prep-dates";
import { formatKoreanDateShort } from "@/lib/time";
import type { Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_CYCLE: TaskStatus[] = ["todo", "doing", "done"];
const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "대기",
  doing: "진행",
  done: "완료",
};

/** 빈 메모에 한 번에 넣는 진행 메모 뼈대 */
const MEMO_TEMPLATE = "- 링크: \n- 확인사항: \n- 다음 할 일: ";

const URL_RE = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;
const TRAILING_PUNCT_RE = /[.,;:!?)\]]+$/;

/** 메모 안의 URL을 클릭 가능한 링크로 (www.는 https:// 붙여서) */
export function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 !== 1) return <span key={i}>{part}</span>;
        const trailing = part.match(TRAILING_PUNCT_RE)?.[0] ?? "";
        const core = trailing ? part.slice(0, -trailing.length) : part;
        const href = /^www\./i.test(core) ? `https://${core}` : core;
        return (
          <span key={i}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[var(--totd-accent)] underline decoration-[var(--totd-accent)]/40 underline-offset-2 break-all hover:text-[var(--totd-blue-press)]"
            >
              {core}
            </a>
            {trailing}
          </span>
        );
      })}
    </>
  );
}

function latestMemo(task: Task): string {
  const log = task.memoLog ?? [];
  if (log.length === 0) return "";
  return log[log.length - 1]!.body;
}

function MemoPadCard({
  task,
  viewDate,
  busy,
  chipNameById,
  onRefresh,
  defaultOpen,
}: {
  task: Task;
  viewDate: string;
  busy?: boolean;
  chipNameById: Map<string, string>;
  onRefresh: () => void | Promise<void>;
  defaultOpen: boolean;
}) {
  const savedMemo = latestMemo(task);
  const linkMemo = (task.linkMemo ?? "").trim();
  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState(savedMemo);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveLabel, setSaveLabel] = useState<string | null>(null);

  const draftRef = useRef(draft);
  const dirtyRef = useRef(dirty);
  const savedRef = useRef(savedMemo);
  const timerRef = useRef<number | null>(null);

  // 서버에서 새 메모가 오면 (편집 중이 아닐 때만) 초안 동기화
  useEffect(() => {
    if (dirty || saving) return;
    if (savedRef.current === savedMemo) return;
    savedRef.current = savedMemo;
    draftRef.current = savedMemo;
    setDraft(savedMemo);
  }, [dirty, saving, savedMemo]);

  const flushSave = useCallback(async () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const value = draftRef.current;
    if (value.trim() === savedRef.current.trim()) {
      dirtyRef.current = false;
      setDirty(false);
      return;
    }
    setSaving(true);
    setSaveLabel("저장 중…");
    try {
      await saveExamTaskMemoPad(task.id, value);
      savedRef.current = value.trim();
      dirtyRef.current = false;
      setDirty(false);
      setSaveLabel("저장됨");
      void onRefresh();
    } catch {
      setSaveLabel("저장 실패 — 다시 입력해 주세요");
    } finally {
      setSaving(false);
    }
  }, [onRefresh, task.id]);

  const scheduleSave = useCallback(() => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void flushSave();
    }, 800);
  }, [flushSave]);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (saveLabel !== "저장됨") return;
    const id = window.setTimeout(() => setSaveLabel(null), 1600);
    return () => window.clearTimeout(id);
  }, [saveLabel]);

  /** 편집기를 닫는다 — 저장하지 않은 내용이 있으면 먼저 저장한 뒤 닫는다 */
  const closeEditor = useCallback(async () => {
    if (dirtyRef.current) await flushSave();
    setOpen(false);
  }, [flushSave]);

  /** 빈 메모에 템플릿을 넣고 기존 자동 저장 흐름을 그대로 태운다 */
  const insertTemplate = useCallback(() => {
    draftRef.current = MEMO_TEMPLATE;
    dirtyRef.current = true;
    setDraft(MEMO_TEMPLATE);
    setDirty(true);
    setSaveLabel("입력 중…");
    scheduleSave();
  }, [scheduleSave]);

  const checked = task.status === "done";
  const lastChipId = task.examStatusLog?.[task.examStatusLog.length - 1]?.chipId;
  const chipName = lastChipId ? chipNameById.get(lastChipId) : undefined;
  const previewText = dirty ? draft : savedMemo;
  const hasMemo = previewText.trim().length > 0;
  const dateForKey = task.day ?? viewDate;

  return (
    <li
      className={cn(
        "rounded-xl px-3 py-2 transition-colors",
        task.status === "doing"
          ? "bg-[var(--totd-soft)]"
          : task.status === "done"
            ? "bg-[var(--totd-gray-100)]"
            : "bg-[var(--totd-gray-50)]",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="flex h-8 shrink-0 items-center">
          <Checkbox
            checked={checked}
            disabled={busy}
            onCheckedChange={() =>
              void patchTask(
                task.id,
                checked ? "todo" : "done",
                dateForKey,
              ).then(onRefresh)
            }
            className="rounded-[5px] bg-white"
          />
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="min-w-0 flex-1 text-left"
        >
          <p
            className={cn(
              "text-[14px] leading-snug font-medium text-[#191F28]",
              checked && "text-[#6B7684] line-through",
            )}
          >
            {task.title}
          </p>
          {!open && hasMemo ? (
            <p className="mt-1 line-clamp-2 text-[12px] leading-snug break-words whitespace-pre-wrap text-[#4E5968]">
              <LinkifiedText text={previewText} />
            </p>
          ) : null}
          {!open && !hasMemo ? (
            <p className="mt-1 text-[11px] font-medium text-[#6B7684]">
              클릭해서 메모·링크 적기
            </p>
          ) : null}
        </button>
        <div className="inline-flex shrink-0 items-center rounded-lg bg-[var(--totd-gray-100)] p-1">
          {STATUS_CYCLE.map((status) => {
            const active = task.status === status;
            return (
              <button
                key={status}
                type="button"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  void patchTask(task.id, status, dateForKey).then(onRefresh);
                }}
                className={cn(
                  "inline-flex h-8 min-w-9 items-center justify-center rounded-md px-2 text-[11px] leading-none font-semibold",
                  active
                    ? status === "done"
                      ? "bg-[#E8F6F0] text-[#1D8560]"
                      : status === "doing"
                        ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)]"
                        : "bg-white text-[#333D4B] shadow-sm"
                    : "text-[#6B7684]",
                )}
              >
                {STATUS_LABEL[status]}
              </button>
            );
          })}
        </div>
      </div>

      {chipName ? (
        <p className="mt-1 pl-8 text-[11px] font-semibold text-[var(--totd-accent-ink)]">
          {chipName}
        </p>
      ) : null}

      {linkMemo ? (
        <p className="mt-1 pl-8 text-[11px] leading-snug break-all text-[#4E5968]">
          <span className="mr-1 font-semibold text-[#6B7684]">링크</span>
          <LinkifiedText text={linkMemo} />
        </p>
      ) : null}

      {open ? (
        <div className="mt-2 pl-8">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--totd-muted)]">
              메모
            </span>
            <button
              type="button"
              onClick={() => void closeEditor()}
              aria-label="메모 닫기"
              title="닫기 (Esc)"
              className="grid size-8 min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
            >
              <X className="size-4" />
            </button>
          </div>
          <textarea
            value={draft}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void closeEditor();
              }
            }}
            onChange={(e) => {
              const next = e.target.value;
              draftRef.current = next;
              dirtyRef.current = true;
              setDraft(next);
              setDirty(true);
              setSaveLabel("입력 중…");
              scheduleSave();
            }}
            onBlur={() => {
              if (dirtyRef.current) void flushSave();
            }}
            rows={3}
            maxLength={2000}
            placeholder="진행 메모·링크를 자유롭게 적어 주세요 (자동 저장)"
            className="min-h-[76px] w-full resize-y rounded-lg bg-white px-3 py-2 text-[12px] leading-relaxed text-[#191F28] outline-none placeholder:text-[#6B7684] focus:outline-2 focus:outline-solid focus:outline-[var(--totd-accent)]"
          />
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#6B7684]">
              {saveLabel ?? "바뀐 내용은 잠시 후 자동 저장돼요"}
            </span>
            {hasMemo ? (
              <span className="text-[11px] font-medium text-[#6B7684]">
                링크는 저장 후 클릭해서 열 수 있어요
              </span>
            ) : null}
          </div>
          {!hasMemo ? (
            <button
              type="button"
              onClick={insertTemplate}
              className="mt-2 inline-flex min-h-8 items-center rounded-lg bg-[var(--totd-gray-100)] px-3 py-2 text-[12px] font-medium text-[#4E5968] transition-colors hover:bg-[var(--totd-border)]"
            >
              템플릿 넣기
            </button>
          ) : null}
          {hasMemo ? (
            <div className="mt-2 rounded-lg bg-white px-3 py-2">
              <p className="text-[12px] leading-snug break-words whitespace-pre-wrap text-[#4E5968]">
                <LinkifiedText text={previewText} />
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

type Props = {
  tasks: Task[];
  viewDate: string;
  occurrenceDate: string | null;
  chipNameById: Map<string, string>;
  busy?: boolean;
  onRefresh: () => void | Promise<void>;
  onOpenSettings?: () => void;
};

function dayHeading(day: string, occurrenceDate: string | null): ReactNode {
  const base = formatKoreanDateShort(day);
  if (!occurrenceDate) return base;
  const diff = daysBeforeExam(occurrenceDate, day);
  const label =
    diff === 0 ? "D-Day" : diff > 0 ? `D-${diff}` : `D+${-diff}`;
  return (
    <span className="flex items-center gap-2">
      <span>{base}</span>
      <span
        className={cn(
          "rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums",
          diff === 0
            ? "bg-[#F04452] text-white"
            : diff > 0
              ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]"
              : "bg-[var(--totd-gray-100)] text-[#6B7684]",
        )}
      >
        {label}
      </span>
    </span>
  );
}

/**
 * 시험일 메모패드 뷰 — 회차 준비 기간의 시험 할 일을 날짜별로 모아 보여주고,
 * 할 일을 클릭하면 바로 아래에 자유 메모 텍스트패드를 펼쳐 자동 저장한다.
 */
export function ExamMemoPadView({
  tasks,
  viewDate,
  occurrenceDate,
  chipNameById,
  busy,
  onRefresh,
  onOpenSettings,
}: Props) {
  const groups = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      const key = t.day ?? "";
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, list]) => ({
        day,
        tasks: [...list].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
      }));
  }, [tasks]);

  const groupRefs = useRef(new Map<string, HTMLDivElement | null>());
  useEffect(() => {
    const el = groupRefs.current.get(viewDate);
    if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [viewDate]);

  if (tasks.length === 0) {
    return (
      <div className="rounded-2xl bg-[var(--totd-gray-50)] px-4 py-8 text-center">
        <p className="text-[14px] font-semibold text-[#191F28]">
          이 회차에 등록된 시험 할 일이 없어요
        </p>
        <p className="mt-1 text-[12px] text-[#6B7684]">
          {onOpenSettings ? (
            <>
              <button
                type="button"
                className="font-semibold text-[var(--totd-accent)] underline underline-offset-2"
                onClick={onOpenSettings}
              >
                설정
              </button>
              에서 요일을 배정한 뒤 「이 회차 할 일 가져오기」를 눌러 주세요.
            </>
          ) : (
            "설정에서 요일을 배정한 뒤 「이 회차 할 일 가져오기」를 눌러 주세요."
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map(({ day, tasks: dayTasks }) => {
        const isSelected = day === viewDate;
        return (
          <div
            key={day || "none"}
            ref={(el) => {
              groupRefs.current.set(day, el);
            }}
            className={cn(
              "rounded-2xl px-1 py-1 transition-colors",
              isSelected && "bg-[var(--totd-accent-wash-2)] outline-1 outline-solid outline-[var(--totd-accent-border)]",
            )}
          >
            <div className="mb-2 flex items-center justify-between gap-2 px-2">
              <p className="text-[12px] font-semibold text-[#4E5968]">
                {dayHeading(day, occurrenceDate)}
              </p>
              <span className="text-[11px] font-semibold text-[#6B7684] tabular-nums">
                {dayTasks.length}개
              </span>
            </div>
            <ul className="space-y-2">
              {dayTasks.map((task) => (
                <MemoPadCard
                  key={task.id}
                  task={task}
                  viewDate={viewDate}
                  busy={busy}
                  chipNameById={chipNameById}
                  onRefresh={onRefresh}
                  defaultOpen={isSelected && dayTasks.length <= 3}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
