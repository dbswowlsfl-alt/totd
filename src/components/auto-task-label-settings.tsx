"use client";

import { useEffect, useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchAutoTaskLabelRules,
  saveAutoTaskLabelRules,
  type AutoTaskLabelRuleDto,
  type TaskLabelDto,
} from "@/lib/client-api";
import { cn } from "@/lib/utils";

type Props = {
  taskLabels: TaskLabelDto[];
  setError: (message: string | null) => void;
};

type RuleDraft = {
  id?: string;
  taskTitle: string;
  labelId: string | null;
};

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
            : "bg-[var(--totd-gray-100)] text-[#8B95A1]",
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
            value === label.id ? "text-white" : "bg-[var(--totd-gray-100)] text-[#4E5968]",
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

function toDrafts(rules: AutoTaskLabelRuleDto[]): RuleDraft[] {
  return rules.map((r) => ({
    id: r.id,
    taskTitle: r.taskTitle,
    labelId: r.labelId,
  }));
}

export function AutoTaskLabelSettings({ taskLabels, setError }: Props) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const [drafts, setDrafts] = useState<RuleDraft[]>([]);

  useEffect(() => {
    void fetchAutoTaskLabelRules()
      .then((next) => {
        setDrafts(toDrafts(next));
        setSaved(true);
      })
      .catch(() => undefined);
  }, []);

  function markDirty() {
    setSaved(false);
  }

  async function onSave() {
    setBusy(true);
    setError(null);
    try {
      const next = await saveAutoTaskLabelRules(drafts);
      setDrafts(toDrafts(next));
      setSaved(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "자동 할 일 카테고리 저장에 실패했어요.",
      );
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
        <div className="mt-3 space-y-3 rounded-2xl bg-[var(--totd-gray-50)] p-3 ring-1 ring-[var(--totd-border)]">
          <p className="text-[12px] leading-snug text-[#8B95A1]">
            특정 제목으로 자동 붙는 할 일(옵카·채널관리 등)마다 카테고리를
            지정할 수 있어요. 규칙을 추가·수정하고 저장하면 같은 제목의 기존
            할 일에도 반영돼요.
          </p>
          <ul className="space-y-3">
            {drafts.map((row, index) => (
              <li
                key={row.id ?? `new-${index}`}
                className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-[var(--totd-border)]"
              >
                <RuleTitleRow
                  title={row.taskTitle}
                  onTitleChange={(taskTitle) => {
                    setDrafts((prev) => {
                      const next = [...prev];
                      next[index] = { ...next[index]!, taskTitle };
                      return next;
                    });
                    markDirty();
                  }}
                  onRemove={() => {
                    setDrafts((prev) => prev.filter((_, i) => i !== index));
                    markDirty();
                  }}
                />
                <LabelPicker
                  value={row.labelId}
                  labels={taskLabels}
                  onChange={(labelId) => {
                    setDrafts((prev) => {
                      const next = [...prev];
                      next[index] = { ...next[index]!, labelId };
                      return next;
                    });
                    markDirty();
                  }}
                />
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            className="h-9 w-full rounded-xl border-dashed text-[12px] font-bold"
            onClick={() => {
              setDrafts((prev) => [...prev, { taskTitle: "", labelId: null }]);
              markDirty();
            }}
          >
            <Plus className="mr-1 size-3.5" />
            규칙 추가
          </Button>
          <Button
            type="button"
            disabled={busy || drafts.some((d) => !d.taskTitle.trim())}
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

function RuleTitleRow({
  title,
  onTitleChange,
  onRemove,
}: {
  title: string;
  onTitleChange: (v: string) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder="할 일 제목 (정확히 일치할 때 적용)"
        maxLength={120}
        className="h-9 flex-1 rounded-lg border-0 bg-[var(--totd-gray-50)] px-3 text-[12px] shadow-none"
      />
      <button
        type="button"
        onClick={onRemove}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-[#B0B8C1] hover:bg-[#FEF2F2] hover:text-[#F04452]"
        aria-label="규칙 삭제"
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}