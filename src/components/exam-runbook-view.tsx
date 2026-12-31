"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { LinkifiedText } from "@/components/exam-memo-pad-view";
import { Checkbox } from "@/components/ui/checkbox";
import {
  createExamRunbookItemApi,
  deleteExamRunbookItemApi,
  fetchExamRunbook,
  importExamRunbookTsvApi,
  reorderExamRunbookItemsApi,
  saveExamRunbookMemoApi,
  setExamRunbookCheckApi,
  updateExamRunbookItemApi,
  type ExamRunbookCheckDto,
  type ExamRunbookFieldsDto,
  type ExamRunbookItemDto,
} from "@/lib/client-api";
import {
  EXAM_RUNBOOK_PHASES,
  EXAM_RUNBOOK_PHASE_LABEL,
  parseRunbookTsv,
  type ExamRunbookPhase,
} from "@/lib/exam-runbook";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";

const FIELD_CLASS =
  "w-full rounded-lg border border-[#E5E8EB] bg-white px-2.5 py-1.5 text-[12px] leading-snug text-[#191F28] outline-none placeholder:text-[#B0B8C1] focus:border-[#3182F6]";

const SMALL_BTN =
  "inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[12px] font-semibold transition-colors disabled:opacity-40";

async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }
}

function toFields(item: ExamRunbookItemDto): ExamRunbookFieldsDto {
  return {
    phase: item.phase,
    area: item.area,
    timeLabel: item.timeLabel,
    title: item.title,
    linksText: item.linksText,
    templateCopyText: item.templateCopyText,
    note: item.note,
  };
}

// ---------------------------------------------------------------------------
// 항목 추가/수정 폼
// ---------------------------------------------------------------------------

