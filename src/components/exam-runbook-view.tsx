"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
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
  "w-full rounded-lg bg-white px-3 py-2 text-[12px] leading-snug text-[#191F28] outline-none placeholder:text-[#6B7684] focus:outline-2 focus:outline-solid focus:outline-[var(--totd-accent)]";

const SMALL_BTN =
  "inline-flex min-h-8 items-center gap-1 rounded-lg px-3 py-2 text-[12px] font-semibold transition-colors disabled:cursor-default disabled:bg-[var(--totd-border)] disabled:text-[#6B7684]";

/** 표 셀 공통 — border/ring 없이 inset box-shadow 1px 헤어라인으로 칸을 구분 */
const CELL =
  "px-3 py-2 align-top text-[12px] leading-snug shadow-[inset_-1px_0_0_var(--totd-border),inset_0_-1px_0_var(--totd-border)]";
const CELL_LAST =
  "px-3 py-2 align-top text-[12px] leading-snug shadow-[inset_0_-1px_0_var(--totd-border)]";
const HEAD_CELL =
  "sticky top-0 z-10 bg-[var(--totd-gray-100)] px-3 py-2 text-left text-[12px] font-semibold whitespace-nowrap text-[#4E5968] shadow-[inset_-1px_0_0_var(--totd-border),inset_0_-1px_0_var(--totd-border)]";
const HEAD_CELL_LAST =
  "sticky top-0 z-10 bg-[var(--totd-gray-100)] px-3 py-2 text-left text-[12px] font-semibold whitespace-nowrap text-[#4E5968] shadow-[inset_0_-1px_0_var(--totd-border)]";

const URL_RE = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;
const TRAILING_PUNCT_RE = /[.,;:!?)\]]+$/;

type UrlPart =
  | { kind: "text"; value: string }
  | { kind: "url"; value: string; href: string };

