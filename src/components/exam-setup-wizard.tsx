"use client";

import type { KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExamStageChipDto, ExamTaskTemplateDto } from "@/lib/client-api";
import {
  formatExamPrepWindowSlashed,
  type ExamPrepDay,
} from "@/lib/exam-prep-dates";
import { formatKoreanDateShort } from "@/lib/time";
import { cn } from "@/lib/utils";

const DOW = ["월", "화", "수", "목", "금", "토", "일"] as const;

export type SetupWizardStep = "tasks" | "steps" | "schedule" | "configure";

const STEPS: { id: SetupWizardStep; label: string }[] = [
  { id: "tasks", label: "3. 업무" },
  { id: "steps", label: "4. 단계" },
  { id: "schedule", label: "5. 요일" },
];

type Props = {
  wizardStep: SetupWizardStep;
  onWizardStep: (step: SetupWizardStep) => void;
  templates: ExamTaskTemplateDto[];
  selectedTplId: string | null;
  onSelectTpl: (id: string | null) => void;
  selectedTpl: ExamTaskTemplateDto | null;
  pasteLine: string;
  onPasteLineChange: (v: string) => void;
  onPasteKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onPasteBulk: (text: string) => void;
  onRemoveTemplate: (id: string) => void;
  chipsA: ExamStageChipDto[];
  chipsById: Map<string, string>;
  onAppendStep: (tplId: string, chipId: string) => void;
  onRemoveStepAt: (tplId: string, index: number) => void;
  weekTab: 1 | 2 | 3;
  onWeekTab: (w: 1 | 2 | 3) => void;
  weekGrid: (ExamPrepDay | null)[];
  scheduleOccurrence: string | null;
  templatesOnDay: (daysBefore: number) => ExamTaskTemplateDto[];
  onAssignDay: (daysBefore: number) => void;
};