function ItemForm({
  initial,
  defaultPhase,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: ExamRunbookFieldsDto;
  defaultPhase: ExamRunbookPhase;
  submitLabel: string;
  busy: boolean;
  onSubmit: (value: ExamRunbookFieldsDto) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [value, setValue] = useState<ExamRunbookFieldsDto>(
    initial ?? {
      phase: defaultPhase,
      area: "",
      timeLabel: "",
      title: "",
      linksText: "",
      templateCopyText: "",
      note: "",
    },
  );

  const set = <K extends keyof ExamRunbookFieldsDto>(
    key: K,
    next: ExamRunbookFieldsDto[K],
  ) => setValue((prev) => ({ ...prev, [key]: next }));

  const canSubmit = value.title.trim().length > 0 && !busy;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    void onSubmit({ ...value, title: value.title.trim() });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-2 rounded-xl border border-[#DCEBFF] bg-[#F8FBFF] p-3"
    >
      <div className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
        <label className="text-[11px] font-semibold text-[#8B95A1]">단계</label>
        <select
          value={value.phase}
          onChange={(e) => set("phase", e.target.value as ExamRunbookPhase)}
          className={FIELD_CLASS}
        >
          {EXAM_RUNBOOK_PHASES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <label className="text-[11px] font-semibold text-[#8B95A1]">영역</label>
        <input
          value={value.area}
          onChange={(e) => set("area", e.target.value)}
          maxLength={80}
          placeholder="예: 영역"
          className={FIELD_CLASS}
        />
        <label className="text-[11px] font-semibold text-[#8B95A1]">시간</label>
        <input
          value={value.timeLabel}
          onChange={(e) => set("timeLabel", e.target.value)}
          maxLength={80}
          placeholder="예: 17:00~17:10 (선택)"
          className={FIELD_CLASS}
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-[#8B95A1]">
          항목
        </label>
        <textarea
          value={value.title}
          onChange={(e) => set("title", e.target.value)}
          rows={2}
          maxLength={2000}
          placeholder={"예: 항목명 (여러 줄 입력 가능)"}
          className={cn(FIELD_CLASS, "resize-y")}
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-[#8B95A1]">
          링크 (한 줄에 하나씩, 선택)
        </label>
        <textarea
          value={value.linksText}
          onChange={(e) => set("linksText", e.target.value)}
          rows={2}
          maxLength={4000}
          placeholder="https://example.com"
          className={cn(FIELD_CLASS, "resize-y break-all")}
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-[#8B95A1]">
          복사 문구 (선택 — 저장하면 [복사] 버튼이 생겨요)
        </label>
        <textarea
          value={value.templateCopyText}
          onChange={(e) => set("templateCopyText", e.target.value)}
          rows={2}
          maxLength={4000}
          placeholder="예: 자주 쓰는 메시지 문구"
          className={cn(FIELD_CLASS, "resize-y")}
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-[#8B95A1]">
          비고·주의 (선택)
        </label>
        <input
          value={value.note}
          onChange={(e) => set("note", e.target.value)}
          maxLength={2000}
          placeholder="예: 주의할 점"
          className={FIELD_CLASS}
        />
      </div>
      <div className="flex justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className={cn(SMALL_BTN, "bg-white text-[#6B7684] ring-1 ring-[#E5E8EB]")}
        >
          취소
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className={cn(SMALL_BTN, "bg-[#3182F6] text-white")}
        >
          {busy ? "저장 중…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 항목 1행
// ---------------------------------------------------------------------------

function RunbookItemRow({
  item,
  check,
  editMode,
  busy,
  copied,
  onToggle,
  onCopy,
  onMemo,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  item: ExamRunbookItemDto;
  check: ExamRunbookCheckDto | undefined;
  editMode: boolean;
  busy: boolean;
  copied: boolean;
  onToggle: () => void;
  onCopy: () => void;
  onMemo: (memo: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const checked = Boolean(check?.checked);
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoDraft, setMemoDraft] = useState(check?.memo ?? "");
  const linkLines = useMemo(
    () =>
      item.linksText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [item.linksText],
  );

  function openMemo() {
    setMemoDraft(check?.memo ?? "");
    setMemoOpen(true);
  }

  function commitMemo() {
    setMemoOpen(false);
    const next = memoDraft.trim();
    if (next !== (check?.memo ?? "").trim()) onMemo(next);
  }

  return (
    <li
      className={cn(
        "rounded-xl border px-2.5 py-2 transition-colors",
        checked
          ? "border-transparent bg-[#F9FAFB]"
          : "border-[#F2F4F6] bg-white",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="flex h-[24px] shrink-0 items-center">
          <Checkbox
            checked={checked}
            disabled={busy}
            onCheckedChange={onToggle}
            aria-label={`${item.title.split("\n")[0]} 완료 체크`}
            className="size-[16px] shrink-0 rounded-[5px] border-[#D1D6DB] bg-white data-checked:border-[#3182F6] data-checked:bg-[#3182F6]"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1.5">
            {item.timeLabel ? (
              <span className="mt-0.5 shrink-0 rounded-md bg-[#EDF5FF] px-1.5 py-0.5 text-[11px] leading-none font-semibold whitespace-nowrap text-[#3182F6] tabular-nums">
                {item.timeLabel}
              </span>
            ) : null}
            <p
              className={cn(
                "min-w-0 flex-1 text-[14px] leading-snug font-medium break-words whitespace-pre-wrap text-[#191F28]",
                checked && "text-[#8B95A1] line-through",
              )}
            >
              {item.title}
            </p>
          </div>

          {item.note ? (
            <p className="mt-1.5 rounded-lg bg-[#FFF8F0] px-2 py-1.5 text-[12px] leading-snug font-medium break-words whitespace-pre-wrap text-[#B26A00]">
              ⚠ {item.note}
            </p>
          ) : null}

          {linkLines.length > 0 ? (
            <div className="mt-1 space-y-0.5 pl-0.5">
              {linkLines.map((line, i) => (
                <p
                  key={i}
                  className="text-[12px] leading-snug break-all text-[#4E5968]"
                >
                  <LinkifiedText text={line} />
                </p>
              ))}
            </div>
          ) : null}

          {item.templateCopyText ? (
            <div className="mt-1.5 flex items-start gap-2 rounded-lg bg-[#F7F8FA] px-2.5 py-2">
              <p className="min-w-0 flex-1 text-[12px] leading-snug break-words whitespace-pre-wrap text-[#4E5968]">
                {item.templateCopyText}
              </p>
              <button
                type="button"
                onClick={onCopy}
                title="복사 문구 복사"
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors",
                  copied
                    ? "bg-[#E8F6F0] text-[#1D8560]"
                    : "bg-white text-[#3182F6] ring-1 ring-[#E5E8EB] hover:bg-[#EBF4FF]",
                )}
              >
                {copied ? (
                  <Check className="size-3" />
                ) : (
                  <Copy className="size-3" />
                )}
                {copied ? "복사됨" : "복사"}
              </button>
            </div>
          ) : null}

          <div className="mt-1.5">
            {memoOpen ? (
              <textarea
                autoFocus
                value={memoDraft}
                onChange={(e) => setMemoDraft(e.target.value)}
                onBlur={commitMemo}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setMemoDraft(check?.memo ?? "");
                    setMemoOpen(false);
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder="이 회차 메모 (칸을 벗어나면 저장)"
                className="w-full resize-y rounded-lg border-0 bg-[#F7F8FA] px-2 py-1.5 text-[12px] leading-snug text-[#191F28] ring-1 ring-[#E8EBEE] outline-none placeholder:text-[#B0B8C1] focus:bg-white focus:ring-[#3182F6]"
              />
            ) : check?.memo ? (
              <button
                type="button"
                onClick={openMemo}
                className="flex w-full items-start gap-1 text-left text-[12px] leading-snug break-words whitespace-pre-wrap text-[#6B7684]"
              >
                <span className="shrink-0 font-semibold text-[#8B95A1]">
                  메모
                </span>
                <span className="min-w-0 flex-1">{check.memo}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openMemo}
                className="text-[11px] font-medium text-[#B0B8C1] transition-colors hover:text-[#3182F6]"
              >
                + 메모
              </button>
            )}
          </div>
        </div>

        {editMode ? (
          <div className="flex shrink-0 flex-col items-center gap-0.5">
            <button
              type="button"
              disabled={!canMoveUp || busy}
              onClick={onMoveUp}
              aria-label="위로"
              title="위로"
              className="grid size-6 place-items-center rounded-md text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] hover:text-[#3182F6] disabled:opacity-30"
            >
              <ArrowUp className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown || busy}
              onClick={onMoveDown}
              aria-label="아래로"
              title="아래로"
              className="grid size-6 place-items-center rounded-md text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] hover:text-[#3182F6] disabled:opacity-30"
            >
              <ArrowDown className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onEdit}
              aria-label="수정"
              title="수정"
              className="grid size-6 place-items-center rounded-md text-[#8B95A1] transition-colors hover:bg-[#F2F4F6] hover:text-[#3182F6] disabled:opacity-30"
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              aria-label="삭제"
              title="삭제"
              className="grid size-6 place-items-center rounded-md text-[#8B95A1] transition-colors hover:bg-[#FFF1F1] hover:text-[#F04452] disabled:opacity-30"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// 시트 붙여넣기(TSV) 모달
// ---------------------------------------------------------------------------

function TsvImportDialog({
  defaultPhase,
  busy,
  onClose,
  onImport,
}: {
  defaultPhase: ExamRunbookPhase;
  busy: boolean;
  onClose: () => void;
  onImport: (tsv: string, phase: ExamRunbookPhase) => void | Promise<void>;
}) {
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<ExamRunbookPhase>(defaultPhase);

  const parsed = useMemo(() => parseRunbookTsv(text, phase), [text, phase]);
  const preview = parsed.rows.slice(0, 4);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal
      aria-label="시트 붙여넣기(TSV)"
      onClick={onClose}
    >
      <div
        className="flex max-h-[min(90vh,680px)] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#F2F4F6] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[#191F28]">
              시트 붙여넣기(TSV)
            </h2>
            <p className="mt-0.5 text-[12px] text-[#8B95A1]">
              스프레드시트에서 복사한 표를 그대로 붙여 넣으면 선택한 단계에
              항목이 추가돼요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#8B95A1] hover:bg-[#F2F4F6]"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <ul className="mb-2 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-[#6B7684]">
            <li>
              머리글 행이 있으면 열 순서는 자유예요 (단계·영역·항목·링크·비고·시간·복사문구).
            </li>
            <li>
              머리글이 없으면{" "}
              <span className="font-semibold text-[#4E5968]">
                단계 · 영역 · 항목 · 링크 · 비고 · 시간 · 복사문구
              </span>{" "}
              순서로 읽어요.
            </li>
            <li>
              단계 표기: 시험일 전 · 시험일 당일 · D+1 · D+2 · 점수발표일
              (또는 pre · day · d1 · d2 · result)
            </li>
            <li>
              단계 칸이 비어 있으면 위 행의 단계를 이어 받고, 처음부터 비어
              있으면 아래에서 고른 단계로 넣어요.
            </li>
          </ul>

          <label className="mb-1 block text-[11px] font-semibold text-[#8B95A1]">
            단계가 비어 있을 때 넣을 기본 단계
          </label>
          <select
            value={phase}
            onChange={(e) => setPhase(e.target.value as ExamRunbookPhase)}
            className={cn(FIELD_CLASS, "mb-2")}
          >
            {EXAM_RUNBOOK_PHASES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={
              "단계\t영역\t항목\t링크\t비고\t시간\t복사문구\n시험일 전\t예: 영역\t예: 항목명\thttps://example.com\t\t17:00~17:10\t"
            }
            className={cn(
              FIELD_CLASS,
              "resize-y font-mono text-[11px] leading-relaxed",
            )}
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#3182F6] tabular-nums">
              인식된 항목 {parsed.rows.length}개
              {parsed.skipped > 0 ? ` · 건너뜀 ${parsed.skipped}개` : ""}
            </span>
          </div>

          {preview.length > 0 ? (
            <ul className="mt-2 space-y-1 rounded-xl bg-[#F9FAFB] px-3 py-2">
              {preview.map((row, i) => (
                <li
                  key={i}
                  className="flex items-start gap-1.5 text-[11px] leading-snug text-[#4E5968]"
                >
                  <span className="shrink-0 rounded bg-[#EDF5FF] px-1.5 py-0.5 font-semibold whitespace-nowrap text-[#3182F6]">
                    {EXAM_RUNBOOK_PHASE_LABEL[row.phase]}
                  </span>
                  <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">
                    {row.title}
                  </span>
                </li>
              ))}
              {parsed.rows.length > preview.length ? (
                <li className="text-[11px] text-[#B0B8C1]">
                  …외 {parsed.rows.length - preview.length}개
                </li>
              ) : null}
            </ul>
          ) : null}

          <button
            type="button"
            disabled={busy || parsed.rows.length === 0}
            onClick={() => void onImport(text, phase)}
            className="mt-3 w-full rounded-xl bg-[#3182F6] py-2.5 text-[13px] font-semibold text-white disabled:opacity-40"
          >
            {busy
              ? "가져오는 중…"
              : `${parsed.rows.length}개 항목 가져오기`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 메인 뷰
// ---------------------------------------------------------------------------

type Props = {
  programId: string;
  /** 시험 회차일 (예: 시험일 날짜) — 체크 상태는 회차마다 따로 저장된다 */
  occurrenceDate: string;
  setError: (message: string | null) => void;
};

export function ExamRunbookView({ programId, occurrenceDate, setError }: Props) {
  const [items, setItems] = useState<ExamRunbookItemDto[]>([]);
  const [checkMap, setCheckMap] = useState<Map<string, ExamRunbookCheckDto>>(
    () => new Map(),
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activePhase, setActivePhase] = useState<ExamRunbookPhase>("pre");
  const [collapsedAreas, setCollapsedAreas] = useState<Set<string>>(
    () => new Set(),
  );
  const [editMode, setEditMode] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tsvOpen, setTsvOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const data = await fetchExamRunbook(programId, occurrenceDate);
    setItems(data.items);
    const map = new Map<string, ExamRunbookCheckDto>();
    for (const c of data.checks) map.set(c.itemId, c);
    setCheckMap(map);
  }, [programId, occurrenceDate]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchExamRunbook(programId, occurrenceDate);
        if (cancelled) return;
        setItems(data.items);
        const map = new Map<string, ExamRunbookCheckDto>();
        for (const c of data.checks) map.set(c.itemId, c);
        setCheckMap(map);
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "런북을 불러오지 못했어요.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [programId, occurrenceDate, setError]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 1600);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  const itemsByPhase = useMemo(() => {
    const map = new Map<ExamRunbookPhase, ExamRunbookItemDto[]>();
    for (const p of EXAM_RUNBOOK_PHASES) map.set(p.id, []);
    for (const item of items) {
      const list = map.get(item.phase);
      if (list) list.push(item);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return map;
  }, [items]);

  const phaseStats = useCallback(
    (phase: ExamRunbookPhase) => {
      const list = itemsByPhase.get(phase) ?? [];
      const done = list.filter((it) => checkMap.get(it.id)?.checked).length;
      return { done, total: list.length };
    },
    [itemsByPhase, checkMap],
  );

  const areaGroups = useMemo(() => {
    const list = itemsByPhase.get(activePhase) ?? [];
    const map = new Map<string, ExamRunbookItemDto[]>();
    for (const item of list) {
      const key = item.area.trim() || "공통";
      const group = map.get(key);
      if (group) group.push(item);
      else map.set(key, [item]);
    }
    return Array.from(map.entries()).map(([area, groupItems]) => ({
      area,
      items: groupItems,
      done: groupItems.filter((it) => checkMap.get(it.id)?.checked).length,
    }));
  }, [itemsByPhase, activePhase, checkMap]);

  const activeList = itemsByPhase.get(activePhase) ?? [];

  async function withBusy(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function toggleCheck(item: ExamRunbookItemDto) {
    const prev = checkMap.get(item.id);
    const next = !(prev?.checked ?? false);
    setCheckMap((m) => {
      const n = new Map(m);
      n.set(item.id, {
        itemId: item.id,
        occurrenceDate,
        checked: next,
        memo: prev?.memo ?? "",
        checkedAt: next ? new Date().toISOString() : null,
      });
      return n;
    });
    try {
      const saved = await setExamRunbookCheckApi(
        item.id,
        occurrenceDate,
        next,
      );
      setCheckMap((m) => {
        const n = new Map(m);
        n.set(item.id, saved);
        return n;
      });
    } catch (e) {
      setCheckMap((m) => {
        const n = new Map(m);
        if (prev) n.set(item.id, prev);
        else n.delete(item.id);
        return n;
      });
      setError(e instanceof Error ? e.message : "체크 저장 실패");
    }
  }

  async function saveMemo(itemId: string, memo: string) {
    try {
      const saved = await saveExamRunbookMemoApi(
        itemId,
        occurrenceDate,
        memo,
      );
      setCheckMap((m) => {
        const n = new Map(m);
        n.set(itemId, saved);
        return n;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "메모 저장 실패");
    }
  }

  async function createItem(value: ExamRunbookFieldsDto) {
    await withBusy(async () => {
      const item = await createExamRunbookItemApi({ programId, ...value });
      setItems((prev) => [...prev, item]);
      setActivePhase(item.phase);
      setAdding(false);
      setToast("항목을 추가했어요");
    });
  }

  async function updateItem(id: string, value: ExamRunbookFieldsDto) {
    await withBusy(async () => {
      const item = await updateExamRunbookItemApi({ id, ...value });
      setItems((prev) => prev.map((it) => (it.id === id ? item : it)));
      setActivePhase(item.phase);
      setEditingId(null);
      setToast("수정했어요");
    });
  }

  async function deleteItem(item: ExamRunbookItemDto) {
    const firstLine = item.title.split("\n")[0] ?? item.title;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`「${firstLine}」 항목을 삭제할까요?`)
    ) {
      return;
    }
    await withBusy(async () => {
      await deleteExamRunbookItemApi(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      setCheckMap((m) => {
        const n = new Map(m);
        n.delete(item.id);
        return n;
      });
      setToast("삭제했어요");
    });
  }

  async function moveItem(item: ExamRunbookItemDto, dir: -1 | 1) {
    if (busy) return;
    const list = itemsByPhase.get(item.phase) ?? [];
    const idx = list.findIndex((it) => it.id === item.id);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= list.length) return;
    const next = [...list];
    [next[idx], next[swap]] = [next[swap]!, next[idx]!];
    const orderById = new Map(next.map((it, i) => [it.id, i]));
    const prevItems = items;
    setItems((prev) =>
      prev.map((it) =>
        it.phase === item.phase && orderById.has(it.id)
          ? { ...it, sortOrder: orderById.get(it.id)! }
          : it,
      ),
    );
    try {
      await reorderExamRunbookItemsApi(
        programId,
        item.phase,
        next.map((it) => it.id),
      );
    } catch (e) {
      setItems(prevItems);
      setError(e instanceof Error ? e.message : "순서 저장 실패");
    }
  }

  async function importTsv(tsv: string, phase: ExamRunbookPhase) {
    await withBusy(async () => {
      const firstPhase = parseRunbookTsv(tsv, phase).rows[0]?.phase ?? phase;
      const res = await importExamRunbookTsvApi(programId, tsv, phase);
      await reload();
      setActivePhase(firstPhase);
      setTsvOpen(false);
      const skippedText =
        res.skipped > 0 ? ` (${res.skipped}개 건너뜀)` : "";
      setToast(`${res.imported}개 항목을 가져왔어요${skippedText}`);
    });
  }

  async function copyTemplate(item: ExamRunbookItemDto) {
    try {
      await copyToClipboard(item.templateCopyText);
      setCopiedId(item.id);
    } catch {
      setError("클립보드에 복사하지 못했어요.");
    }
  }

  function toggleArea(key: string) {
    setCollapsedAreas((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center py-10 text-[13px] text-[#8B95A1]">
        불러오는 중…
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 상단 툴바 */}
      <div className="mb-2 flex min-h-[40px] shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[15px] font-bold tracking-tight text-[#191F28]">
            시험일 런북
          </p>
          <p className="text-[11px] font-medium text-[#8B95A1]">
            {formatKoreanDateShort(occurrenceDate)} 회차 기준 · 체크는 회차마다
            따로 저장돼요
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => {
              setEditMode((v) => !v);
              setEditingId(null);
            }}
            aria-pressed={editMode}
            className={cn(
              SMALL_BTN,
              editMode
                ? "bg-[#191F28] text-white"
                : "bg-white text-[#4E5968] ring-1 ring-[#E5E8EB] hover:bg-[#F2F4F6]",
            )}
          >
            {editMode ? "편집 완료" : "편집"}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setAdding(true);
            }}
            className={cn(SMALL_BTN, "bg-[#3182F6] text-white")}
          >
            <Plus className="size-3.5" />
            항목 추가
          </button>
          <button
            type="button"
            onClick={() => setTsvOpen(true)}
            className={cn(
              SMALL_BTN,
              "bg-white text-[#4E5968] ring-1 ring-[#E5E8EB] hover:bg-[#F2F4F6]",
            )}
          >
            시트 붙여넣기(TSV)
          </button>
        </div>
      </div>

      {/* 5단계 pills */}
      <div className="mb-3 flex min-h-[38px] shrink-0 gap-1.5 overflow-x-auto pb-0.5">
        {EXAM_RUNBOOK_PHASES.map((p) => {
          const stats = phaseStats(p.id);
          const active = activePhase === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActivePhase(p.id);
                setAdding(false);
                setEditingId(null);
              }}
              aria-pressed={active}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-2 text-[12px] font-semibold transition-colors",
                active
                  ? "bg-[#3182F6] text-white"
                  : "bg-[#F2F4F6] text-[#6B7684] hover:bg-[#E5E8EB]",
              )}
            >
              <span>{p.label}</span>
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums",
                  active
                    ? "bg-white/25 text-white"
                    : "bg-white text-[#8B95A1]",
                )}
              >
                완료 {stats.done}/{stats.total}
              </span>
            </button>
          );
        })}
      </div>

      {toast ? (
        <p className="mb-2 shrink-0 rounded-xl bg-[#EDF5FF] px-3 py-2 text-center text-[12px] font-semibold text-[#3182F6]">
          {toast}
        </p>
      ) : null}

      {/* 본문 */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5 pb-4">
        {adding ? (
          <ItemForm
            key="add"
            defaultPhase={activePhase}
            submitLabel="추가"
            busy={busy}
            onSubmit={createItem}
            onCancel={() => setAdding(false)}
          />
        ) : null}

        {items.length === 0 && !adding ? (
          <div className="rounded-2xl bg-[#F9FAFB] px-4 py-10 text-center">
            <p className="text-[14px] font-bold text-[#191F28]">
              런북이 비어 있어요
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-[#8B95A1]">
              <span className="font-semibold text-[#4E5968]">
                + 항목 추가
              </span>
              로 하나씩 만들거나,
              <br />
              스프레드시트를 복사해{" "}
              <span className="font-semibold text-[#4E5968]">
                시트 붙여넣기(TSV)
              </span>
              로 한 번에 채워 보세요.
            </p>
            <div className="mt-4 flex justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setAdding(true)}
                className={cn(SMALL_BTN, "bg-[#3182F6] text-white")}
              >
                <Plus className="size-3.5" />
                항목 추가
              </button>
              <button
                type="button"
                onClick={() => setTsvOpen(true)}
                className={cn(
                  SMALL_BTN,
                  "bg-white text-[#4E5968] ring-1 ring-[#E5E8EB] hover:bg-[#F2F4F6]",
                )}
              >
                시트 붙여넣기(TSV)
              </button>
            </div>
          </div>
        ) : null}

        {items.length > 0 && areaGroups.length === 0 && !adding ? (
          <div className="rounded-2xl bg-[#F9FAFB] px-4 py-6 text-center">
            <p className="text-[13px] font-semibold text-[#191F28]">
              {EXAM_RUNBOOK_PHASE_LABEL[activePhase]} 단계에는 아직 항목이
              없어요
            </p>
            <p className="mt-1 text-[12px] text-[#8B95A1]">
              「+ 항목 추가」로 하나씩 만들거나 「시트 붙여넣기(TSV)」로 한 번에
              채워 보세요.
            </p>
            <div className="mt-3 flex justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setAdding(true)}
                className={cn(SMALL_BTN, "bg-[#3182F6] text-white")}
              >
                <Plus className="size-3.5" />
                항목 추가
              </button>
              <button
                type="button"
                onClick={() => setTsvOpen(true)}
                className={cn(
                  SMALL_BTN,
                  "bg-white text-[#4E5968] ring-1 ring-[#E5E8EB] hover:bg-[#F2F4F6]",
                )}
              >
                시트 붙여넣기(TSV)
              </button>
            </div>
          </div>
        ) : null}

        {areaGroups.map((group) => {
          const groupKey = `${activePhase}:${group.area}`;
          const isCollapsed = collapsedAreas.has(groupKey);
          return (
            <section
              key={groupKey}
              className="rounded-2xl border border-[#F2F4F6] bg-white"
            >
              <button
                type="button"
                onClick={() => toggleArea(groupKey)}
                aria-expanded={!isCollapsed}
                className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <ChevronDown
                    className={cn(
                      "size-3.5 shrink-0 text-[#8B95A1] transition-transform",
                      isCollapsed && "-rotate-90",
                    )}
                  />
                  <span className="truncate text-[13px] font-bold text-[#191F28]">
                    {group.area}
                  </span>
                  <span className="shrink-0 rounded-md bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] leading-none font-semibold text-[#8B95A1] tabular-nums">
                    {group.items.length}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] font-semibold text-[#8B95A1] tabular-nums">
                  완료 {group.done}/{group.items.length}
                </span>
              </button>

              {!isCollapsed ? (
                <ul className="space-y-1.5 px-2.5 pb-2.5">
                  {group.items.map((item) => {
                    if (editingId === item.id) {
                      return (
                        <li key={item.id}>
                          <ItemForm
                            key={item.id}
                            initial={toFields(item)}
                            defaultPhase={item.phase}
                            submitLabel="저장"
                            busy={busy}
                            onSubmit={(value) => updateItem(item.id, value)}
                            onCancel={() => setEditingId(null)}
                          />
                        </li>
                      );
                    }
                    const pos = activeList.findIndex(
                      (it) => it.id === item.id,
                    );
                    return (
                      <RunbookItemRow
                        key={item.id}
                        item={item}
                        check={checkMap.get(item.id)}
                        editMode={editMode}
                        busy={busy}
                        copied={copiedId === item.id}
                        onToggle={() => void toggleCheck(item)}
                        onCopy={() => void copyTemplate(item)}
                        onMemo={(memo) => void saveMemo(item.id, memo)}
                        onEdit={() => {
                          setAdding(false);
                          setEditingId(item.id);
                        }}
                        onDelete={() => void deleteItem(item)}
                        onMoveUp={() => void moveItem(item, -1)}
                        onMoveDown={() => void moveItem(item, 1)}
                        canMoveUp={pos > 0}
                        canMoveDown={pos >= 0 && pos < activeList.length - 1}
                      />
                    );
                  })}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>

      {tsvOpen ? (
        <TsvImportDialog
          defaultPhase={activePhase}
          busy={busy}
          onClose={() => setTsvOpen(false)}
          onImport={importTsv}
        />
      ) : null}
    </div>
  );
}