/** 한 줄 안에서 URL만 뽑아 링크·복사 버튼을 붙일 수 있게 나눈다 */
function splitUrlParts(line: string): UrlPart[] {
  const out: UrlPart[] = [];
  const re = new RegExp(URL_RE.source, "gi");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    if (match.index > last) {
      out.push({ kind: "text", value: line.slice(last, match.index) });
    }
    const raw = match[0];
    const trailing = raw.match(TRAILING_PUNCT_RE)?.[0] ?? "";
    const core = trailing ? raw.slice(0, -trailing.length) : raw;
    out.push({
      kind: "url",
      value: core,
      href: /^www\./i.test(core) ? `https://${core}` : core,
    });
    if (trailing) out.push({ kind: "text", value: trailing });
    last = match.index + raw.length;
  }
  if (last < line.length) out.push({ kind: "text", value: line.slice(last) });
  return out;
}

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
      className="mb-3 space-y-3 rounded-xl bg-[var(--totd-gray-50)] p-4"
    >
      <div className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
        <label className="text-[11px] font-semibold text-[#6B7684]">단계</label>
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
        <label className="text-[11px] font-semibold text-[#6B7684]">영역</label>
        <input
          value={value.area}
          onChange={(e) => set("area", e.target.value)}
          maxLength={80}
          placeholder="예: 영역"
          className={FIELD_CLASS}
        />
        <label className="text-[11px] font-semibold text-[#6B7684]">시간</label>
        <input
          value={value.timeLabel}
          onChange={(e) => set("timeLabel", e.target.value)}
          maxLength={80}
          placeholder="예: 17:00~17:10 (선택)"
          className={FIELD_CLASS}
        />
      </div>
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-[#6B7684]">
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
        <label className="mb-1 block text-[11px] font-semibold text-[#6B7684]">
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
        <label className="mb-1 block text-[11px] font-semibold text-[#6B7684]">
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
        <label className="mb-1 block text-[11px] font-semibold text-[#6B7684]">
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
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className={cn(SMALL_BTN, "bg-[var(--totd-border)] text-[#4E5968] hover:bg-[#D1D6DB]")}
        >
          취소
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className={cn(SMALL_BTN, "bg-[var(--totd-accent)] text-white hover:bg-[var(--totd-blue-press)]")}
        >
          {busy ? "저장 중…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 표 한 행 — 진행(체크)·시간·항목·링크(인라인 편집)·비고/복사문구
// ---------------------------------------------------------------------------

function RunbookTableRow({
  item,
  check,
  editMode,
  busy,
  copied,
  copiedUrl,
  tinted,
  onToggle,
  onCopy,
  onCopyUrl,
  onMemo,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  onSaveLinks,
}: {
  item: ExamRunbookItemDto;
  check: ExamRunbookCheckDto | undefined;
  editMode: boolean;
  busy: boolean;
  copied: boolean;
  copiedUrl: string | null;
  tinted: boolean;
  onToggle: () => void;
  onCopy: () => void;
  onCopyUrl: (url: string) => void;
  onMemo: (memo: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onSaveLinks: (
    item: ExamRunbookItemDto,
    linksText: string,
  ) => Promise<boolean>;
}) {
  const checked = Boolean(check?.checked);
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoDraft, setMemoDraft] = useState(check?.memo ?? "");
  const [linkEditing, setLinkEditing] = useState(false);
  const [linkDraft, setLinkDraft] = useState(item.linksText);
  const [linkSaving, setLinkSaving] = useState(false);

  const linkLines = useMemo(
    () =>
      item.linksText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [item.linksText],
  );

  const bodyBg = tinted ? "bg-[var(--totd-gray-50)]" : "bg-white";

  function openMemo() {
    setMemoDraft(check?.memo ?? "");
    setMemoOpen(true);
  }

  function commitMemo() {
    setMemoOpen(false);
    const next = memoDraft.trim();
    if (next !== (check?.memo ?? "").trim()) onMemo(next);
  }

  function startLinkEdit() {
    setLinkDraft(item.linksText);
    setLinkEditing(true);
  }

  function cancelLinkEdit() {
    setLinkDraft(item.linksText);
    setLinkEditing(false);
  }

  async function commitLinks() {
    if (linkSaving) return;
    const next = linkDraft.trim();
    if (next === item.linksText.trim()) {
      setLinkEditing(false);
      return;
    }
    setLinkSaving(true);
    try {
      const ok = await onSaveLinks(item, next);
      if (ok) setLinkEditing(false);
    } finally {
      setLinkSaving(false);
    }
  }

  return (
    <tr className="align-top">
      {/* 진행 체크박스 — 맨 왼쪽 첫 칸, 위에서부터 바로 체크 */}
      <td className={cn(CELL, bodyBg, "text-center")}>
        <div className="flex justify-center pt-1">
          <Checkbox
            checked={checked}
            disabled={busy}
            onCheckedChange={onToggle}
            aria-label={`${item.title.split("\n")[0]} 완료 체크`}
            className="rounded-[5px] bg-white"
          />
        </div>
      </td>

      {/* 시간 — 08:30·14:00·D-7 같은 시간 표시가 잘리거나 줄바꿈되지 않게 한 줄 고정 */}
      <td className={cn(CELL, bodyBg, "px-2 whitespace-nowrap")}>
        {item.timeLabel ? (
          <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--totd-soft)] px-2 py-1 text-[11px] leading-tight font-semibold whitespace-nowrap text-[var(--totd-accent)] tabular-nums">
            {item.timeLabel}
          </span>
        ) : null}
      </td>

      {/* 항목 + 회차 메모 */}
      <td className={cn(CELL, bodyBg)}>
        <p
          className={cn(
            "text-[13px] leading-snug font-medium break-words whitespace-pre-wrap text-[#191F28]",
            checked && "text-[#6B7684] line-through",
          )}
        >
          {item.title}
        </p>

        <div className="mt-1">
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
              className="w-full resize-y rounded-lg bg-white px-2 py-2 text-[12px] leading-snug text-[#191F28] outline-none placeholder:text-[#6B7684] focus:outline-2 focus:outline-solid focus:outline-[var(--totd-accent)]"
            />
          ) : check?.memo ? (
            <button
              type="button"
              onClick={openMemo}
              className="flex w-full items-start gap-1 text-left text-[12px] leading-snug break-words whitespace-pre-wrap text-[#4E5968]"
            >
              <span className="shrink-0 font-semibold text-[#6B7684]">메모</span>
              <span className="min-w-0 flex-1">{check.memo}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openMemo}
              className="inline-flex min-h-8 items-center text-[12px] font-medium text-[#6B7684] transition-colors hover:text-[var(--totd-accent)]"
            >
              + 메모
            </button>
          )}
        </div>
      </td>

      {/* 업무 관련 링크 — 클릭 열기 + URL 복사 + 인라인 편집 */}
      <td className={cn(CELL, bodyBg)}>
        {linkEditing ? (
          <div
            onBlur={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
                return;
              }
              void commitLinks();
            }}
          >
            <textarea
              autoFocus
              value={linkDraft}
              onChange={(e) => setLinkDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void commitLinks();
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  cancelLinkEdit();
                }
              }}
              rows={3}
              maxLength={4000}
              placeholder={"https://example.com\n한 줄에 하나씩"}
              className="w-full resize-y rounded-lg bg-white px-2 py-2 text-[12px] leading-snug break-all text-[#191F28] outline-none placeholder:text-[#6B7684] focus:outline-2 focus:outline-solid focus:outline-[var(--totd-accent)]"
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#6B7684]">
                Ctrl+Enter · Esc
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={cancelLinkEdit}
                  className="inline-flex min-h-8 items-center rounded-lg bg-[var(--totd-gray-100)] px-2 py-1 text-[11px] font-semibold text-[#4E5968] transition-colors hover:bg-[var(--totd-border)]"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={linkSaving}
                  onClick={() => void commitLinks()}
                  className="inline-flex min-h-8 items-center rounded-lg bg-[var(--totd-accent)] px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[var(--totd-blue-press)] disabled:cursor-default disabled:bg-[var(--totd-border)] disabled:text-[#6B7684]"
                >
                  {linkSaving ? "저장 중…" : "저장"}
                </button>
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-1">
            <div className="min-w-0 flex-1 space-y-1">
              {linkLines.length === 0 ? (
                <span className="text-[12px] text-[#6B7684]">—</span>
              ) : (
                linkLines.map((line, i) => (
                  <p
                    key={i}
                    className="text-[12px] leading-snug break-words text-[#4E5968]"
                  >
                    {splitUrlParts(line).map((part, j) =>
                      part.kind === "text" ? (
                        <span key={j}>{part.value}</span>
                      ) : (
                        <span
                          key={j}
                          className="inline-flex max-w-full flex-wrap items-center gap-1 align-middle"
                        >
                          <a
                            href={part.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="새 탭에서 열기"
                            className="min-w-0 text-[12px] leading-snug font-medium break-all text-[var(--totd-accent)] underline decoration-[var(--totd-accent)]/40 underline-offset-2 hover:text-[var(--totd-blue-press)]"
                          >
                            {part.value}
                          </a>
                          <button
                            type="button"
                            onClick={() => onCopyUrl(part.href)}
                            aria-label="링크 URL 복사"
                            title={
                              copiedUrl === part.href ? "복사됨" : "링크 복사"
                            }
                            className={cn(
                              "inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] leading-none font-semibold transition-colors",
                              copiedUrl === part.href
                                ? "bg-[#E8F6F0] text-[#1D8560]"
                                : "bg-[var(--totd-gray-100)] text-[#4E5968] hover:bg-[var(--totd-border)] hover:text-[var(--totd-accent)]",
                            )}
                          >
                            {copiedUrl === part.href ? (
                              <Check className="size-3.5" />
                            ) : (
                              <Copy className="size-3.5" />
                            )}
                            {copiedUrl === part.href ? (
                              <span>복사됨</span>
                            ) : null}
                          </button>
                        </span>
                      ),
                    )}
                  </p>
                ))
              )}
            </div>
            <button
              type="button"
              onClick={startLinkEdit}
              aria-label="링크 편집"
              title="링크 편집"
              className="grid size-8 shrink-0 place-items-center rounded-lg text-[#6B7684] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)]"
            >
              <Pencil className="size-4" />
            </button>
          </div>
        )}
      </td>

      {/* 비고 · 복사문구 */}
      <td className={cn(editMode ? CELL : CELL_LAST, bodyBg)}>
        <div className="space-y-2">
          {item.note ? (
            <p className="rounded-lg bg-[var(--totd-warm-soft)] px-2 py-1 text-[12px] leading-snug font-medium break-words whitespace-pre-wrap text-[var(--totd-warm-ink)]">
              ⚠ {item.note}
            </p>
          ) : null}
          {item.templateCopyText ? (
            <div className="flex items-start gap-2 rounded-lg bg-[var(--totd-gray-100)] px-2 py-2">
              <p className="min-w-0 flex-1 text-[12px] leading-snug break-words whitespace-pre-wrap text-[#4E5968]">
                {item.templateCopyText}
              </p>
              <button
                type="button"
                onClick={onCopy}
                title="복사 문구 복사"
                className={cn(
                  "inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                  copied
                    ? "bg-[#E8F6F0] text-[#1D8560]"
                    : "bg-white text-[var(--totd-accent)] hover:bg-[var(--totd-soft)]",
                )}
              >
                {copied ? (
                  <Check className="size-3.5" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copied ? "복사됨" : "복사"}
              </button>
            </div>
          ) : null}
        </div>
      </td>

      {/* 편집 모드일 때만 나타나는 행 조작 버튼 */}
      {editMode ? (
        <td className={cn(CELL_LAST, bodyBg, "px-1")}>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              disabled={!canMoveUp || busy}
              onClick={onMoveUp}
              aria-label="위로"
              title="위로"
              className="grid size-8 place-items-center rounded-lg text-[#6B7684] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:cursor-default disabled:hover:bg-transparent"
            >
              <ArrowUp className="size-4" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown || busy}
              onClick={onMoveDown}
              aria-label="아래로"
              title="아래로"
              className="grid size-8 place-items-center rounded-lg text-[#6B7684] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:cursor-default disabled:hover:bg-transparent"
            >
              <ArrowDown className="size-4" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onEdit}
              aria-label="수정"
              title="수정"
              className="grid size-8 place-items-center rounded-lg text-[#6B7684] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)] disabled:cursor-default disabled:hover:bg-transparent"
            >
              <Pencil className="size-4" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              aria-label="삭제"
              title="삭제"
              className="grid size-8 place-items-center rounded-lg text-[#6B7684] transition-colors hover:bg-[#FFF1F1] hover:text-[#F04452] disabled:cursor-default disabled:hover:bg-transparent"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        </td>
      ) : null}
    </tr>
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
        <div className="flex shrink-0 items-start justify-between gap-3 bg-[var(--totd-gray-50)] px-4 py-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[#191F28]">
              시트 붙여넣기(TSV)
            </h2>
            <p className="mt-1 text-[12px] text-[#6B7684]">
              스프레드시트에서 복사한 표를 그대로 붙여 넣으면 선택한 단계에
              항목이 추가돼요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#6B7684] hover:bg-[var(--totd-border)]"
            aria-label="닫기"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <ul className="mb-3 list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-[#6B7684]">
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

          <label className="mb-1 block text-[11px] font-semibold text-[#6B7684]">
            단계가 비어 있을 때 넣을 기본 단계
          </label>
          <select
            value={phase}
            onChange={(e) => setPhase(e.target.value as ExamRunbookPhase)}
            className={cn(FIELD_CLASS, "mb-3")}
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
              "resize-y font-mono text-[12px] leading-relaxed",
            )}
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[var(--totd-accent)] tabular-nums">
              인식된 항목 {parsed.rows.length}개
              {parsed.skipped > 0 ? ` · 건너뜀 ${parsed.skipped}개` : ""}
            </span>
          </div>

          {preview.length > 0 ? (
            <ul className="mt-2 space-y-2 rounded-xl bg-[var(--totd-gray-50)] px-3 py-3">
              {preview.map((row, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 text-[12px] leading-snug text-[#4E5968]"
                >
                  <span className="shrink-0 rounded-md bg-[var(--totd-soft)] px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-[var(--totd-accent)]">
                    {EXAM_RUNBOOK_PHASE_LABEL[row.phase]}
                  </span>
                  <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">
                    {row.title}
                  </span>
                </li>
              ))}
              {parsed.rows.length > preview.length ? (
                <li className="text-[12px] text-[#6B7684]">
                  …외 {parsed.rows.length - preview.length}개
                </li>
              ) : null}
            </ul>
          ) : null}

          <button
            type="button"
            disabled={busy || parsed.rows.length === 0}
            onClick={() => void onImport(text, phase)}
            className="mt-3 w-full rounded-xl bg-[var(--totd-accent)] py-3 text-[13px] font-semibold text-white disabled:cursor-default disabled:bg-[var(--totd-border)] disabled:text-[#6B7684]"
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
  /** 완료/전체 개수를 상세 헤더 요약으로 알려 준다 (선택, 없으면 그냥 동작) */
  onProgress?: (progress: { done: number; total: number } | null) => void;
};

