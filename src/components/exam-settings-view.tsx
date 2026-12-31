"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type ExamMetaDraft = {
  name: string;
  intervalWeeks: number;
  anchorDate: string;
};

type Props = {
  meta: ExamMetaDraft;
  poolA: string[];
  poolB: string[];
  busy: boolean;
  onMetaChange: (next: ExamMetaDraft) => void;
  onPoolAChange: (names: string[]) => void;
  onPoolBChange: (names: string[]) => void;
  onSave: () => void;
  onBack: () => void;
  setupSection?: ReactNode;
};

function PoolEditor({
  label,
  names,
  onChange,
}: {
  label: string;
  names: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="rounded-xl bg-[var(--totd-gray-50)] p-3 ring-1 ring-[var(--totd-border)]">
      <p className="mb-2 text-[13px] font-extrabold text-[#4E5968]">{label}</p>
      <ul className="space-y-1.5">
        {names.map((name, i) => (
          <li key={`${label}-${i}`} className="flex gap-1.5">
            <Input
              value={name}
              onChange={(e) => {
                const next = [...names];
                next[i] = e.target.value;
                onChange(next);
              }}
              className="h-8 flex-1 rounded-lg border-0 bg-white text-[13px]"
              placeholder="단계 이름"
            />
            <button
              type="button"
              onClick={() => onChange(names.filter((_, j) => j !== i))}
              className="grid size-8 place-items-center text-[#B0B8C1] hover:text-[#F04452]"
              aria-label="삭제"
            >
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => onChange([...names, ""])}
        className="mt-2 flex items-center gap-1 text-[12px] font-bold text-[var(--totd-accent)]"
      >
        <Plus className="size-3" />
        칩 추가
      </button>
    </div>
  );
}

function AccordionSection({
  id,
  title,
  openId,
  onOpen,
  children,
}: {
  id: string;
  title: string;
  openId: string | null;
  onOpen: (id: string | null) => void;
  children: ReactNode;
}) {
  const open = openId === id;
  return (
    <section className="mb-2 overflow-hidden rounded-2xl bg-white ring-1 ring-[var(--totd-border)]">
      <button
        type="button"
        onClick={() => onOpen(open ? null : id)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="text-[13px] font-extrabold text-[#191F28]">{title}</span>
        <ChevronDown
          className={cn(
            "size-4 text-[#8B95A1] transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? <div className="border-t border-[var(--totd-border)] px-4 pb-4 pt-3">{children}</div> : null}
    </section>
  );
}

export function ExamSettingsView({
  meta,
  poolA,
  poolB,
  busy,
  onMetaChange,
  onPoolAChange,
  onPoolBChange,
  onSave,
  onBack,
  setupSection,
}: Props) {
  const [openId, setOpenId] = useState<string | null>("meta");

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-6 pt-2 text-[14px]">
      <div className="mb-3 flex items-center gap-2 px-3">
        <button
          type="button"
          onClick={onBack}
          className="grid size-9 place-items-center rounded-xl bg-[var(--totd-gray-100)] text-[#4E5968]"
          aria-label="뒤로"
        >
          <ArrowLeft className="size-4" />
        </button>
        <h2 className="text-[15px] font-extrabold text-[#191F28]">시험 설정</h2>
      </div>

      <div className="px-3">
        <AccordionSection
          id="meta"
          title="시험 정보"
          openId={openId}
          onOpen={setOpenId}
        >
          <Input
            value={meta.name}
            onChange={(e) => onMetaChange({ ...meta, name: e.target.value })}
            placeholder="예: 지텔프"
            className="mb-2 h-10 rounded-xl border-0 bg-[var(--totd-gray-50)] text-[13px] font-semibold"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="number"
              min={1}
              max={12}
              value={meta.intervalWeeks}
              onChange={(e) =>
                onMetaChange({
                  ...meta,
                  intervalWeeks: Math.max(1, Number(e.target.value) || 2),
                })
              }
              className="h-9 w-16 rounded-xl border-0 bg-[var(--totd-gray-50)] text-[13px]"
            />
            <span className="text-[13px] font-semibold text-[#6B7684]">주 간격</span>
            <Input
              type="date"
              value={meta.anchorDate}
              onChange={(e) =>
                onMetaChange({ ...meta, anchorDate: e.target.value })
              }
              className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-[var(--totd-gray-50)] text-[13px]"
            />
          </div>
        </AccordionSection>

        <AccordionSection
          id="pools"
          title="단계·상태 목록"
          openId={openId}
          onOpen={setOpenId}
        >
          <div className="space-y-3">
            <PoolEditor
              label="업무 단계 (순서대로 등록)"
              names={poolA}
              onChange={onPoolAChange}
            />
            <PoolEditor
              label="상태 기록 (진행 중 자유 클릭)"
              names={poolB}
              onChange={onPoolBChange}
            />
          </div>
        </AccordionSection>

        {setupSection ? (
          <AccordionSection
            id="setup"
            title="업무·요일 배정"
            openId={openId}
            onOpen={setOpenId}
          >
            {setupSection}
          </AccordionSection>
        ) : null}

      </div>

      <div className="sticky bottom-0 mt-4 border-t border-[var(--totd-border)] bg-white/95 px-3 py-3 backdrop-blur-sm">
        <Button
          type="button"
          disabled={busy || !meta.name.trim()}
          className="h-11 w-full rounded-xl font-bold"
          onClick={onSave}
        >
          설정 저장
        </Button>
      </div>
    </div>
  );
}
