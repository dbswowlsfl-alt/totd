"use client";

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronDown, Plus } from "lucide-react";
import { patchExamTaskLogStatus } from "@/lib/client-api";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type Chip = { id: string; name: string };

type Ctx = {
  task: Task;
  disabled?: boolean;
  currentLabel: string | null;
  labels: string[];
  historyOpen: boolean;
  addOpen: boolean;
  toggleAdd: () => void;
  closeAdd: () => void;
  showAllChips: boolean;
  setShowAllChips: (v: boolean) => void;
  recentChips: Chip[];
  otherChips: Chip[];
  hasChips: boolean;
  appendChip: (chipId: string) => Promise<void>;
  onPillPointerDown: () => void;
  onPillPointerUp: () => void;
  onPillClick: () => void;
  popoverId: string;
  anchorRef: React.RefObject<HTMLDivElement | null>;
};

const RecordCtx = createContext<Ctx | null>(null);

function useRecord() {
  const ctx = useContext(RecordCtx);
  if (!ctx) {
    throw new Error("ExamTaskRecord 컴포넌트는 Root 안에서만 쓸 수 있어요.");
  }
  return ctx;
}

type RootProps = {
  task: Task;
  statusChips: Chip[];
  chipNameById: Map<string, string>;
  disabled?: boolean;
  onUpdated: () => void | Promise<void>;
  children: ReactNode;
};

export function ExamTaskRecordRoot({
  task,
  statusChips,
  chipNameById,
  disabled,
  onUpdated,
  children,
}: RootProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [showAllChips, setShowAllChips] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);

  const log = task.examStatusLog ?? [];
  const labels = log.map((e) => chipNameById.get(e.chipId) ?? "?");
  const currentLabel = labels.length > 0 ? labels[labels.length - 1]! : null;

  const { recentChips, otherChips } = useMemo(() => {
    const seen = new Set<string>();
    const recentIds: string[] = [];
    for (let i = log.length - 1; i >= 0; i--) {
      const id = log[i]!.chipId;
      if (seen.has(id)) continue;
      seen.add(id);
      recentIds.push(id);
      if (recentIds.length >= 3) break;
    }
    const recent = recentIds
      .map((id) => statusChips.find((c) => c.id === id))
      .filter((c): c is Chip => Boolean(c));
    const recentIdSet = new Set(recent.map((c) => c.id));
    const other = statusChips.filter((c) => !recentIdSet.has(c.id));
    return { recentChips: recent, otherChips: other };
  }, [log, statusChips]);

  const openAdd = useCallback(() => {
    setAddOpen(true);
    setHistoryOpen(false);
    setShowAllChips(false);
  }, []);

  const closeAdd = useCallback(() => {
    setAddOpen(false);
    setShowAllChips(false);
  }, []);

  const toggleAdd = useCallback(() => {
    setAddOpen((v) => {
      if (!v) setHistoryOpen(false);
      else setShowAllChips(false);
      return !v;
    });
  }, []);

  useEffect(() => {
    if (!addOpen) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      const el = anchorRef.current;
      if (!el || !(e.target instanceof Node) || el.contains(e.target)) return;
      closeAdd();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
    };
  }, [addOpen, closeAdd]);

  async function appendChip(chipId: string) {
    await patchExamTaskLogStatus(task.id, chipId);
    closeAdd();
    await onUpdated();
  }

  function clearLongPressTimer() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  function onPillPointerDown() {
    if (disabled) return;
    longPressFired.current = false;
    clearLongPressTimer();
    longPressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      openAdd();
    }, 480);
  }

  function onPillPointerUp() {
    clearLongPressTimer();
  }

  function onPillClick() {
    if (longPressFired.current) {
      longPressFired.current = false;
      return;
    }
    setHistoryOpen((v) => !v);
    closeAdd();
  }

  const value: Ctx = {
    task,
    disabled,
    currentLabel,
    labels,
    historyOpen,
    addOpen,
    toggleAdd,
    closeAdd,
    showAllChips,
    setShowAllChips,
    recentChips,
    otherChips,
    hasChips: statusChips.length > 0,
    appendChip,
    onPillPointerDown,
    onPillPointerUp,
    onPillClick,
    popoverId,
    anchorRef,
  };

  return <RecordCtx.Provider value={value}>{children}</RecordCtx.Provider>;
}

const Anchor = forwardRef<HTMLDivElement, { children?: ReactNode }>(
  function Anchor({ children }, ref) {
    return (
      <div ref={ref} className="relative ml-0.5 flex shrink-0 items-center">
        {children}
      </div>
    );
  },
);