export function ExamRunbookView({
  programId,
  occurrenceDate,
  setError,
  onProgress,
}: Props) {
  const [items, setItems] = useState<ExamRunbookItemDto[]>([]);
  const [checkMap, setCheckMap] = useState<Map<string, ExamRunbookCheckDto>>(
    () => new Map(),
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activePhase, setActivePhase] = useState<ExamRunbookPhase>("pre");
  const [editMode, setEditMode] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tsvOpen, setTsvOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  /** 영역 필터 — "all" 이면 전체를 영역별 섹션으로 묶어 보여 준다 */
  const [areaFilter, setAreaFilter] = useState<string>("all");
  /** 접어 둔 영역 섹션 ("단계::영역" 키) */
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    () => new Set(),
  );
  /** 런북 목록 스크롤 컨테이너 — 다음 단계로 넘어갈 때 맨 위로 */
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollToTopRef = useRef(false);
  /** 상단 1줄 바 드롭다운 — "area"(영역 필터) | "more"(더보기) | null */
  const [openMenu, setOpenMenu] = useState<"area" | "more" | null>(null);
  const areaMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  /** 단계 선택 — 영역 필터·추가/편집 상태를 초기화하고 그 단계로 이동 */
  const selectPhase = useCallback((phase: ExamRunbookPhase) => {
    setActivePhase(phase);
    setAreaFilter("all");
    setAdding(false);
    setEditingId(null);
    setOpenMenu(null);
  }, []);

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

  useEffect(() => {
    if (!copiedUrl) return;
    const timer = window.setTimeout(() => setCopiedUrl(null), 1600);
    return () => window.clearTimeout(timer);
  }, [copiedUrl]);

  /** 상단 드롭다운 — 바깥 클릭·Esc 로 닫기 */
  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        areaMenuRef.current?.contains(target) ||
        moreMenuRef.current?.contains(target)
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu]);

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

  const activeList = itemsByPhase.get(activePhase) ?? [];

  const activePhaseIndex = EXAM_RUNBOOK_PHASES.findIndex(
    (p) => p.id === activePhase,
  );
  const nextPhase = EXAM_RUNBOOK_PHASES[activePhaseIndex + 1] ?? null;

  /** 다음 단계 → — 단계를 바꾸고 런북 목록 맨 위로 부드럽게 스크롤 */
  const goToNextPhase = useCallback(() => {
    const idx = EXAM_RUNBOOK_PHASES.findIndex((p) => p.id === activePhase);
    const next = EXAM_RUNBOOK_PHASES[idx + 1];
    if (!next) return;
    scrollToTopRef.current = true;
    selectPhase(next.id);
  }, [activePhase, selectPhase]);

  useEffect(() => {
    if (!scrollToTopRef.current) return;
    scrollToTopRef.current = false;
    const list = listScrollRef.current;
    if (list) list.scrollTop = 0;
    // 좁은 화면·바깥 스크롤 영역도 런북 목록 맨 위로
    rootRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activePhase]);

  /** 전체 단계 합산 진행률 — 상위 1줄 요약 헤더로 전달 */
  const progress = useMemo(() => {
    const total = items.length;
    if (total === 0) return null;
    const done = items.filter((it) => checkMap.get(it.id)?.checked).length;
    return { done, total };
  }, [items, checkMap]);

  useEffect(() => {
    onProgress?.(progress);
  }, [onProgress, progress]);

  /** 표 묶음 — 연속으로 같은 영역인 행을 한 섹션으로 묶는다 (다음 묶음은 틴트 교차) */
  const phaseGroups = useMemo(() => {
    const list = itemsByPhase.get(activePhase) ?? [];
    const groups: {
      key: string;
      areaKey: string;
      rows: { item: ExamRunbookItemDto; pos: number }[];
      done: number;
    }[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      const areaKey = item.area.trim() || "공통";
      const last = groups[groups.length - 1];
      if (last && last.areaKey === areaKey) {
        last.rows.push({ item, pos: i });
      } else {
        groups.push({
          key: `${activePhase}::${areaKey}::${i}`,
          areaKey,
          rows: [{ item, pos: i }],
          done: 0,
        });
      }
    }
    for (const g of groups) {
      g.done = g.rows.filter((r) => checkMap.get(r.item.id)?.checked).length;
    }
    return groups;
  }, [itemsByPhase, activePhase, checkMap]);

  /** 영역 필터 목록 — 같은 이름의 섹션이 둘 이상이어도 하나로 합쳐 센다 */
  const areaChips = useMemo(() => {
    const map = new Map<
      string,
      { areaKey: string; done: number; total: number }
    >();
    for (const g of phaseGroups) {
      const cur = map.get(g.areaKey) ?? {
        areaKey: g.areaKey,
        done: 0,
        total: 0,
      };
      cur.done += g.done;
      cur.total += g.rows.length;
      map.set(g.areaKey, cur);
    }
    return Array.from(map.values());
  }, [phaseGroups]);

  /** 드롭다운에서 고른 영역이 사라졌으면(단계 변경·삭제 등) 전체로 본다 */
  const effectiveAreaFilter =
    areaFilter !== "all" &&
    areaChips.some((c) => c.areaKey === areaFilter)
      ? areaFilter
      : "all";

  const visibleGroups = useMemo(
    () =>
      phaseGroups.filter(
        (g) =>
          effectiveAreaFilter === "all" || g.areaKey === effectiveAreaFilter,
      ),
    [effectiveAreaFilter, phaseGroups],
  );

  function toggleSection(key: string) {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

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
      setAreaFilter("all");
      setAdding(false);
      setToast("항목을 추가했어요");
    });
  }

  async function updateItem(id: string, value: ExamRunbookFieldsDto) {
    await withBusy(async () => {
      const item = await updateExamRunbookItemApi({ id, ...value });
      setItems((prev) => prev.map((it) => (it.id === id ? item : it)));
      setActivePhase(item.phase);
      setAreaFilter("all");
      setEditingId(null);
      setToast("수정했어요");
    });
  }

  /** 표 안에서 링크만 바로 저장 — update_item PATCH API 그대로 사용 */
  async function saveItemLinks(
    item: ExamRunbookItemDto,
    linksText: string,
  ): Promise<boolean> {
    try {
      const saved = await updateExamRunbookItemApi({
        id: item.id,
        ...toFields(item),
        linksText,
      });
      setItems((prev) => prev.map((it) => (it.id === item.id ? saved : it)));
      setToast("링크를 저장했어요");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "링크 저장 실패");
      return false;
    }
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
      setAreaFilter("all");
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

  async function copyUrl(url: string) {
    try {
      await copyToClipboard(url);
      setCopiedUrl(url);
    } catch {
      setError("링크를 클립보드에 복사하지 못했어요.");
    }
  }

  async function exportExcel() {
    if (exporting) return;
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/exam/runbook/export?programId=${encodeURIComponent(programId)}&occurrenceDate=${encodeURIComponent(occurrenceDate)}`,
      );
      if (!res.ok) {
        let message = "엑셀 내보내기에 실패했어요.";
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error === "login_required") {
            message = "다시 로그인한 뒤 엑셀을 내보내 주세요.";
          }
        } catch {
          /* ignore */
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `exam-runbook-${occurrenceDate}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setToast("엑셀 파일을 내려받았어요");
    } catch (e) {
      setError(e instanceof Error ? e.message : "엑셀 내보내기 실패");
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center py-10 text-[13px] text-[#6B7684]">
        불러오는 중…
      </div>
    );
  }

  const columnCount = editMode ? 6 : 5;
  const activeStats = phaseStats(activePhase);

  const nextPhaseButton =
    nextPhase && items.length > 0 ? (
      <button
        type="button"
        onClick={goToNextPhase}
        title={`${EXAM_RUNBOOK_PHASE_LABEL[nextPhase.id]} 단계로 이동`}
        className="inline-flex min-h-8 items-center gap-2 rounded-lg bg-[var(--totd-accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--totd-on-accent)] transition-colors hover:bg-[var(--totd-blue-press)]"
      >
        다음 단계
        <ArrowRight aria-hidden className="size-3.5" />
      </button>
    ) : null;

  const menuItemClass =
    "flex min-h-8 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12px] font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--totd-hover)] disabled:cursor-default disabled:opacity-50";

  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 flex-col">
      {/* 상단 1줄 바 (40px) — 왼쪽 단계 트랙 / 오른쪽 영역 필터·추가·더보기 */}
      <div className="mb-2 flex h-10 shrink-0 items-center gap-2">
        <nav
          aria-label="런북 단계"
          title={`${formatKoreanDateShort(occurrenceDate)} 회차 기준 · 체크는 회차마다 따로 저장돼요`}
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {EXAM_RUNBOOK_PHASES.map((p, index) => {
            const stats = phaseStats(p.id);
            const active = activePhase === p.id;
            const allDone = stats.total > 0 && stats.done === stats.total;
            return (
              <Fragment key={p.id}>
                {index > 0 ? (
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "size-3.5 shrink-0",
                      active
                        ? "text-[var(--totd-accent)]"
                        : "text-[var(--totd-muted)]/50",
                    )}
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => selectPhase(p.id)}
                  aria-pressed={active}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "inline-flex h-8 min-h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12px] leading-none font-semibold whitespace-nowrap transition-colors",
                    active
                      ? "bg-[var(--totd-accent)] text-[var(--totd-on-accent)]"
                      : allDone
                        ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)]"
                        : "bg-[var(--totd-hover)] text-[var(--totd-muted)] hover:text-[var(--foreground)]",
                  )}
                >
                  <span className="text-[11px] leading-none font-semibold tabular-nums opacity-80">
                    {index + 1}.
                  </span>
                  <span>{p.label}</span>
                  <span
                    className={cn(
                      "text-[11px] leading-none font-semibold whitespace-nowrap tabular-nums",
                      active
                        ? "text-[var(--totd-on-accent)]"
                        : allDone
                          ? "text-[var(--totd-accent)]"
                          : "text-[var(--totd-muted)]",
                    )}
                  >
                    ({stats.done}/{stats.total})
                  </span>
                  {allDone && !active ? (
                    <Check
                      aria-hidden
                      className="size-3.5 shrink-0 text-[var(--totd-accent)]"
                      strokeWidth={2.5}
                    />
                  ) : null}
                </button>
              </Fragment>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          {/* 영역 필터 — 전체 + 영역별 (완료/전체) */}
          {items.length > 0 ? (
            <div ref={areaMenuRef} className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((v) => (v === "area" ? null : "area"))
                }
                aria-haspopup="listbox"
                aria-expanded={openMenu === "area"}
                aria-label={`영역 필터: ${effectiveAreaFilter === "all" ? "전체" : effectiveAreaFilter}`}
                title={`영역: ${effectiveAreaFilter === "all" ? "전체" : effectiveAreaFilter}`}
                className={cn(
                  "inline-flex h-8 min-h-8 max-w-[168px] items-center gap-1 rounded-lg border border-[var(--totd-border)] bg-[var(--totd-surface)] px-2 text-[12px] leading-none font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--totd-hover)]",
                  openMenu === "area" && "bg-[var(--totd-hover)]",
                )}
              >
                <span className="shrink-0 text-[var(--totd-muted)]">영역:</span>
                <span className="min-w-0 truncate">
                  {effectiveAreaFilter === "all"
                    ? "전체"
                    : effectiveAreaFilter}
                </span>
                <ChevronDown
                  aria-hidden
                  className="size-3.5 shrink-0 text-[var(--totd-muted)]"
                />
              </button>
              {openMenu === "area" ? (
                <div
                  role="listbox"
                  aria-label="영역 선택"
                  className="absolute top-full right-0 z-40 mt-1 max-h-72 w-56 max-w-[calc(100vw-32px)] overflow-y-auto rounded-xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-1 shadow-lg"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={effectiveAreaFilter === "all"}
                    onClick={() => {
                      setAreaFilter("all");
                      setOpenMenu(null);
                    }}
                    className={cn(
                      "flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[12px] font-semibold transition-colors",
                      effectiveAreaFilter === "all"
                        ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)]"
                        : "text-[var(--foreground)] hover:bg-[var(--totd-hover)]",
                    )}
                  >
                    <span className="truncate">전체</span>
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums opacity-80">
                      ({activeStats.done}/{activeStats.total})
                    </span>
                  </button>
                  {areaChips.map((c) => {
                    const active = effectiveAreaFilter === c.areaKey;
                    return (
                      <button
                        key={c.areaKey}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setAreaFilter(c.areaKey);
                          setOpenMenu(null);
                        }}
                        className={cn(
                          "flex min-h-8 w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[12px] font-semibold transition-colors",
                          active
                            ? "bg-[var(--totd-soft)] text-[var(--totd-accent-ink)]"
                            : "text-[var(--foreground)] hover:bg-[var(--totd-hover)]",
                        )}
                      >
                        <span className="min-w-0 truncate">{c.areaKey}</span>
                        <span
                          className={cn(
                            "shrink-0 text-[11px] font-semibold tabular-nums",
                            active
                              ? "text-[var(--totd-accent)]"
                              : "text-[var(--totd-muted)]",
                          )}
                        >
                          ({c.done}/{c.total})
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* 항목 추가 */}
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              setEditingId(null);
              setAdding(true);
            }}
            title="항목 추가"
            aria-label="항목 추가"
            className="grid size-8 min-h-8 shrink-0 place-items-center rounded-lg bg-[var(--totd-accent)] text-[var(--totd-on-accent)] transition-colors hover:bg-[var(--totd-blue-press)]"
          >
            <Plus className="size-4" />
          </button>

          {/* 더보기 — 엑셀 내보내기 · TSV 붙여넣기 · 편집 모드 */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((v) => (v === "more" ? null : "more"))}
              aria-haspopup="menu"
              aria-expanded={openMenu === "more"}
              title="더보기"
              aria-label="더보기"
              className={cn(
                "grid size-8 min-h-8 shrink-0 place-items-center rounded-lg border border-[var(--totd-border)] bg-[var(--totd-surface)] text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]",
                openMenu === "more" &&
                  "bg-[var(--totd-hover)] text-[var(--foreground)]",
              )}
            >
              <MoreHorizontal className="size-4" />
            </button>
            {openMenu === "more" ? (
              <div
                role="menu"
                aria-label="더보기"
                className="absolute top-full right-0 z-40 mt-1 w-52 rounded-xl border border-[var(--totd-border)] bg-[var(--totd-surface)] p-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={exporting}
                  onClick={() => {
                    setOpenMenu(null);
                    void exportExcel();
                  }}
                  className={menuItemClass}
                >
                  <Download className="size-4 shrink-0 text-[var(--totd-muted)]" />
                  {exporting ? "내보내는 중…" : "엑셀 내보내기 (.xlsx)"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    setTsvOpen(true);
                  }}
                  className={menuItemClass}
                >
                  <ClipboardPaste className="size-4 shrink-0 text-[var(--totd-muted)]" />
                  TSV 붙여넣기
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    setEditMode((v) => !v);
                    setEditingId(null);
                  }}
                  className={menuItemClass}
                >
                  <Pencil className="size-4 shrink-0 text-[var(--totd-muted)]" />
                  {editMode ? "편집 모드 끄기" : "편집 모드 켜기"}
                </button>
              </div>
            ) : null}
          </div>

          {/* 편집 모드일 때만 바로 보이는 편집 완료 */}
          {editMode ? (
            <button
              type="button"
              onClick={() => {
                setEditMode(false);
                setEditingId(null);
              }}
              title="편집 모드 끄기"
              className="inline-flex h-8 min-h-8 shrink-0 items-center rounded-lg bg-[var(--totd-soft)] px-2 text-[12px] leading-none font-semibold text-[var(--totd-accent-ink)] transition-colors hover:bg-[var(--totd-accent-soft)]"
            >
              편집 완료
            </button>
          ) : null}
        </div>
      </div>

      {toast ? (
        <p className="mb-2 shrink-0 rounded-xl bg-[var(--totd-soft)] px-3 py-2 text-center text-[12px] font-semibold text-[var(--totd-accent)]">
          {toast}
        </p>
      ) : null}

      {/* 본문 */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden pb-1">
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
          <div className="rounded-2xl bg-[var(--totd-gray-50)] px-4 py-10 text-center">
            <p className="text-[14px] font-semibold text-[#191F28]">
              런북이 비어 있어요
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-[#6B7684]">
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
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setAdding(true)}
                className={cn(SMALL_BTN, "bg-[var(--totd-accent)] text-white hover:bg-[var(--totd-blue-press)]")}
              >
                <Plus className="size-4" />
                항목 추가
              </button>
              <button
                type="button"
                onClick={() => setTsvOpen(true)}
                className={cn(
                  SMALL_BTN,
                  "bg-[var(--totd-border)] text-[#4E5968] hover:bg-[#D1D6DB]",
                )}
              >
                시트 붙여넣기(TSV)
              </button>
            </div>
          </div>
        ) : null}

        {items.length > 0 && activeList.length === 0 && !adding ? (
          <div className="rounded-2xl bg-[var(--totd-gray-50)] px-4 py-6 text-center">
            <p className="text-[13px] font-semibold text-[#191F28]">
              {EXAM_RUNBOOK_PHASE_LABEL[activePhase]} 단계에는 아직 항목이
              없어요
            </p>
            <p className="mt-1 text-[12px] text-[#6B7684]">
              「+ 항목 추가」로 하나씩 만들거나 「시트 붙여넣기(TSV)」로 한 번에
              채워 보세요.
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setAdding(true)}
                className={cn(SMALL_BTN, "bg-[var(--totd-accent)] text-white hover:bg-[var(--totd-blue-press)]")}
              >
                <Plus className="size-4" />
                항목 추가
              </button>
              <button
                type="button"
                onClick={() => setTsvOpen(true)}
                className={cn(
                  SMALL_BTN,
                  "bg-[var(--totd-border)] text-[#4E5968] hover:bg-[#D1D6DB]",
                )}
              >
                시트 붙여넣기(TSV)
              </button>
            </div>
          </div>
        ) : null}

        {/* 표가 없는 단계(빈 단계)에서도 다음 단계 버튼은 그대로 보여 준다 */}
        {nextPhaseButton && visibleGroups.length === 0 && !adding ? (
          <div className="flex shrink-0 justify-end pt-2">{nextPhaseButton}</div>
        ) : null}

        {visibleGroups.length > 0 ? (
          <div
            ref={listScrollRef}
            className="min-h-0 flex-1 overflow-auto rounded-xl bg-white"
          >
            <table
              className="w-full min-w-[720px] table-fixed text-[12px]"
              style={{ borderCollapse: "separate", borderSpacing: 0 }}
            >
              <colgroup>
                <col style={{ width: 48 }} />
                <col style={{ width: 96 }} />
                <col />
                <col style={{ width: 180 }} />
                <col style={{ width: 190 }} />
                {editMode ? <col style={{ width: 80 }} /> : null}
              </colgroup>
              <thead>
                <tr>
                  <th className={cn(HEAD_CELL, "text-center")}>진행</th>
                  <th className={cn(HEAD_CELL, "min-w-[88px] whitespace-nowrap")}>
                    시간
                  </th>
                  <th className={HEAD_CELL}>항목</th>
                  <th className={HEAD_CELL}>업무 관련 링크</th>
                  <th className={editMode ? HEAD_CELL : HEAD_CELL_LAST}>
                    비고 · 복사문구
                  </th>
                  {editMode ? (
                    <th
                      className={cn(HEAD_CELL_LAST, "text-center")}
                      aria-label="편집"
                    />
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {visibleGroups.map((group, groupIndex) => {
                  const collapsed = collapsedSections.has(group.key);
                  const tinted = groupIndex % 2 === 1;
                  return (
                    <Fragment key={group.key}>
                      {/* 영역 섹션 머리글 — 이름 + 완료 수, 누르면 접기/펼치기 */}
                      <tr>
                        <td
                          colSpan={columnCount}
                          className="bg-[var(--totd-gray-50)] p-0 shadow-[inset_0_-1px_0_var(--totd-border)]"
                        >
                          <button
                            type="button"
                            onClick={() => toggleSection(group.key)}
                            aria-expanded={!collapsed}
                            className="flex min-h-9 w-full items-center gap-2 px-2 py-1.5 text-left transition-colors hover:bg-[var(--totd-hover)]"
                          >
                            {collapsed ? (
                              <ChevronRight className="size-4 shrink-0 text-[var(--totd-muted)]" />
                            ) : (
                              <ChevronDown className="size-4 shrink-0 text-[var(--totd-muted)]" />
                            )}
                            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold break-keep text-[var(--foreground)]">
                              {group.areaKey}
                            </span>
                            <span className="shrink-0 rounded-md bg-[var(--totd-soft)] px-2 py-0.5 text-[11px] leading-none font-semibold text-[var(--totd-accent)] tabular-nums">
                              {group.done}/{group.rows.length}
                            </span>
                          </button>
                        </td>
                      </tr>
                      {collapsed
                        ? null
                        : group.rows.map(({ item: rowItem }, rowIndex) => {
                            if (editingId === rowItem.id) {
                              return (
                                <tr key={rowItem.id}>
                                  <td
                                    colSpan={columnCount}
                                    className="bg-[var(--totd-accent-wash)] p-4 shadow-[inset_0_-1px_0_var(--totd-border)]"
                                  >
                                    <ItemForm
                                      key={rowItem.id}
                                      initial={toFields(rowItem)}
                                      defaultPhase={rowItem.phase}
                                      submitLabel="저장"
                                      busy={busy}
                                      onSubmit={(value) =>
                                        updateItem(rowItem.id, value)
                                      }
                                      onCancel={() => setEditingId(null)}
                                    />
                                  </td>
                                </tr>
                              );
                            }
                            return (
                              <RunbookTableRow
                                key={rowItem.id}
                                item={rowItem}
                                check={checkMap.get(rowItem.id)}
                                editMode={editMode}
                                busy={busy}
                                copied={copiedId === rowItem.id}
                                copiedUrl={copiedUrl}
                                tinted={tinted}
                                onToggle={() => void toggleCheck(rowItem)}
                                onCopy={() => void copyTemplate(rowItem)}
                                onCopyUrl={(url) => void copyUrl(url)}
                                onMemo={(memo) =>
                                  void saveMemo(rowItem.id, memo)
                                }
                                onEdit={() => {
                                  setAdding(false);
                                  setEditingId(rowItem.id);
                                }}
                                onDelete={() => void deleteItem(rowItem)}
                                onMoveUp={() => void moveItem(rowItem, -1)}
                                onMoveDown={() => void moveItem(rowItem, 1)}
                                canMoveUp={rowIndex > 0}
                                canMoveDown={
                                  rowIndex < group.rows.length - 1
                                }
                                onSaveLinks={saveItemLinks}
                              />
                            );
                          })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {nextPhaseButton ? (
              <div className="flex justify-end px-3 py-3">
                {nextPhaseButton}
              </div>
            ) : null}
          </div>
        ) : null}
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
