"use client";

import { useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createEvent } from "@/lib/client-api";
import { APPLICANT_NAME } from "@/lib/leave-forms";
import type { ScheduleImportEntry, ScheduleImportResult } from "@/lib/schedule-import";
import { EVENT_KIND_LABEL, type CalendarEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  year: number;
  monthIndex: number; // 0-11
  setError: (message: string | null) => void;
  onImported: (events: CalendarEvent[]) => void;
};

async function fileToBase64(file: File): Promise<{ base64: string; mime: string }> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return { base64: btoa(binary), mime: file.type || "image/png" };
}

export function ScheduleImport({
  year,
  monthIndex,
  setError,
  onImported,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ScheduleImportResult | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  async function onPick(file: File | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setDraft(null);
    try {
      const { base64, mime } = await fileToBase64(file);
      const res = await fetch("/api/schedule-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: mime,
          year,
          month: monthIndex + 1,
          person: APPLICANT_NAME,
        }),
      });
      const data = (await res.json()) as ScheduleImportResult & { error?: string };
      if (!res.ok) {
        setError(data.error || "근무표 인식에 실패했어요.");
        return;
      }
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
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function applySelected() {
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
        const event = await createEvent({
          date: e.date,
          kind: e.kind,
          title: e.title || EVENT_KIND_LABEL[e.kind],
          leaveSlot: e.leaveSlot,
        });
        created.push(event);
      }
      onImported(created);
      setDraft(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "반영 실패");
    } finally {
      setBusy(false);
    }
  }

  function labelOf(e: ScheduleImportEntry): string {
    const slot =
      e.leaveSlot === "am" ? " · 오전" : e.leaveSlot === "pm" ? " · 오후" : "";
    return `${e.date.slice(5).replace("-", ".")} ${EVENT_KIND_LABEL[e.kind]}${slot}`;
  }

  return (
    <div className="mx-4 mb-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void onPick(e.target.files?.[0] ?? null)}
      />
      <Button
        type="button"
        disabled={busy}
        className="h-9 w-full gap-2 rounded-xl bg-[#191F28] text-[12px] font-semibold text-white hover:bg-[#333D4B] disabled:opacity-40"
        onClick={() => inputRef.current?.click()}
      >
        {busy ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <Camera className="size-3.5" />
        )}
        근무표 사진으로 넣기 ({APPLICANT_NAME})
      </Button>

      {draft ? (
        <div className="mt-2 rounded-2xl bg-[#F9FAFB] px-3 py-3">
          <p className="text-[12px] font-bold text-[#191F28]">
            {draft.month}월 · {draft.person} 일정 미리보기
          </p>
          <p className="mt-0.5 text-[11px] text-[#8B95A1]">
            체크한 항목만 캘린더에 넣어요. 틀린 건 빼 주세요.
          </p>
          {draft.entries.length === 0 ? (
            <p className="mt-2 text-[12px] text-[#F04452]">
              인식된 내 일정이 없어요.
            </p>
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
              onClick={() => setDraft(null)}
            >
              취소
            </Button>
            <Button
              type="button"
              disabled={busy || draft.entries.length === 0}
              className={cn(
                "h-8 flex-1 rounded-xl bg-[#3182F6] text-[12px] text-white hover:bg-[#1B64DA]",
              )}
              onClick={() => void applySelected()}
            >
              캘린더에 반영
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
