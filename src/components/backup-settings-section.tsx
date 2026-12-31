"use client";

import { useRef, useState } from "react";
import {
  ChevronDown,
  CircleCheck,
  Database,
  Download,
  Loader2,
  Upload,
} from "lucide-react";
import { formatKstDateTime, todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

type BackupTablePreview = {
  table: string;
  label: string;
  incoming: number;
  existing: number;
  conflicts: number;
  newCount: number;
  willDelete: number;
};

type ImportPreviewResponse = {
  ok: boolean;
  dryRun: boolean;
  mode: "merge" | "replace";
  summary: {
    format: string;
    version: number;
    exportedAt: string | null;
    sourceOwnerSub: string | null;
    sourceStage: string | null;
    scopeRewritten: boolean;
    totalIncoming: number;
    totalExisting: number;
    totalConflicts: number;
    totalNew: number;
    totalWillDelete: number;
    tables: BackupTablePreview[];
  };
  validation: { valid: boolean; errors: string[]; warnings: string[] };
};

type ImportApplyResponse = ImportPreviewResponse & {
  applied: {
    inserted: number;
    updated: number;
    deletedExisting: number;
    totalApplied: number;
  };
};

type PreviewState = {
  fileName: string;
  fileSize: number;
  backup: unknown;
  response: ImportPreviewResponse;
};

type Message = { kind: "error" | "success" | "info"; text: string };

const MAX_CLIENT_FILE_BYTES = 25 * 1024 * 1024;
const VERCEL_BODY_HINT_BYTES = 4.5 * 1024 * 1024;

export function BackupSettingsSection() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"export" | "preview" | "apply" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onDownload() {
    setBusy("export");
    setMessage(null);
    try {
      const res = await fetch("/api/backup/export", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error || "백업 파일을 만들지 못했어요.");
      }
      const disposition = res.headers.get("content-disposition") ?? "";
      const filename =
        disposition.match(/filename="([^"]+)"/)?.[1] ||
        `totd-backup-${todayKeyKst()}.json`;
      const text = await res.text();

      type ExportMeta = {
        totalRows?: number;
        counts?: Record<string, number>;
        includedTables?: unknown[];
      };
      let parsed: ExportMeta | null = null;
      try {
        parsed = JSON.parse(text) as ExportMeta;
      } catch {
        parsed = null;
      }

      const blob = new Blob([text], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      const totalRows =
        typeof parsed?.totalRows === "number" ? parsed.totalRows : null;
      const nonEmptyTables = parsed?.counts
        ? Object.values(parsed.counts).filter((n) => n > 0).length
        : null;
      const tableCount = Array.isArray(parsed?.includedTables)
        ? parsed.includedTables.length
        : null;

      setMessage({
        kind: "success",
        text:
          totalRows !== null
            ? `백업 완료 · ${filename} · 총 ${totalRows.toLocaleString()}건${nonEmptyTables !== null ? ` (${nonEmptyTables}개 테이블)` : ""}${tableCount ? ` · 전체 ${tableCount}개 테이블` : ""}`
            : `백업 완료 · ${filename}`,
      });
    } catch (e) {
      setMessage({
        kind: "error",
        text: e instanceof Error ? e.message : "백업 파일을 만들지 못했어요.",
      });
    } finally {
      setBusy(null);
    }
  }

  function clearPreview() {
    setPreview(null);
    setMessage(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function onPickFile(file: File | null) {
    if (!file) return;
    setMessage(null);
    setPreview(null);
    if (file.size > MAX_CLIENT_FILE_BYTES) {
      setMessage({
        kind: "error",
        text: `백업 파일이 너무 커요. 최대 ${Math.round(MAX_CLIENT_FILE_BYTES / 1024 / 1024)}MB까지 불러올 수 있어요.`,
      });
      if (fileRef.current) fileRef.current.value = "";
      return;
    }

    setBusy("preview");
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error(
          "JSON 파일을 읽을 수 없어요. totd 전체 백업 파일(JSON)인지 확인해 주세요.",
        );
      }
      const res = await fetch("/api/backup/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ backup: parsed, dryRun: true, mode: "merge" }),
      });
      const json = (await res.json().catch(() => null)) as
        | (ImportPreviewResponse & { error?: string })
        | null;
      if (!res.ok || !json) {
        throw new Error(json?.error || "백업 파일을 검사하지 못했어요.");
      }
      setPreview({
        fileName: file.name,
        fileSize: file.size,
        backup: parsed,
        response: json,
      });
    } catch (e) {
      setMessage({
        kind: "error",
        text: e instanceof Error ? e.message : "백업 파일을 검사하지 못했어요.",
      });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onApply() {
    if (!preview || !preview.response.validation.valid) return;
    const total = preview.response.summary.totalIncoming;
    const ok = window.confirm(
      `백업의 ${total.toLocaleString()}건을 지금 계정 데이터에 복원(병합)할까요?\n\n· 같은 항목은 백업 내용으로 덮어써요.\n· 백업에 없는 기존 항목은 그대로 둬요.`,
    );
    if (!ok) return;

    setBusy("apply");
    setMessage(null);
    try {
      const res = await fetch("/api/backup/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          backup: preview.backup,
          dryRun: false,
          mode: "merge",
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | (ImportApplyResponse & { error?: string })
        | null;
      if (!res.ok || !json) {
        throw new Error(json?.error || "복원하지 못했어요.");
      }
      setMessage({
        kind: "success",
        text: `복원 완료 · 새로 ${json.applied.inserted.toLocaleString()}건 · 갱신 ${json.applied.updated.toLocaleString()}건. 새로고침하면 전체 화면에 반영돼요.`,
      });
      setPreview(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      setMessage({
        kind: "error",
        text: e instanceof Error ? e.message : "복원하지 못했어요.",
      });
    } finally {
      setBusy(null);
    }
  }

  const summary = preview?.response.summary;
  const validation = preview?.response.validation;
  const tablesWithRows = summary
    ? summary.tables.filter((t) => t.incoming > 0)
    : [];

  return (
    <section className="mt-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
        aria-expanded={open}
      >
        <h2 className="flex items-center gap-1.5 text-[13px] font-bold tracking-wide text-[#8B95A1]">
          <Database className="size-3.5" />
          데이터 백업 · 복원
        </h2>
        <ChevronDown
          className={cn(
            "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div className="mt-3 space-y-2.5">
          <p className="text-[12px] leading-snug break-keep text-[#8B95A1]">
            모든 데이터를 JSON 파일 1장으로 내려받고, 새 DB(Vercel + Neon)에
            그대로 복원해요. 비밀번호·PIN 해시는 백업에서 빠져요.
          </p>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void onDownload()}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--totd-accent)] text-[13px] font-semibold text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-60"
          >
            {busy === "export" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
            {busy === "export" ? "백업 만드는 중…" : "전체 JSON 백업 내려받기"}
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void onPickFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => fileRef.current?.click()}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--totd-gray-100)] text-[13px] font-semibold text-[#4E5968] hover:bg-[var(--totd-border)] disabled:opacity-60"
          >
            {busy === "preview" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {busy === "preview"
              ? "백업 검사하는 중…"
              : "백업 파일 불러오기(미리보기)"}
          </button>

          {message ? (
            <div
              className={cn(
                "rounded-xl px-3 py-2 text-[12px] leading-snug break-keep",
                message.kind === "error"
                  ? "bg-[#FFF0F1] text-[#D90429]"
                  : message.kind === "success"
                    ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
                    : "bg-[var(--totd-gray-100)] text-[#4E5968]",
              )}
            >
              {message.text}
            </div>
          ) : null}

          {preview && summary && validation ? (
            <div className="rounded-2xl bg-[var(--totd-gray-50)] px-3 py-3 ring-1 ring-[var(--totd-border)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-semibold text-[#191F28]">
                    {preview.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#8B95A1] tabular-nums">
                    {summary.exportedAt
                      ? `내려받은 시각 ${formatKstDateTime(summary.exportedAt)} · `
                      : ""}
                    총 {summary.totalIncoming.toLocaleString()}건
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={clearPreview}
                  className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#8B95A1] hover:bg-[#EEF0F4] disabled:opacity-60"
                >
                  닫기
                </button>
              </div>

              {summary.scopeRewritten ? (
                <p className="mt-2 rounded-lg bg-[var(--totd-soft)] px-2.5 py-2 text-[11px] leading-snug break-keep text-[var(--totd-blue-press)]">
                  다른 계정·스테이지에서 내려받은 백업이에요. 지금 로그인한
                  계정의 데이터로 복원돼요.
                </p>
              ) : null}

              {preview.fileSize > VERCEL_BODY_HINT_BYTES ? (
                <p className="mt-2 rounded-lg bg-[var(--totd-warm-soft)] px-2.5 py-2 text-[11px] leading-snug break-keep text-[var(--totd-warm-ink)]">
                  파일이 4.5MB를 넘어요. Vercel 웹 배포에서는 요청 크기 제한에
                  걸릴 수 있으니 로컬·데스크톱 Totd에서 복원해 주세요.
                </p>
              ) : null}

              {!validation.valid ? (
                <ul className="mt-2 space-y-1 rounded-lg bg-[#FFF0F1] px-2.5 py-2 text-[11px] leading-snug break-keep text-[#D90429]">
                  {validation.errors.slice(0, 5).map((err, idx) => (
                    <li key={idx}>• {err}</li>
                  ))}
                  {validation.errors.length > 5 ? (
                    <li>… 외 {validation.errors.length - 5}개</li>
                  ) : null}
                </ul>
              ) : (
                <>
                  <div className="mt-2 max-h-52 space-y-1 overflow-y-auto pr-0.5">
                    {tablesWithRows.map((t) => (
                      <div
                        key={t.table}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-[var(--totd-border)]"
                      >
                        <span className="min-w-0 truncate text-[12px] font-medium text-[#4E5968]">
                          {t.label}
                        </span>
                        <span className="shrink-0 text-[12px] font-semibold text-[#191F28] tabular-nums">
                          {t.incoming.toLocaleString()}건
                          {t.conflicts > 0 ? (
                            <span className="ml-1 text-[11px] font-medium text-[#8B95A1]">
                              (기존 {t.conflicts.toLocaleString()} 덮어씀)
                            </span>
                          ) : null}
                        </span>
                      </div>
                    ))}
                    {summary.totalIncoming === 0 ? (
                      <p className="py-2 text-center text-[12px] text-[#8B95A1]">
                        백업에 들어 있는 데이터가 0건이에요.
                      </p>
                    ) : null}
                  </div>

                  {validation.warnings.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-[11px] leading-snug break-keep text-[var(--totd-warm-ink)]">
                      {validation.warnings.map((w, idx) => (
                        <li key={idx}>• {w}</li>
                      ))}
                    </ul>
                  ) : null}

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void onApply()}
                    className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#191F28] text-[13px] font-semibold text-white hover:bg-[#333D4B] disabled:opacity-60"
                  >
                    {busy === "apply" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CircleCheck className="size-4" />
                    )}
                    {busy === "apply" ? "복원하는 중…" : "이 데이터로 복원하기"}
                  </button>
                  <p className="mt-1.5 text-[11px] leading-snug break-keep text-[#B0B8C1]">
                    같은 항목은 백업 내용으로 덮어쓰고(병합), 백업에 없는 기존
                    항목은 그대로 둬요. 누르면 확인 창이 한 번 더 떠요.
                  </p>
                </>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
