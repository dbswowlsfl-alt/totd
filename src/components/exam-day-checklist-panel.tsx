"use client";

import { useCallback, useEffect, useState } from "react";
import { Upload, X } from "lucide-react";
import { saveExamDayChecklistApi } from "@/lib/client-api";
import {
  parseChecklistText,
  parseChecklistXlsx,
  type ExamDayChecklistItem,
} from "@/lib/exam-day-checklist";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";

const DONE_KEY = "totd-exam-day-checks";

function loadDone(programId: string, occurrence: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(`${DONE_KEY}:${programId}:${occurrence}`);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function persistDone(programId: string, occurrence: string, ids: Set<string>) {
  try {
    localStorage.setItem(
      `${DONE_KEY}:${programId}:${occurrence}`,
      JSON.stringify(Array.from(ids)),
    );
  } catch {
    /* ignore */
  }
}

type Props = {
  open: boolean;
  onClose: () => void;
  programId: string;
  occurrence: string;
  items: ExamDayChecklistItem[];
  onSaved: (items: ExamDayChecklistItem[]) => void;
  setError: (message: string | null) => void;
};

export function ExamDayChecklistPanel({
  open,
  onClose,
  programId,
  occurrence,
  items,
  onSaved,
  setError,
}: Props) {
  const [draft, setDraft] = useState(items);
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const [importText, setImportText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(items);
  }, [items]);

  useEffect(() => {
    if (open) setDone(loadDone(programId, occurrence));
  }, [open, programId, occurrence]);

  const toggleDone = useCallback(
    (id: string) => {
      setDone((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        persistDone(programId, occurrence, next);
        return next;
      });
    },
    [programId, occurrence],
  );

  if (!open) return null;

  async function applyImport(fromText: string) {
    const parsed = parseChecklistText(fromText);
    if (parsed.length === 0) {
      setError("가져올 항목이 없어요. 한 줄에 하나씩 붙여 넣거나 .xlsx를 다시 저장해 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const bundle = await saveExamDayChecklistApi(programId, parsed);
      const program = bundle.programs.find((p) => p.id === programId);
      const next = program?.examDayChecklist ?? parsed;
      setDraft(next);
      onSaved(next);
      setImportText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onFileChange(file: File | null) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      setBusy(true);
      setError(null);
      try {
        const buf = await file.arrayBuffer();
        const parsed = await parseChecklistXlsx(buf);
        if (parsed.length === 0) {
          setError("시트에서 항목을 찾지 못했어요. 파일이 손상됐을 수 있어요.");
          return;
        }
        const bundle = await saveExamDayChecklistApi(programId, parsed);
        const program = bundle.programs.find((p) => p.id === programId);
        const next = program?.examDayChecklist ?? parsed;
        setDraft(next);
        onSaved(next);
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "엑셀을 읽지 못했어요. csv로 저장하거나 항목을 복사해 붙여 넣어 주세요.",
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    const text = await file.text().catch(() => "");
    if (text.trim()) {
      void applyImport(text);
      return;
    }
    setError(
      "이 파일 형식은 아직 읽지 못했어요. 엑셀에서 «다른 이름으로 저장 → csv» 또는 항목을 복사해 아래 칸에 붙여 넣어 주세요.",
    );
  }

  const doneCount = draft.filter((i) => done.has(i.id)).length;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal
      aria-label="시험일 체크리스트"
      onClick={onClose}
    >
      <div
        className="flex max-h-[min(90vh,640px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--totd-border)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[#191F28]">
              시험일 체크리스트
            </h2>
            <p className="mt-0.5 text-[12px] text-[#8B95A1]">
              {formatKoreanDateShort(occurrence)} · 완료 {doneCount}/{draft.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#8B95A1] hover:bg-[var(--totd-gray-100)]"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {draft.length === 0 ? (
            <p className="mb-3 text-[13px] text-[#6B7684]">
              지텔프 시험일 체크리스트 xlsx 항목을 import 하면 여기서 당일 체크할 수
              있어요.
            </p>
          ) : (
            <ul className="mb-3 space-y-1">
              {draft.map((item) => (
                <li key={item.id}>
                  <label
                    className={cn(
                      "flex min-h-[40px] cursor-pointer items-start gap-2 rounded-xl px-3 py-2 text-[13px]",
                      done.has(item.id)
                        ? "bg-[var(--totd-gray-50)] text-[#8B95A1] line-through"
                        : "bg-[var(--totd-gray-50)] text-[#191F28]",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0"
                      checked={done.has(item.id)}
                      onChange={() => toggleDone(item.id)}
                    />
                    <span className="min-w-0 break-keep">{item.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}

          <label className="mb-2 flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[var(--totd-accent)]">
            <Upload className="size-4" />
            xlsx / txt 파일 선택
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              className="sr-only"
              disabled={busy}
              onChange={(e) => void onFileChange(e.target.files?.[0] ?? null)}
            />
          </label>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="또는 체크리스트 항목을 한 줄에 하나씩 붙여 넣기"
            rows={4}
            className="w-full resize-y rounded-xl border border-[var(--totd-border)] bg-[var(--totd-gray-50)] px-3 py-2 text-[13px] text-[#191F28] placeholder:text-[#B0B8C1]"
          />
          <button
            type="button"
            disabled={busy || !importText.trim()}
            onClick={() => void applyImport(importText)}
            className="mt-2 w-full rounded-xl bg-[var(--totd-accent)] py-2.5 text-[13px] font-semibold text-white disabled:opacity-40"
          >
            가져와서 저장
          </button>
        </div>
      </div>
    </div>
  );
}