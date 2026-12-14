"use client";

import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createEvent } from "@/lib/client-api";
import { compressSchedulePhoto } from "@/lib/image-compress";
import type {
  ScheduleImportEntry,
  ScheduleImportResult,
} from "@/lib/schedule-import";
import { EVENT_KIND_LABEL, type CalendarEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

const PERSON_NAME_KEY = "totd-schedule-person-name";

function loadSavedPersonName(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(PERSON_NAME_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

type UseArgs = {
  year: number;
  monthIndex: number;
  setError: (message: string | null) => void;
  onImported: (events: CalendarEvent[]) => void;
};

function labelOf(e: ScheduleImportEntry): string {
  const slot =
    e.leaveSlot === "am" ? " · 오전" : e.leaveSlot === "pm" ? " · 오후" : "";
  return `${e.date.slice(5).replace("-", ".")} ${EVENT_KIND_LABEL[e.kind]}${slot}`;
}

export function useScheduleImport({
  year,
  monthIndex,
  setError,
  onImported,
}: UseArgs) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [personName, setPersonName] = useState(loadSavedPersonName);
  const [draft, setDraft] = useState<ScheduleImportResult | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const openPicker = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const onPick = useCallback(
    (file: File | null) => {
      if (!file) return;
      setError(null);
      setDraft(null);
      setConsentChecked(false);
      setPersonName(loadSavedPersonName());
      setPendingFile(file);
      if (inputRef.current) inputRef.current.value = "";
    },
    [setError],
  );

  const cancelPending = useCallback(() => {
    setPendingFile(null);
    setConsentChecked(false);
  }, []);

  const confirmAndAnalyze = useCallback(async () => {
    if (!pendingFile || !consentChecked) return;
    const person = personName.trim() || "본인";
    try {
      localStorage.setItem(PERSON_NAME_KEY, personName.trim());
    } catch {
      /* ignore */
    }
    const file = pendingFile;
    setBusy(true);
    setError(null);
    setDraft(null);
    let base64 = "";
    try {
      const encoded = await compressSchedulePhoto(file);
      base64 = encoded.base64;
      const res = await fetch("/api/schedule-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: encoded.mime,
          year,
          month: monthIndex + 1,
          person,
          consentOpenAi: true,
        }),
      });
      // 인식 요청 직후 브라우저 메모리의 원본 base64 파기
      base64 = "";
      const data = (await res.json().catch(() => ({}))) as ScheduleImportResult & {
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "근무표 인식에 실패했어요.");
        return;
      }
      setPendingFile(null);
      setConsentChecked(false);
      setDraft(data);
      const sel: Record<string, boolean> = {};
      for (const e of data.entries) {
        sel[`${e.date}:${e.kind}:${e.leaveSlot ?? ""}`] = true;
      }
      setSelected(sel);
      if (data.warnings[0]) setError(data.warnings[0]);
    } catch (error) {
      setError(error instanceof Error ? error.message : "업로드 실패");
    } finally {
      base64 = "";
      setBusy(false);
    }
  }, [consentChecked, monthIndex, pendingFile, personName, setError, year]);

  const applySelected = useCallback(async () => {
    if (!draft) return;
    const picks = draft.entries.filter(
      (e) => selected[`${e.date}:${e.kind}:${e.leaveSlot ?? ""}`],
    );
    if (picks.length === 0) {
      setError("반영할 항목을 골라 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created: CalendarEvent[] = [];
      for (const e of picks) {
        const { event, followUps } = await createEvent({
          date: e.date,
          kind: e.kind,
          title: e.title || EVENT_KIND_LABEL[e.kind],
          leaveSlot: e.leaveSlot,
        });
        created.push(event, ...followUps);
      }
      onImported(created);
      setDraft(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "반영 실패");
    } finally {
      setBusy(false);
    }
  }, [draft, onImported, selected, setError]);

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      capture="environment"
      className="hidden"
      onChange={(e) => void onPick(e.target.files?.[0] ?? null)}
    />
  );

  return {
    busy,
    pendingFile,
    consentChecked,
    setConsentChecked,
    personName,
    setPersonName,
    cancelPending,
    confirmAndAnalyze,
    draft,
    selected,
    setSelected,
    openPicker,
    clearDraft: () => setDraft(null),
    applySelected,
    fileInput,
  };
}

