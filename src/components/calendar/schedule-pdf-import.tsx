"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, Loader2, TriangleAlert, X } from "lucide-react";
import {
  parseSchedulePdfItems,
  scheduleApplyRows,
  type PdfTextItem,
  type ScheduleApplyRow,
} from "@/lib/schedule-pdf-parser";
import { isExamNoticeHidden } from "@/lib/exam-keyword-filter";
import { cn } from "@/lib/utils";

type Props = {
  applicantName: string;
  onApplicantNameChange: (name: string) => void;
  onClose: () => void;
  onApply: (rows: ScheduleApplyRow[], year: number, month: number) => Promise<void>;
  /** 담당 시험 키워드 — 비어 있으면 모든 공지를 보여준다 */
  examKeyword: string;
};

/** 브라우저에서 pdfjs로 텍스트 아이템(위치 포함)을 뽑는다 (서버 비용 0 · 로컬 처리) */
async function extractPdfItems(file: File): Promise<PdfTextItem[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;
  const items: PdfTextItem[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      for (const entry of content.items) {
        if (!("str" in entry)) continue;
        items.push({
          str: entry.str,
          x: entry.transform[4] ?? 0,
          y: viewport.height - (entry.transform[5] ?? 0),
          width: entry.width ?? 0,
          height: entry.height ?? 0,
          page: p,
          pageWidth: viewport.width,
        });
      }
      page.cleanup();
    }
  } finally {
    void loadingTask.destroy();
  }
  return items;
}

/**
 * 근무표 PDF 올리기 모달 — 열릴 때만 마운트된다.
 * PDF는 이 기기에서만 읽고, 미리보기 체크리스트에서 고른 항목만 /api/events로 반영한다.
 */
