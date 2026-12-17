"use client";

import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
    <div className="rounded-xl bg-[#F9FAFB] p-3 ring-1 ring-[#F2F4F6]">
      <p className="mb-2 text-[12px] font-extrabold text-[#4E5968]">{label}</p>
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
              className="h-8 flex-1 rounded-lg border-0 bg-white text-[12px]"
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
        className="mt-2 flex items-center gap-1 text-[11px] font-bold text-[#3182F6]"
      >
        <Plus className="size-3" />
        칩 추가
      </button>
    </div>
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
}: Props) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-6 pt-2">
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="grid size-9 place-items-center rounded-xl bg-[#F2F4F6] text-[#4E5968]"
          aria-label="뒤로"
        >
          <ArrowLeft className="size-4" />
        </button>
        <h2 className="text-[15px] font-extrabold text-[#191F28]">시험 설정</h2>
      </div>

      <section className="mb-3 rounded-2xl bg-white p-4 ring-1 ring-[#F2F4F6]">
        <p className="mb-2 text-[11px] font-bold text-[#8B95A1]">1. 시험 이름</p>
        <Input
          value={meta.name}
          onChange={(e) => onMetaChange({ ...meta, name: e.target.value })}
          placeholder="예: TOEIC 정기"
          className="mb-2 h-10 rounded-xl border-0 bg-[#F9FAFB] text-[13px] font-semibold"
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
            className="h-9 w-16 rounded-xl border-0 bg-[#F9FAFB] text-[12px]"
          />
          <span className="text-[12px] font-semibold text-[#6B7684]">주 간격</span>
          <Input
            type="date"
            value={meta.anchorDate}
            onChange={(e) =>
              onMetaChange({ ...meta, anchorDate: e.target.value })
            }
            className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-[#F9FAFB] text-[12px]"
          />
        </div>
      </section>

      <section className="mb-4 space-y-3">
        <p className="px-1 text-[11px] font-bold text-[#8B95A1]">
          2. 단계·상태 목록
        </p>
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
        <p className="px-1 text-[11px] leading-relaxed text-[#8B95A1]">
          메인에서는 업무 등록 → 단계 조합 → 요일 배정 순으로 진행해요.
        </p>
      </section>

      <Button
        type="button"
        disabled={busy || !meta.name.trim()}
        className="h-11 w-full rounded-xl font-bold"
        onClick={onSave}
      >
        설정 저장
      </Button>
    </div>
  );
}