"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, MoreHorizontal } from "lucide-react";
import type { ExamTaskTemplateDto } from "@/lib/client-api";
import {
  countNeedsSetup,
  countWithoutDayAssignment,
  formatDaysBeforeLabel,
  needsDayAssignment,
  sortTemplatesForSetup,
  templateSetupStatus,
} from "@/lib/exam-setup-template-utils";
import { cn } from "@/lib/utils";

type Props = {
  templates: ExamTaskTemplateDto[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCopyStepsFrom?: (targetId: string, sourceId: string) => void;
  className?: string;
};

export function ExamTaskMasterList({
  templates,
  selectedId,
  onSelect,
  onCopyStepsFrom,
  className,
}: Props) {
  const [dayUnsetOnly, setDayUnsetOnly] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const sorted = useMemo(() => sortTemplatesForSetup(templates), [templates]);
  const visible = useMemo(() => {
    if (!dayUnsetOnly) return sorted;
    return sorted.filter((t) => needsDayAssignment(t));
  }, [sorted, dayUnsetOnly]);

  const needsCount = countNeedsSetup(templates);
  const withoutDayCount = countWithoutDayAssignment(templates);
  const withDayCount = templates.length - withoutDayCount;
  /** 요일 미정·배정 완료가 섞여 있을 때만 */
  const showDayFilter =
    templates.length >= 2 && withoutDayCount > 0 && withDayCount > 0;

  useEffect(() => {
    if (!showDayFilter) setDayUnsetOnly(false);
  }, [showDayFilter]);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <p className="text-[12px] font-semibold text-[#8B95A1]">
          전체 {templates.length}
          {withoutDayCount > 0 ? (
            <>
              {" "}
              · <span className="text-[var(--totd-accent)]">요일 미정 {withoutDayCount}</span>
            </>
          ) : (
            " · 요일 배정 완료"
          )}
          {needsCount > withoutDayCount ? (
            <span className="text-[#B0B8C1]"> · 단계 등 {needsCount}건 미완</span>
          ) : null}
        </p>
        {showDayFilter ? (
          <button
            type="button"
            aria-pressed={dayUnsetOnly}
            onClick={(e) => {
              e.preventDefault();
              setDayUnsetOnly((v) => !v);
            }}
            className={cn(
              "shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold",
              dayUnsetOnly
                ? "bg-[var(--totd-soft)] text-[var(--totd-accent)] ring-1 ring-[var(--totd-accent-border-strong)]"
                : "bg-[var(--totd-gray-100)] text-[#6B7684]",
            )}
          >
            {dayUnsetOnly ? "전체 보기" : "요일 미정만"}
          </button>
        ) : null}
      </div>

      {dayUnsetOnly && showDayFilter ? (
        <p className="px-0.5 text-[11px] font-semibold text-[var(--totd-accent)]">
          요일 미정 {visible.length}개만 표시 중
        </p>
      ) : null}

      <ul className="max-h-[min(220px,40vh)] space-y-1.5 overflow-y-auto pr-0.5">
        {visible.length === 0 ? (
          <li className="rounded-xl bg-[var(--totd-gray-50)] py-6 text-center text-[13px] text-[#B0B8C1]">
            {dayUnsetOnly
              ? "요일이 정해지지 않은 업무가 없어요."
              : "업무가 없어요."}
          </li>
        ) : (
          visible.map((t) => {
            const st = templateSetupStatus(t);
            const active = selectedId === t.id;
            return (
              <li key={t.id} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    onSelect(t.id);
                    setMenuOpenId(null);
                  }}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors",
                    active
                      ? "border-[var(--totd-accent-border-strong)] bg-[var(--totd-accent-wash)]"
                      : "border-transparent bg-[var(--totd-gray-50)] hover:bg-[var(--totd-gray-100)]",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full",
                      st.complete
                        ? "bg-[#E8F6F0] text-[#1D8560]"
                        : st.needsSetup
                          ? "bg-[var(--totd-gray-100)] text-[#B0B8C1]"
                          : "bg-[var(--totd-soft)] text-[var(--totd-accent)]",
                    )}
                    aria-hidden
                  >
                    {st.complete ? (
                      <Check className="size-3" />
                    ) : (
                      <span className="text-[10px] font-bold">○</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[14px] leading-snug font-semibold text-[#191F28]">
                      {t.title}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      <Badge
                        ok={st.hasSteps}
                        label={
                          st.hasSteps
                            ? `단계 ${t.stepChipIds.length}`
                            : "단계 없음"
                        }
                      />
                      <Badge
                        ok={st.hasDay}
                        label={
                          st.hasDay
                            ? formatDaysBeforeLabel(t.daysBeforeExam!)
                            : "요일 미정"
                        }
                      />
                    </span>
                  </span>
                </button>
                {onCopyStepsFrom && templates.length > 1 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpenId((id) => (id === t.id ? null : t.id));
                    }}
                    className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg text-[#B0B8C1] hover:bg-white hover:text-[#4E5968]"
                    aria-label="업무 메뉴"
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                ) : null}
                {menuOpenId === t.id && onCopyStepsFrom ? (
                  <div className="absolute top-10 right-2 z-10 min-w-[140px] rounded-xl bg-white py-1 shadow-lg ring-1 ring-black/[0.06]">
                    <p className="px-3 py-1 text-[10px] font-bold text-[#8B95A1]">
                      단계 복사
                    </p>
                    {templates
                      .filter((o) => o.id !== t.id && o.stepChipIds.length > 0)
                      .slice(0, 8)
                      .map((source) => (
                        <button
                          key={source.id}
                          type="button"
                          onClick={() => {
                            onCopyStepsFrom(t.id, source.id);
                            setMenuOpenId(null);
                          }}
                          className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[12px] font-medium text-[#333D4B] hover:bg-[var(--totd-gray-50)]"
                        >
                          <Copy className="size-3 shrink-0 text-[#8B95A1]" />
                          <span className="truncate">{source.title}</span>
                        </button>
                      ))}
                    {templates.filter(
                      (o) => o.id !== t.id && o.stepChipIds.length > 0,
                    ).length === 0 ? (
                      <p className="px-3 py-2 text-[11px] text-[#B0B8C1]">
                        복사할 단계가 있는 업무가 없어요.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

function Badge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={cn(
        "rounded-md px-1.5 py-0.5 text-[10px] font-bold",
        ok ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]" : "bg-[var(--totd-gray-100)] text-[#8B95A1]",
      )}
    >
      {label}
    </span>
  );
}