export function SchedulePdfImport({
  applicantName,
  onApplicantNameChange,
  onClose,
  onApply,
  examKeyword,
}: Props) {
  const [items, setItems] = useState<PdfTextItem[] | null>(null);
  const [unchecked, setUnchecked] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [fileName, setFileName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const result = useMemo(() => {
    if (!items) return null;
    return parseSchedulePdfItems(items, applicantName);
  }, [items, applicantName]);

  const rows = useMemo(
    () => (result ? scheduleApplyRows(result) : []),
    [result],
  );
  /** 담당 시험 키워드가 있으면 다른 시험일·점수발표일 공지는 미리보기에서 숨긴다 */
  const visibleRows = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.category === "shift" ||
          !isExamNoticeHidden(row.title || row.label, examKeyword),
      ),
    [rows, examKeyword],
  );
  const hiddenNoticeCount = rows.length - visibleRows.length;
  const checkedRows = visibleRows.filter((r) => !unchecked.has(r.id));
  const shiftRows = visibleRows.filter((r) => r.category === "shift");
  const noticeRows = visibleRows.filter((r) => r.category === "notice");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !applying) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [applying, onClose]);

  async function onFileChange(file: File | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setFileName(file.name);
    try {
      const nextItems = await extractPdfItems(file);
      setUnchecked(new Set());
      setItems(nextItems);
    } catch (e) {
      setItems(null);
      setError(
        e instanceof Error
          ? `PDF를 읽지 못했어요: ${e.message}`
          : "PDF를 읽지 못했어요.",
      );
    } finally {
      setBusy(false);
    }
  }

  function setRowChecked(id: string, value: boolean) {
    setUnchecked((prev) => {
      const next = new Set(prev);
      if (value) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleGroup(list: ScheduleApplyRow[], value: boolean) {
    setUnchecked((prev) => {
      const next = new Set(prev);
      for (const row of list) {
        if (value) next.delete(row.id);
        else next.add(row.id);
      }
      return next;
    });
  }

  async function onApplyClick() {
    if (!result || checkedRows.length === 0 || applying) return;
    setApplying(true);
    setError(null);
    try {
      await onApply(checkedRows, result.year, result.month);
      onClose();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "달력에 반영하지 못했어요.",
      );
    } finally {
      setApplying(false);
    }
  }

  const renderRow = (row: ScheduleApplyRow) => (
    <li key={row.id}>
      <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-[var(--totd-hover)]">
        <input
          type="checkbox"
          checked={!unchecked.has(row.id)}
          onChange={(event) => setRowChecked(row.id, event.target.checked)}
          className="size-4 shrink-0 accent-[var(--totd-accent)]"
        />
        <span
          className={cn(
            "min-w-0 truncate text-[12px] font-medium",
            row.category === "shift"
              ? "text-[var(--foreground)]"
              : "text-[var(--totd-muted)]",
          )}
        >
          {row.label}
        </span>
      </label>
    </li>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[color-mix(in_srgb,var(--foreground)_45%,transparent)] p-4">
      <button
        type="button"
        aria-label="근무표 PDF 올리기 닫기"
        className="absolute inset-0 cursor-default"
        onClick={() => {
          if (!applying) onClose();
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="근무표 PDF 올리기"
        className="relative z-[1] flex max-h-[88vh] w-full max-w-[540px] flex-col overflow-hidden rounded-3xl bg-[var(--totd-surface)] shadow-[0_20px_54px_rgba(0,0,0,0.28)]"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 shadow-[inset_0_-1px_0_var(--totd-gray-100)] px-4 py-3">
          <h2 className="text-[15px] font-semibold text-[var(--foreground)]">
            근무표 PDF 올리기
          </h2>
          <button
            type="button"
            disabled={applying}
            aria-label="닫기"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-[var(--totd-muted)] hover:bg-[var(--totd-hover)] disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <label className="block">
            <span className="text-[11px] font-semibold text-[var(--totd-muted)]">
              내 이름
            </span>
            <input
              type="text"
              value={applicantName}
              onChange={(event) => onApplicantNameChange(event.target.value)}
              placeholder="근무표에서 찾을 이름"
              className="mt-1 h-9 w-full rounded-xl bg-[var(--totd-gray-100)] px-3 text-[13px] font-medium text-[var(--foreground)] outline-none placeholder:text-[var(--totd-muted)] focus-visible:shadow-[inset_0_0_0_1px_var(--totd-accent)]"
            />
          </label>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--totd-muted)]">
            이름은 이 브라우저에만 저장되고, PDF는 서버로 올리지 않고 이 기기에서
            바로 분석해요.
          </p>

          <div className="mt-3 flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                void onFileChange(file);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-[var(--totd-accent)] px-3 text-[12px] font-semibold text-[var(--totd-on-accent)] hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileUp className="size-4" />
              )}
              {busy ? "PDF 읽는 중…" : result ? "다른 PDF 고르기" : "PDF 파일 선택"}
            </button>
            {fileName ? (
              <span className="min-w-0 truncate text-[11px] font-medium text-[var(--totd-muted)]">
                {fileName}
              </span>
            ) : null}
          </div>

          {error ? (
            <p className="mt-2 flex items-start gap-2 rounded-xl bg-[var(--totd-danger-soft)] px-3 py-2 text-[12px] font-medium leading-relaxed text-[var(--totd-danger-ink)]">
              <TriangleAlert className="mt-1 size-4 shrink-0" />
              {error}
            </p>
          ) : null}

          {result ? (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--totd-accent-wash-2)] px-3 py-2">
                <p className="text-[13px] font-semibold text-[var(--foreground)]">
                  {result.monthLabel}
                </p>
                <p className="text-[11px] font-medium text-[var(--totd-muted)]">
                  내 근무·휴무 {shiftRows.length}건 · 공지 {noticeRows.length}건
                </p>
              </div>

              {result.warnings.map((w) => (
                <p
                  key={w}
                  className="rounded-xl bg-[var(--totd-danger-soft)] px-3 py-2 text-[11px] font-medium leading-relaxed text-[var(--totd-danger-ink)]"
                >
                  {w}
                </p>
              ))}

              {examKeyword.trim() ? (
                <p className="px-1 text-[11px] font-medium leading-relaxed text-[var(--totd-muted)]">
                  담당 시험 “{examKeyword.trim()}” 필터 적용 — 다른 시험 공지{" "}
                  {hiddenNoticeCount}건 숨김
                </p>
              ) : null}

              {visibleRows.length > 0 ? (
                <>
                  <div className="flex items-center justify-between px-1">
                    <p className="text-[11px] font-semibold text-[var(--totd-muted)]">
                      달력에 반영할 항목을 골라 주세요
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleGroup(visibleRows, true)}
                        className="min-h-8 rounded-lg px-2 text-[11px] font-medium text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-wash-2)]"
                      >
                        전체 선택
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleGroup(visibleRows, false)}
                        className="min-h-8 rounded-lg px-2 text-[11px] font-medium text-[var(--totd-muted)] hover:bg-[var(--totd-hover)]"
                      >
                        전체 해제
                      </button>
                    </div>
                  </div>

                  {shiftRows.length > 0 ? (
                    <div>
                      <p className="px-1 text-[11px] font-semibold text-[var(--totd-muted)]">
                        내 근무·휴무
                      </p>
                      <ul className="mt-1 space-y-1">{shiftRows.map(renderRow)}</ul>
                    </div>
                  ) : null}

                  {noticeRows.length > 0 ? (
                    <div>
                      <p className="px-1 text-[11px] font-semibold text-[var(--totd-muted)]">
                        공지일 (시험일 · 점수발표일 · 공휴일)
                      </p>
                      <ul className="mt-1 space-y-1">{noticeRows.map(renderRow)}</ul>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="px-1 text-[12px] text-[var(--totd-muted)]">
                  없음
                </p>
              )}
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 shadow-[inset_0_1px_0_var(--totd-gray-100)] px-4 py-3">
          <button
            type="button"
            disabled={applying}
            onClick={onClose}
            className="min-h-9 rounded-xl px-3 text-[12px] font-semibold text-[var(--totd-muted)] hover:bg-[var(--totd-hover)] disabled:opacity-40"
          >
            취소
          </button>
          <button
            type="button"
            disabled={!result || checkedRows.length === 0 || applying || busy}
            onClick={() => void onApplyClick()}
            className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-[var(--totd-accent)] px-3 text-[12px] font-semibold text-[var(--totd-on-accent)] hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
          >
            {applying ? "반영 중…" : `달력에 반영 (${checkedRows.length}건)`}
          </button>
        </div>
      </div>
    </div>
  );
}
