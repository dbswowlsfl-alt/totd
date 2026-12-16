"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AUTO_TASK_CHANNEL_TITLE,
  AUTO_TASK_FEEDBACK_TITLE,
  AUTO_TASK_OPTALK_TITLE,
} from "@/lib/checklist";
import {
  fetchAutoTaskLabelPrefs,
  saveAutoTaskLabelPrefs,
  type AutoTaskLabelPrefsDto,
  type TaskLabelDto,
} from "@/lib/client-api";
import { cn } from "@/lib/utils";

type Props = {
  taskLabels: TaskLabelDto[];
  setError: (message: string | null) => void;
};

const ROWS: { key: keyof AutoTaskLabelPrefsDto; title: string }[] = [
  { key: "optalk", title: AUTO_TASK_OPTALK_TITLE },
  { key: "channel", title: AUTO_TASK_CHANNEL_TITLE },
  { key: "feedback", title: AUTO_TASK_FEEDBACK_TITLE },
];

function LabelPicker({
  value,
  labels,
  onChange,
}: {
  value: string | null;
  labels: TaskLabelDto[];
  onChange: (next: string | null) => void;
}) {
  if (labels.length === 0) {
    return (
      <p className="text-[11px] text-[#8B95A1]">
        설정에서 할 일 카테고리를 먼저 만들어 주세요.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        onClick={() => onChange(null)}
        className={cn(
          "rounded-full px-2.5 py-1 text-[11px] font-bold",
          value == null
            ? "bg-[#191F28] text-white"
            : "bg-[#F2F4F6] text-[#8B95A1]",
        )}
      >
        없음
      </button>
      {labels.map((label) => (
        <button
          key={label.id}
          type="button"
          onClick={() => onChange(value === label.id ? null : label.id)}
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold",
            value === label.id ? "text-white" : "bg-[#F2F4F6] text-[#4E5968]",
          )}
          style={
            value === label.id ? { backgroundColor: label.color } : undefined
          }
        >
          <span
            className="size-1.5 rounded-full"
            style={{ backgroundColor: label.color }}
          />
          {label.name}
        </button>
      ))}
    </div>
  );
}

export function AutoTaskLabelSettings({ taskLabels, setError }: Props) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const [prefs, setPrefs] = useState<AutoTaskLabelPrefsDto>({
    optalk: null,
    channel: null,
    feedback: null,
  });

  useEffect(() => {
    void fetchAutoTaskLabelPrefs()
      .then((next) => {
        setPrefs(next);
        setSaved(true);
      })
      .catch(() => undefined);
  }, []);

  async function onSave() {
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const next = await saveAutoTaskLabelPrefs(prefs);
      setPrefs(next);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "자동 할 일 카테고리 저장 실패");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
        aria-expanded={open}
      >
        <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
          자동 할 일 카테고리
        </h2>
        <span className="text-[11px] font-semibold text-[#B0B8C1]">
          {open ? "접기" : "펼치기"}
        </span>
      </button>
      {open ? (
        <div className="mt-3 space-y-3 rounded-2xl bg-[#F9FAFB] p-3 ring-1 ring-[#F2F4F6]">
          <p className="text-[12px] leading-snug text-[#8B95A1]">
            옵카·채널관리·피드백처럼 자동으로 붙는 할 일에도 카테고리를
            지정해요. 저장하면 같은 제목의 기존 할 일에도 반영돼요.
          </p>
          {ROWS.map((row) => (
            <div key={row.key} className="space-y-1.5">
              <p className="text-[12px] font-bold text-[#4E5968]">{row.title}</p>
              <LabelPicker
                value={prefs[row.key]}
                labels={taskLabels}
                onChange={(next) => {
                  setPrefs((prev) => ({ ...prev, [row.key]: next }));
                  setSaved(false);
                }}
              />
            </div>
          ))}
          <Button
            type="button"
            disabled={busy}
            onClick={() => void onSave()}
            className="h-10 w-full rounded-xl bg-[#191F28] text-[13px] font-semibold text-white hover:bg-[#333D4B]"
          >
            {saved ? (
              <>
                <Check className="mr-1 size-3.5" />
                저장됨
              </>
            ) : (
              "저장"
            )}
          </Button>
        </div>
      ) : null}
    </section>
  );
}