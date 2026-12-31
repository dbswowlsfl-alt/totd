"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { ExamPrepAssignmentGrid } from "@/components/exam-prep-assignment-grid";
import { ExamPrepMiniCalendar } from "@/components/exam-prep-mini-calendar";
import { ExamTaskMasterList } from "@/components/exam-task-master-list";
import { Button } from "@/components/ui/button";
import type { ExamStageChipDto, ExamTaskTemplateDto } from "@/lib/client-api";
import { cn } from "@/lib/utils";

export type ConfigureSegment = "steps" | "schedule";

type Props = {
  phase: "tasks" | "configure";
  onPhase: (phase: "tasks" | "configure") => void;
  configureSegment: ConfigureSegment;
  onConfigureSegment: (s: ConfigureSegment) => void;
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
  onCopyStepsFrom: (targetId: string, sourceId: string) => void;
  scheduleOccurrence: string | null;
  templatesOnDay: (daysBefore: number) => ExamTaskTemplateDto[];
  onAssignDay: (daysBefore: number) => void;
  assignToast: string | null;
};

export function ExamSetupWizardV2(props: Props) {
  const {
    phase,
    onPhase,
    configureSegment,
    onConfigureSegment,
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
    onCopyStepsFrom,
    scheduleOccurrence,
    templatesOnDay,
    onAssignDay,
    assignToast,
  } = props;

  const [showStepChips, setShowStepChips] = useState(false);
  const [prepCalendarOpen, setPrepCalendarOpen] = useState(false);

  function selectTemplate(id: string | null) {
    onSelectTpl(id);
    if (
      configureSegment === "schedule" &&
      id &&
      scheduleOccurrence
    ) {
      setPrepCalendarOpen(true);
    }
  }

  function goScheduleSegment() {
    onConfigureSegment("schedule");
    if (selectedTplId && scheduleOccurrence) {
      setPrepCalendarOpen(true);
    }
  }

  useEffect(() => {
    if (phase === "configure" && !selectedTplId && templates[0]) {
      onSelectTpl(templates[0].id);
    }
  }, [phase, selectedTplId, templates, onSelectTpl]);

  function goConfigure() {
    onPhase("configure");
    if (!selectedTplId && templates[0]) onSelectTpl(templates[0].id);
  }

  return (
    <section className="mb-2 space-y-3 text-[14px]">
      <p className="px-0.5 text-[12px] font-bold text-[#8B95A1]">
        업무 · 단계 · 요일
      </p>
      <div className="flex gap-1 rounded-xl bg-[var(--totd-gray-100)] p-1">
        <button
          type="button"
          onClick={() => onPhase("tasks")}
          className={cn(
            "flex-1 rounded-lg py-2 text-[12px] font-bold",
            phase === "tasks"
              ? "bg-white text-[#191F28] shadow-sm"
              : "text-[#8B95A1]",
          )}
        >
          업무
        </button>
        <button
          type="button"
          disabled={templates.length === 0}
          onClick={goConfigure}
          className={cn(
            "flex-1 rounded-lg py-2 text-[12px] font-bold",
            phase === "configure"
              ? "bg-white text-[#191F28] shadow-sm"
              : "text-[#8B95A1]",
            templates.length === 0 && "opacity-40",
          )}
        >
          단계·요일
        </button>
      </div>

      {phase === "tasks" ? (
        <>
          <div className="rounded-2xl bg-white p-3 ring-1 ring-[var(--totd-border)]">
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
              className="w-full resize-none rounded-xl border-0 bg-[var(--totd-gray-50)] p-3 text-[14px] outline-none ring-1 ring-[var(--totd-border)]"
            />
            <ul className="mt-2 space-y-1.5">
              {templates.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center gap-2 rounded-xl bg-[var(--totd-gray-50)] px-3 py-2"
                >
                  <span className="line-clamp-2 flex-1 text-[14px] font-semibold">
                    {t.title}
                  </span>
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
            className="h-11 w-full rounded-xl text-[14px] font-bold"
            onClick={goConfigure}
          >
            다음: 단계·요일
            <ChevronRight className="ml-1 size-4" />
          </Button>
        </>
      ) : (
        <>
          <ExamTaskMasterList
            templates={templates}
            selectedId={selectedTplId}
            onSelect={(id) => selectTemplate(id)}
            onCopyStepsFrom={onCopyStepsFrom}
          />

          <div className="sticky top-0 z-[1] rounded-2xl bg-white/95 py-2 ring-1 ring-[var(--totd-border)] backdrop-blur-sm">
            <p className="mb-2 px-3 text-[12px] font-bold text-[#8B95A1]">
              {selectedTpl ? (
                <>
                  편집 중 ·{" "}
                  <span className="text-[#191F28]">{selectedTpl.title}</span>
                </>
              ) : (
                "업무를 선택해 주세요"
              )}
            </p>
            <div className="mx-3 flex gap-1 rounded-lg bg-[var(--totd-gray-100)] p-0.5">
              {(["steps", "schedule"] as const).map((seg) => (
                <button
                  key={seg}
                  type="button"
                  onClick={() =>
                    seg === "schedule" ? goScheduleSegment() : onConfigureSegment(seg)
                  }
                  className={cn(
                    "flex-1 rounded-md py-1.5 text-[12px] font-bold",
                    configureSegment === seg
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#8B95A1]",
                  )}
                >
                  {seg === "steps" ? "단계" : "요일"}
                </button>
              ))}
            </div>
          </div>

          {assignToast ? (
            <p className="rounded-xl bg-[var(--totd-soft)] px-3 py-2 text-center text-[13px] font-semibold text-[var(--totd-accent)]">
              {assignToast}
            </p>
          ) : null}

          <div className="rounded-2xl bg-white p-3 ring-1 ring-[var(--totd-border)]">
            {!selectedTpl ? (
              <p className="py-6 text-center text-[14px] text-[#B0B8C1]">
                위 목록에서 업무를 선택해 주세요.
              </p>
            ) : configureSegment === "steps" ? (
              chipsA.length === 0 ? (
                <p className="py-4 text-center text-[14px] text-[#F04452]">
                  「단계·상태 목록」에서 업무 단계를 먼저 채워 주세요.
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setShowStepChips((v) => !v)}
                    className="mb-2 flex w-full items-center justify-between text-[13px] font-bold text-[var(--totd-accent)]"
                  >
                    단계 추가
                    <ChevronDown
                      className={cn(
                        "size-4 transition-transform",
                        showStepChips && "rotate-180",
                      )}
                    />
                  </button>
                  {showStepChips ? (
                    <div className="mb-3 grid grid-cols-2 gap-1.5">
                      {chipsA.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onAppendStep(selectedTpl.id, c.id)}
                          className="min-h-[36px] rounded-xl bg-[var(--totd-soft)] px-2 py-1.5 text-[12px] font-bold text-[var(--totd-accent)]"
                        >
                          + {c.name}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <ul className="space-y-1">
                    {selectedTpl.stepChipIds.map((cid, i) => (
                      <li
                        key={`${cid}-${i}`}
                        className="flex items-center gap-2 rounded-lg bg-[var(--totd-gray-50)] px-2 py-2"
                      >
                        <span className="w-5 text-[12px] font-bold text-[#8B95A1]">
                          {i + 1}
                        </span>
                        <span className="flex-1 text-[14px] font-semibold">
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
              )
            ) : scheduleOccurrence ? (
              <ExamPrepAssignmentGrid
                occurrenceDate={scheduleOccurrence}
                selectedTpl={selectedTpl}
                templatesOnDay={templatesOnDay}
                onAssignDay={onAssignDay}
              />
            ) : (
              <p className="py-6 text-center text-[13px] text-[#F04452]">
                시험 회차(시험일)를 먼저 정해 주세요.
              </p>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-xl text-[14px] font-bold"
            onClick={() => onPhase("tasks")}
          >
            <ChevronLeft className="mr-1 size-4" />
            업무 목록으로
          </Button>
        </>
      )}

      {prepCalendarOpen && selectedTpl && scheduleOccurrence ? (
        <ExamPrepMiniCalendar
          occurrenceDate={scheduleOccurrence}
          taskTitle={selectedTpl.title}
          selectedDaysBefore={selectedTpl.daysBeforeExam}
          templatesOnDay={templatesOnDay}
          onPickDay={onAssignDay}
          onClose={() => setPrepCalendarOpen(false)}
        />
      ) : null}
    </section>
  );
}