/** 가로 칩 업무 선택 (FEATURE_EXAM_SETUP_MASTER_DETAIL=false 일 때) */
export function ExamSetupWizardLegacy(props: Props) {
  const {
    wizardStep,
    onWizardStep,
    templates,
    selectedTplId,
    onSelectTpl,
    selectedTpl,
    pasteLine,
    onPasteLineChange,
    onPasteKeyDown,
    onPasteBulk,
    onRemoveTemplate,
    chipsA,
    chipsById,
    onAppendStep,
    onRemoveStepAt,
    weekTab,
    onWeekTab,
    weekGrid,
    scheduleOccurrence,
    templatesOnDay,
    onAssignDay,
  } = props;

  function goSteps() {
    onWizardStep("steps");
    if (!selectedTplId && templates[0]) onSelectTpl(templates[0].id);
  }

  function goSchedule() {
    onWizardStep("schedule");
    if (!selectedTplId && templates[0]) onSelectTpl(templates[0].id);
  }

  return (
    <section className="mb-4 space-y-3">
      <p className="px-1 text-[12px] font-bold text-[#8B95A1]">
        업무 · 단계 · 요일 (이 회차 기준)
      </p>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-[#F2F4F6] p-1">
        {STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onWizardStep(s.id)}
            className={cn(
              "shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold",
              wizardStep === s.id
                ? "bg-white text-[#191F28] shadow-sm"
                : "text-[#8B95A1]",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {wizardStep === "tasks" ? (
        <>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
            <textarea
              value={pasteLine}
              onChange={(e) => onPasteLineChange(e.target.value)}
              onKeyDown={onPasteKeyDown}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                if (text.includes("\n")) {
                  e.preventDefault();
                  onPasteBulk(text);
                }
              }}
              rows={3}
              placeholder="업무명 입력 후 Enter · 여러 줄 붙여넣기"
              className="w-full resize-none rounded-xl border-0 bg-[#F9FAFB] p-3 text-[13px] outline-none ring-1 ring-[#F2F4F6]"
            />
            <ul className="mt-2 space-y-1.5">
              {templates.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center gap-2 rounded-xl bg-[#F9FAFB] px-3 py-2"
                >
                  <span className="flex-1 text-[13px] font-semibold">{t.title}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveTemplate(t.id)}
                    className="text-[#B0B8C1]"
                    aria-label="삭제"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <Button
            type="button"
            disabled={templates.length === 0}
            className="h-11 w-full rounded-xl font-bold"
            onClick={goSteps}
          >
            다음: 단계
            <ChevronRight className="ml-1 size-4" />
          </Button>
        </>
      ) : null}

      {wizardStep === "steps" ? (
        <>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
            <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTpl(t.id)}
                  className={cn(
                    "shrink-0 rounded-xl px-3 py-1.5 text-[12px] font-bold",
                    selectedTplId === t.id
                      ? "bg-[#3182F6] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
                  )}
                >
                  {t.title}
                  {t.stepChipIds.length > 0 ? ` · ${t.stepChipIds.length}` : ""}
                </button>
              ))}
            </div>
            {!selectedTpl ? (
              <p className="text-center text-[13px] text-[#B0B8C1]">
                업무를 선택해 주세요.
              </p>
            ) : chipsA.length === 0 ? (
              <p className="text-center text-[13px] text-[#F04452]">
                위「업무 단계」목록을 먼저 채워 주세요.
              </p>
            ) : (
              <>
                <p className="mb-2 text-[13px] font-bold">{selectedTpl.title}</p>
                <div className="mb-3 flex flex-wrap gap-1">
                  {chipsA.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onAppendStep(selectedTpl.id, c.id)}
                      className="rounded-full bg-[#EDF5FF] px-2.5 py-1 text-[11px] font-bold text-[#3182F6]"
                    >
                      + {c.name}
                    </button>
                  ))}
                </div>
                <ul className="space-y-1">
                  {selectedTpl.stepChipIds.map((cid, i) => (
                    <li
                      key={`${cid}-${i}`}
                      className="flex items-center gap-2 rounded-lg bg-[#F9FAFB] px-2 py-1.5"
                    >
                      <span className="w-5 text-[11px] font-bold text-[#8B95A1]">
                        {i + 1}
                      </span>
                      <span className="flex-1 text-[13px] font-semibold">
                        {chipsById.get(cid) ?? "?"}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveStepAt(selectedTpl.id, i)}
                        aria-label="제거"
                      >
                        <X className="size-3.5 text-[#B0B8C1]" />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1 rounded-xl font-bold"
              onClick={() => onWizardStep("tasks")}
            >
              <ChevronLeft className="mr-1 size-4" />
              이전
            </Button>
            <Button
              type="button"
              className="h-11 flex-1 rounded-xl font-bold"
              onClick={goSchedule}
            >
              다음: 요일
              <ChevronRight className="ml-1 size-4" />
            </Button>
          </div>
        </>
      ) : null}

      {wizardStep === "schedule" ? (
        <>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
            <div className="mb-3 flex gap-1.5 overflow-x-auto">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTpl(t.id)}
                  className={cn(
                    "shrink-0 rounded-xl px-3 py-1.5 text-[12px] font-bold",
                    selectedTplId === t.id
                      ? "bg-[#3182F6] text-white"
                      : t.daysBeforeExam != null
                        ? "bg-[#E8F3FF] text-[#3182F6]"
                        : "bg-[#F2F4F6]",
                  )}
                >
                  {t.title}
                </button>
              ))}
            </div>
            <div className="mb-2 flex gap-2">
              {([1, 2, 3] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onWeekTab(w)}
                  className={cn(
                    "h-8 flex-1 rounded-lg text-[11px] font-bold",
                    weekTab === w
                      ? "bg-[#191F28] text-white"
                      : "bg-[#F2F4F6] text-[#6B7684]",
                  )}
                >
                  {w}주차
                </button>
              ))}
            </div>
            <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#8B95A1]">
              {DOW.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {weekGrid.map((d, col) => {
                if (!d) {
                  return (
                    <div
                      key={`e-${col}`}
                      className="min-h-[52px] rounded-lg bg-[#FAFAFA]"
                    />
                  );
                }
                const onDay = templatesOnDay(d.daysBefore);
                return (
                  <button
                    key={d.dateKey}
                    type="button"
                    onClick={() => onAssignDay(d.daysBefore)}
                    className={cn(
                      "flex min-h-[52px] flex-col items-center rounded-lg p-1 text-[11px]",
                      d.daysBefore === 0
                        ? "bg-[#FFF4E5] ring-1 ring-[#F59E0B]/50"
                        : "bg-[#F9FAFB] ring-1 ring-[#F2F4F6] hover:bg-[#EDF5FF]",
                    )}
                  >
                    <span className="font-bold">{d.dateKey.slice(8, 10)}</span>
                    {onDay.length > 0 ? (
                      <span className="text-[9px] font-semibold text-[#3182F6]">
                        {onDay.length}건
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {scheduleOccurrence ? (
              <p className="mt-2 text-center text-[11px] font-semibold text-[#6B7684]">
                배정 {formatExamPrepWindowSlashed(scheduleOccurrence)} · 시험일{" "}
                {formatKoreanDateShort(scheduleOccurrence)}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-xl font-bold"
            onClick={() => onWizardStep("steps")}
          >
            <ChevronLeft className="mr-1 size-4" />
            단계로
          </Button>
        </>
      ) : null}
    </section>
  );
}