export function ExamTaskRecordStatusAddon() {
  const {
    disabled,
    hasChips,
    addOpen,
    toggleAdd,
    anchorRef,
    popoverId,
    recentChips,
    otherChips,
    showAllChips,
    setShowAllChips,
    appendChip,
    closeAdd,
  } = useRecord();

  if (!hasChips) return null;

  const primaryChips =
    recentChips.length > 0 ? recentChips : otherChips;

  return (
    <Anchor ref={anchorRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={toggleAdd}
        className={cn(
          "grid size-[22px] place-items-center rounded-[5px]",
          addOpen
            ? "bg-[var(--totd-soft)] text-[var(--totd-accent)] ring-1 ring-[var(--totd-accent)]/25"
            : "bg-white text-[#8B95A1] hover:bg-[var(--totd-soft)] hover:text-[var(--totd-accent)]",
        )}
        aria-expanded={addOpen}
        aria-controls={popoverId}
        title="기록 추가"
      >
        <Plus className="size-3" strokeWidth={2.5} />
      </button>
      {addOpen ? (
        <div
          id={popoverId}
          className="absolute top-full right-0 z-30 mt-1 w-[min(calc(100vw-2.5rem),200px)] rounded-xl bg-white p-1.5 shadow-[0_8px_24px_rgba(25,31,40,0.12)] ring-1 ring-[var(--totd-border)]"
        >
          <p className="mb-1 px-0.5 text-[9px] font-bold text-[#B0B8C1]">
            탭하면 바로 추가
          </p>
          <RecordChipGrid
            chips={primaryChips}
            disabled={disabled}
            onPick={(id) => void appendChip(id)}
          />
          {recentChips.length > 0 && otherChips.length > 0 ? (
            !showAllChips ? (
              <button
                type="button"
                onClick={() => setShowAllChips(true)}
                className="mt-1 w-full rounded-lg py-1 text-[10px] font-bold text-[#8B95A1] hover:bg-[var(--totd-gray-50)]"
              >
                더보기 ({otherChips.length})
              </button>
            ) : (
              <div className="mt-1 border-t border-[var(--totd-border)] pt-1">
                <RecordChipGrid
                  chips={otherChips}
                  disabled={disabled}
                  onPick={(id) => void appendChip(id)}
                />
                <button
                  type="button"
                  onClick={() => setShowAllChips(false)}
                  className="mt-0.5 w-full text-[10px] font-bold text-[#B0B8C1]"
                >
                  접기
                </button>
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </Anchor>
  );
}

/** 길면 앞(오래된 단계)을 … 로 숨기고 끝(최근)이 보이게 */
function StartEllipsis({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      dir="rtl"
      className={cn(
        "block min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-left",
        className,
      )}
    >
      <span dir="ltr" className="inline whitespace-nowrap">
        {text}
      </span>
    </span>
  );
}

export function ExamTaskRecordCurrentPill() {
  const {
    disabled,
    currentLabel,
    labels,
    historyOpen,
    onPillClick,
    onPillPointerDown,
    onPillPointerUp,
  } = useRecord();

  if (!currentLabel) return null;

  const chainText = labels.join(" → ");
  const showExpand =
    labels.length > 1 || chainText.length > 22;

  return (
    <div className="mt-1 flex w-full min-w-0 items-center gap-0.5">
      {!historyOpen ? (
        <div
          className={cn(
            "min-w-0 flex-1 rounded-md px-1.5 py-0.5",
            "bg-[var(--totd-soft)] text-[var(--totd-accent)] ring-1 ring-[var(--totd-accent)]/20",
          )}
          onPointerDown={onPillPointerDown}
          onPointerUp={onPillPointerUp}
          onPointerLeave={onPillPointerUp}
          onPointerCancel={onPillPointerUp}
          title="길게 눌러 기록 추가"
        >
          <StartEllipsis
            text={chainText}
            className="text-[10px] font-bold"
          />
        </div>
      ) : (
        <div className="min-w-0 flex-1" />
      )}
      {showExpand ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onPillClick}
          className={cn(
            "grid size-[22px] shrink-0 place-items-center rounded-[5px]",
            historyOpen
              ? "bg-[var(--totd-gray-100)] text-[#6B7684]"
              : "bg-[var(--totd-soft)] text-[var(--totd-accent)] ring-1 ring-[var(--totd-accent)]/20",
          )}
          aria-expanded={historyOpen}
          title={historyOpen ? "한 줄로 접기" : "전체 기록 보기"}
        >
          <ChevronDown
            className={cn(
              "size-3 transition-transform",
              historyOpen && "rotate-180",
            )}
          />
        </button>
      ) : null}
    </div>
  );
}

export function ExamTaskRecordHistory() {
  const { labels, historyOpen, task } = useRecord();
  if (!historyOpen || labels.length === 0) return null;

  return (
    <div className="mt-0.5 w-full rounded-lg bg-[var(--totd-card)] px-2 py-1.5 ring-1 ring-[var(--totd-border)]">
      <div className="flex flex-col gap-1">
        {labels.map((name, i) => {
          const isCurrent = i === labels.length - 1;
          return (
            <div
              key={`${task.id}-hist-${i}`}
              className="flex min-w-0 items-start gap-1.5"
            >
              <span className="mt-0.5 w-3 shrink-0 text-[9px] font-bold text-[#D1D6DB]">
                {i > 0 ? "→" : ""}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold break-words",
                  isCurrent
                    ? "bg-[var(--totd-soft)] text-[var(--totd-accent)] ring-1 ring-[var(--totd-accent)]/15"
                    : "bg-[var(--totd-gray-100)] text-[#8B95A1]",
                )}
              >
                {name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RecordChipGrid({
  chips,
  disabled,
  onPick,
}: {
  chips: Chip[];
  disabled?: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-0.5">
      {chips.map((c) => (
        <button
          key={c.id}
          type="button"
          disabled={disabled}
          onClick={() => onPick(c.id)}
          className="min-h-[28px] rounded-lg bg-[var(--totd-card)] px-1 py-0.5 text-[10px] leading-tight font-semibold break-words text-[#4E5968] hover:bg-[var(--totd-accent-soft)] hover:text-[var(--totd-accent-ink)] disabled:opacity-40"
        >
          {c.name}
        </button>
      ))}
    </div>
  );
}