export function ScheduleImportConsent({
  fileName,
  checked,
  onCheckedChange,
  personName,
  onPersonNameChange,
  busy,
  onCancel,
  onConfirm,
}: {
  fileName: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  personName: string;
  onPersonNameChange: (name: string) => void;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="mx-4 mb-3 rounded-2xl bg-[#F9FAFB] px-3.5 py-3">
      <p className="text-[12px] font-bold text-[#191F28]">
        근무표 사진 외부 전송 동의
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-[#4E5968]">
        선택한 사진(<span className="font-medium">{fileName}</span>)을 분석하기
        위해 이미지가 OpenAI(외부 AI 서비스)로 전송돼요. 사진에 포함된 동료
        이름 등도 함께 전달되며, 분석 직후 서버에 저장하지 않고 바로 폐기해요.
        iPhone HEIC도 가능하면 JPG로 바꿔서 올려요.
      </p>
      <label className="mt-2.5 block text-[11px] font-semibold text-[#4E5968]">
        근무표에서 찾을 내 이름
        <Input
          value={personName}
          disabled={busy}
          onChange={(e) => onPersonNameChange(e.target.value)}
          placeholder="예: 송용주"
          className="mt-1 h-8 rounded-lg border-0 bg-white px-2.5 text-[12px] font-medium text-[#191F28] shadow-none"
        />
      </label>
      <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-[11.5px] font-medium text-[#191F28]">
        <input
          type="checkbox"
          checked={checked}
          disabled={busy}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="mt-0.5"
        />
        <span>위 내용을 확인했고 OpenAI 전송에 동의해요.</span>
      </label>
      <div className="mt-2.5 flex gap-2">
        <Button
          type="button"
          variant="ghost"
          className="h-8 flex-1 rounded-xl text-[12px]"
          disabled={busy}
          onClick={onCancel}
        >
          취소
        </Button>
        <Button
          type="button"
          disabled={busy || !checked || !personName.trim()}
          className="h-8 flex-1 rounded-xl bg-[#3182F6] text-[12px] text-white hover:bg-[#1B64DA]"
          onClick={onConfirm}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : "동의하고 분석"}
        </Button>
      </div>
    </div>
  );
}

export function ScheduleImportCamButton({
  busy,
  onClick,
  className,
}: {
  busy: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      aria-label="근무표 사진"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[#191F28] text-white transition-opacity hover:opacity-90 disabled:opacity-40",
        className,
      )}
    >
      {busy ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <Camera className="size-3.5" />
      )}
    </button>
  );
}

export function ScheduleImportDraft({
  draft,
  selected,
  setSelected,
  busy,
  onCancel,
  onApply,
}: {
  draft: ScheduleImportResult;
  selected: Record<string, boolean>;
  setSelected: Dispatch<SetStateAction<Record<string, boolean>>>;
  busy: boolean;
  onCancel: () => void;
  onApply: () => void;
}) {
  return (
    <div className="mx-4 mb-3 rounded-2xl bg-[#F9FAFB] px-3 py-3">
      <p className="text-[12px] font-bold text-[#191F28]">
        {draft.month}월 · {draft.person}
      </p>
      {draft.usedAi ? (
        <p className="mt-1 text-[10px] leading-snug text-[#8B95A1]">
          이 사진은 인식을 위해 OpenAI로 전송됐어요.
        </p>
      ) : null}
      {draft.entries.length === 0 ? (
        <p className="mt-2 text-[12px] text-[#F04452]">인식된 일정이 없어요.</p>
      ) : (
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
          {draft.entries.map((e) => {
            const key = `${e.date}:${e.kind}:${e.leaveSlot ?? ""}`;
            return (
              <li key={key}>
                <label className="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-1 hover:bg-white">
                  <input
                    type="checkbox"
                    checked={Boolean(selected[key])}
                    onChange={(ev) =>
                      setSelected((prev) => ({
                        ...prev,
                        [key]: ev.target.checked,
                      }))
                    }
                    className="mt-1"
                  />
                  <span className="min-w-0">
                    <span className="block text-[12px] font-semibold text-[#191F28]">
                      {labelOf(e)}
                    </span>
                    <span className="block truncate text-[10px] text-[#8B95A1]">
                      {e.raw}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2 flex gap-2">
        <Button
          type="button"
          variant="ghost"
          className="h-8 flex-1 rounded-xl text-[12px]"
          disabled={busy}
          onClick={onCancel}
        >
          취소
        </Button>
        <Button
          type="button"
          disabled={busy || draft.entries.length === 0}
          className="h-8 flex-1 rounded-xl bg-[#3182F6] text-[12px] text-white hover:bg-[#1B64DA]"
          onClick={onApply}
        >
          반영
        </Button>
      </div>
    </div>
  );
}
