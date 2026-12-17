"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import {
  ExamSettingsView,
  type ExamMetaDraft,
} from "@/components/exam-settings-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deleteExamProgramApi,
  fetchExamOccurrenceTasks,
  fetchExamOverview,
  patchExamTaskAdvanceStep,
  patchExamTaskLogStatus,
  patchExamTaskStatusApi,
  saveExamProgramApi,
  syncExamOccurrenceApi,
  type ExamBundleDto,
  type ExamTaskTemplateDto,
} from "@/lib/client-api";
import { prepWeekGrid } from "@/lib/exam-prep-dates";
import { formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  setError: (message: string | null) => void;
  onTasksChanged?: () => void;
};

const DOW = ["월", "화", "수", "목", "금", "토", "일"] as const;

const DEFAULT_POOL_A = [
  "기획안",
  "디자인",
  "배너",
  "보고서",
  "영상",
];
const DEFAULT_POOL_B = [
  "수정요청",
  "수정완료",
  "컨펌요청",
  "컨펌완료",
  "보고완료",
  "진행",
  "완료",
];

type WizardStep = "tasks" | "steps" | "schedule" | "progress";

const WIZARD_STEPS: { id: WizardStep; label: string }[] = [
  { id: "tasks", label: "1. 업무" },
  { id: "steps", label: "2. 단계" },
  { id: "schedule", label: "3. 요일" },
  { id: "progress", label: "4. 진행" },
];

function poolNames(
  bundle: ExamBundleDto,
  programId: string,
  code: "A" | "B",
): string[] {
  return bundle.chips
    .filter((c) => c.programId === programId && c.poolCode === code)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((c) => c.name);
}

function templatesFor(
  bundle: ExamBundleDto,
  programId: string,
): ExamTaskTemplateDto[] {
  return bundle.templates.filter((t) => t.programId === programId);
}

function newTemplate(programId: string, title: string): ExamTaskTemplateDto {
  return {
    id: crypto.randomUUID(),
    programId,
    title,
    daysBeforeExam: null,
    stepChipIds: [],
    labelId: null,
  };
}

export function ExamPanel({ setError, onTasksChanged }: Props) {
  const [screen, setScreen] = useState<"main" | "settings">("main");
  const [bundle, setBundle] = useState<ExamBundleDto | null>(null);
  const [occurrenceMap, setOccurrenceMap] = useState<
    Record<string, string[]>
  >({});
  const [programId, setProgramId] = useState<string | null>(null);
  const [occurrence, setOccurrence] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [busy, setBusy] = useState(false);

  const [templates, setTemplates] = useState<ExamTaskTemplateDto[]>([]);
  const [meta, setMeta] = useState<ExamMetaDraft>({
    name: "어학 시험",
    intervalWeeks: 2,
    anchorDate: todayKeyKst(),
  });
  const [poolA, setPoolA] = useState<string[]>(DEFAULT_POOL_A);
  const [poolB, setPoolB] = useState<string[]>(DEFAULT_POOL_B);

  const [pasteLine, setPasteLine] = useState("");
  const [selectedTplId, setSelectedTplId] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState<WizardStep>("tasks");
  const [weekTab, setWeekTab] = useState<1 | 2>(2);

  const program = useMemo(
    () => bundle?.programs.find((p) => p.id === programId) ?? null,
    [bundle, programId],
  );

  const chipsById = useMemo(() => {
    const m = new Map<string, { name: string; pool: "A" | "B" }>();
    if (!bundle || !programId) return m;
    for (const c of bundle.chips) {
      if (c.programId === programId) {
        m.set(c.id, { name: c.name, pool: c.poolCode });
      }
    }
    return m;
  }, [bundle, programId]);

  const weekGrid = useMemo(() => {
    if (!occurrence) return Array.from({ length: 7 }, () => null);
    return prepWeekGrid(occurrence, weekTab);
  }, [occurrence, weekTab]);

  const syncFromBundle = useCallback(
    (b: ExamBundleDto, pid: string | null) => {
      if (!pid) return;
      const p = b.programs.find((x) => x.id === pid);
      if (p) {
        setMeta({
          name: p.name,
          intervalWeeks: p.intervalWeeks,
          anchorDate: p.anchorDate,
        });
      }
      const a = poolNames(b, pid, "A");
      const poolBNames = poolNames(b, pid, "B");
      setPoolA(a.length > 0 ? a : DEFAULT_POOL_A);
      setPoolB(poolBNames.length > 0 ? poolBNames : DEFAULT_POOL_B);
      setTemplates(templatesFor(b, pid));
    },
    [],
  );

  const reloadOverview = useCallback(async () => {
    const data = await fetchExamOverview();
    setBundle(data.bundle);
    const map: Record<string, string[]> = {};
    for (const row of data.occurrences) map[row.programId] = row.dates;
    setOccurrenceMap(map);
    return data;
  }, []);

  useEffect(() => {
    void reloadOverview()
      .then((data) => {
        const first = data.bundle.programs[0];
        if (first) {
          setProgramId(first.id);
          syncFromBundle(data.bundle, first.id);
          const dates = data.occurrences.find((o) => o.programId === first.id)
            ?.dates;
          if (dates?.[0]) setOccurrence(dates[0]);
        }
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "시험 정보를 불러오지 못했어요.");
      });
  }, [reloadOverview, setError, syncFromBundle]);

  useEffect(() => {
    if (!programId || !occurrence) return;
    void fetchExamOccurrenceTasks(programId, occurrence)
      .then((data) => {
        setBundle(data.bundle);
        setTasks(data.tasks);
      })
      .catch(() => setTasks([]));
  }, [programId, occurrence]);

  async function persist(
    nextTemplates: ExamTaskTemplateDto[],
    opts?: { pools?: { A: string[]; B: string[] }; meta?: ExamMetaDraft },
  ): Promise<ExamBundleDto | null> {
    if (!programId) return null;
    const m = opts?.meta ?? meta;
    const pools = opts?.pools ?? { A: poolA, B: poolB };
    setBusy(true);
    setError(null);
    try {
      const nextBundle = await saveExamProgramApi({
        programId,
        name: m.name,
        intervalWeeks: m.intervalWeeks,
        anchorDate: m.anchorDate,
        poolChips: {
          A: pools.A.map((s) => s.trim()).filter(Boolean),
          B: pools.B.map((s) => s.trim()).filter(Boolean),
        },
        templates: nextTemplates.map((t) => ({
          id: t.id,
          title: t.title,
          daysBeforeExam: t.daysBeforeExam,
          stepChipIds: t.stepChipIds,
          labelId: t.labelId,
        })),
      });
      setBundle(nextBundle);
      syncFromBundle(nextBundle, programId);
      const overview = await reloadOverview();
      if (programId) {
        const dates = overview.occurrences.find((o) => o.programId === programId)
          ?.dates;
        if (dates && occurrence && !dates.includes(occurrence) && dates[0]) {
          setOccurrence(dates[0]);
        }
      }
      return nextBundle;
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장 실패");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function addTitlesFromText(raw: string) {
    if (!programId) return;
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s\-•*\d.)、]+/, "").trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const added = lines.map((title) => newTemplate(programId, title));
    setTemplates((prev) => [...prev, ...added]);
    void persist([...templates, ...added]);
    setPasteLine("");
  }

  function onPasteKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const line = pasteLine.trim();
      if (!line) return;
      addTitlesFromText(line);
    }
  }

  function assignDay(daysBefore: number) {
    if (!selectedTplId) {
      setError("먼저 아래 업무를 선택해 주세요.");
      return;
    }
    setError(null);
    const next = templates.map((t) =>
      t.id === selectedTplId ? { ...t, daysBeforeExam: daysBefore } : t,
    );
    setTemplates(next);
    void persist(next);
  }

  function templatesOnDay(daysBefore: number) {
    return templates.filter((t) => t.daysBeforeExam === daysBefore);
  }

  function appendStepChip(tplId: string, chipId: string) {
    const chip = chipsById.get(chipId);
    if (chip?.pool !== "A") return;
    const next = templates.map((t) =>
      t.id === tplId
        ? { ...t, stepChipIds: [...t.stepChipIds, chipId] }
        : t,
    );
    setTemplates(next);
    void persist(next);
  }

  function removeStepAt(tplId: string, index: number) {
    const next = templates.map((t) =>
      t.id === tplId
        ? {
            ...t,
            stepChipIds: t.stepChipIds.filter((_, i) => i !== index),
          }
        : t,
    );
    setTemplates(next);
    void persist(next);
  }

  function goWizard(step: WizardStep) {
    setWizardStep(step);
    if (
      (step === "steps" || step === "schedule") &&
      !selectedTplId &&
      templates[0]
    ) {
      setSelectedTplId(templates[0].id);
    }
  }

  function removeTemplate(id: string) {
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    if (selectedTplId === id) setSelectedTplId(null);
    void persist(next);
  }

  async function handleSync() {
    if (!programId || !occurrence) return;
    setBusy(true);
    try {
      const nextTasks = await syncExamOccurrenceApi(programId, occurrence);
      setTasks(nextTasks);
      onTasksChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "생성 실패");
    } finally {
      setBusy(false);
    }
  }

  async function reloadOccurrenceTasks() {
    if (!programId || !occurrence) return;
    const data = await fetchExamOccurrenceTasks(programId, occurrence);
    setTasks(data.tasks);
  }

  async function handleAdvance(task: Task) {
    if (task.status === "done") return;
    await patchExamTaskAdvanceStep(task.id);
    await reloadOccurrenceTasks();
    onTasksChanged?.();
  }

  async function handleLogStatus(task: Task, chipId: string) {
    await patchExamTaskLogStatus(task.id, chipId);
    await reloadOccurrenceTasks();
    onTasksChanged?.();
  }

  function timelineNames(task: Task): string[] {
    if (task.examStatusLog?.length) {
      return task.examStatusLog.map(
        (e) => chipsById.get(e.chipId)?.name ?? "?",
      );
    }
    const tpl = templates.find((t) => t.id === task.examTemplateId);
    if (!tpl) return [];
    const idx = task.examStepIndex ?? 0;
    return tpl.stepChipIds.slice(0, idx + 1).map(
      (id) => chipsById.get(id)?.name ?? "?",
    );
  }

  function canAdvancePipeline(task: Task): boolean {
    if (task.status === "done") return false;
    const tpl = templates.find((t) => t.id === task.examTemplateId);
    if (!tpl || tpl.stepChipIds.length === 0) return false;
    const idx = task.examStepIndex ?? 0;
    return idx < tpl.stepChipIds.length;
  }

  const selectedTpl = templates.find((t) => t.id === selectedTplId) ?? null;

  const datesForProgram = programId ? (occurrenceMap[programId] ?? []) : [];

  if (!bundle) {
    return (
      <div className="flex flex-1 items-center justify-center text-[13px] text-[#8B95A1]">
        불러오는 중…
      </div>
    );
  }

  if (screen === "settings") {
    return (
      <ExamSettingsView
        meta={meta}
        poolA={poolA}
        poolB={poolB}
        busy={busy}
        onMetaChange={setMeta}
        onPoolAChange={setPoolA}
        onPoolBChange={setPoolB}
        onSave={() =>
          void persist(templates, {
            meta,
            pools: { A: poolA, B: poolB },
          }).then((nextBundle) => {
            if (!nextBundle) return;
            setScreen("main");
            const savedId =
              programId &&
              nextBundle.programs.some((p) => p.id === programId)
                ? programId
                : nextBundle.programs[nextBundle.programs.length - 1]?.id;
            if (savedId) {
              setProgramId(savedId);
              syncFromBundle(nextBundle, savedId);
            }
            setWizardStep("tasks");
          })
        }
        onBack={() => {
          setScreen("main");
          if (bundle.programs.length === 0) {
            setProgramId(null);
          }
        }}
      />
    );
  }

  if (bundle.programs.length === 0) {
    return (
      <MotionRoot className="flex flex-1 flex-col items-center gap-4 px-6 py-12 text-center">
        <p className="text-[15px] font-bold text-[#191F28]">시험 프로그램이 없어요</p>
        <p className="text-[13px] leading-relaxed text-[#8B95A1]">
          첫 시험 종류와 단계·상태 목록을 설정해 주세요.
        </p>
        <Button
          type="button"
          onClick={() => {
            const id = crypto.randomUUID();
            setProgramId(id);
            setMeta({
              name: "어학 시험",
              intervalWeeks: 2,
              anchorDate: todayKeyKst(),
            });
            setPoolA(DEFAULT_POOL_A);
            setPoolB(DEFAULT_POOL_B);
            setTemplates([]);
            setWizardStep("tasks");
            setScreen("settings");
          }}
        >
          <Plus className="mr-1 size-4" />
          시험 프로그램 만들기
        </Button>
      </MotionRoot>
    );
  }

  const chipsA = bundle.chips.filter(
    (c) => c.programId === programId && c.poolCode === "A",
  );
  const chipsB = bundle.chips.filter(
    (c) => c.programId === programId && c.poolCode === "B",
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <MotionRoot className="space-y-3 px-4 pt-2 pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <select
              value={programId ?? ""}
              onChange={(e) => {
                const pid = e.target.value;
                setProgramId(pid);
                if (bundle) syncFromBundle(bundle, pid);
                setOccurrence(occurrenceMap[pid]?.[0] ?? null);
                setWizardStep("tasks");
                setSelectedTplId(null);
              }}
              className="h-9 w-full min-w-0 appearance-none rounded-xl border-0 bg-[#F2F4F6] py-0 pl-3 pr-9 text-[13px] font-semibold"
            >
              {bundle.programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-[#8B95A1]"
              aria-hidden
            />
          </div>
          <button
            type="button"
            onClick={() => setScreen("settings")}
            className="grid size-9 place-items-center rounded-xl bg-[#F2F4F6] text-[#4E5968]"
            aria-label="시험 설정"
          >
            <Settings2 className="size-4" />
          </button>
          {programId ? (
            <button
              type="button"
              onClick={() =>
                void deleteExamProgramApi(programId).then((b) => {
                  setBundle(b);
                  const first = b.programs[0];
                  setProgramId(first?.id ?? null);
                  if (first) syncFromBundle(b, first.id);
                })
              }
              className="grid size-9 place-items-center rounded-xl text-[#B0B8C1] hover:bg-[#FEF2F2] hover:text-[#F04452]"
              aria-label="삭제"
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>

        <MotionRow className="flex gap-1 overflow-x-auto rounded-xl bg-[#F2F4F6] p-1">
          {WIZARD_STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => goWizard(s.id)}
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
        </MotionRow>

        {wizardStep === "tasks" ? (
          <>
            <section className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
              <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">
                업무 붙여넣기
              </p>
              <textarea
                value={pasteLine}
                onChange={(e) => setPasteLine(e.target.value)}
                onKeyDown={onPasteKeyDown}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text");
                  if (text.includes("\n")) {
                    e.preventDefault();
                    addTitlesFromText(text);
                  }
                }}
                rows={3}
                placeholder="업무명 입력 후 Enter · 여러 줄 붙여넣기 가능"
                className="w-full resize-none rounded-xl border-0 bg-[#F9FAFB] p-3 text-[13px] outline-none ring-1 ring-[#F2F4F6] focus:ring-[#3182F6]/30"
              />
            </section>
            <section className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
              <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">
                업무 목록 ({templates.length})
              </p>
              <ul className="space-y-1.5">
                {templates.length === 0 ? (
                  <li className="text-center text-[13px] text-[#B0B8C1] py-4">
                    업무를 모두 추가한 뒤 다음 단계로 넘어가 주세요.
                  </li>
                ) : (
                  templates.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center gap-2 rounded-xl bg-[#F9FAFB] px-3 py-2 ring-1 ring-[#F2F4F6]"
                    >
                      <p className="min-w-0 flex-1 text-[13px] font-semibold text-[#191F28]">
                        {t.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeTemplate(t.id)}
                        className="text-[#B0B8C1] hover:text-[#F04452]"
                        aria-label="삭제"
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </section>
            <Button
              type="button"
              disabled={templates.length === 0}
              className="h-11 w-full rounded-xl font-bold"
              onClick={() => goWizard("steps")}
            >
              다음: 단계 등록
              <ChevronRight className="ml-1 size-4" />
            </Button>
          </>
        ) : null}

        {wizardStep === "steps" ? (
          <>
            <section className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
              <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">
                업무별 단계 (설정의「업무 단계」칩)
              </p>
              <MotionRow className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTplId(t.id)}
                    className={cn(
                      "shrink-0 rounded-xl px-3 py-1.5 text-[12px] font-bold",
                      selectedTplId === t.id
                        ? "bg-[#3182F6] text-white"
                        : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    {t.title}
                    {t.stepChipIds.length > 0
                      ? ` · ${t.stepChipIds.length}`
                      : ""}
                  </button>
                ))}
              </MotionRow>
              {!selectedTpl ? (
                <p className="text-center text-[13px] text-[#B0B8C1]">
                  위에서 업무를 선택해 주세요.
                </p>
              ) : chipsA.length === 0 ? (
                <p className="text-center text-[13px] text-[#F04452]">
                  ⚙️ 설정에서「업무 단계」를 먼저 저장해 주세요.
                </p>
              ) : (
                <>
                  <p className="mb-2 text-[13px] font-bold text-[#191F28]">
                    {selectedTpl.title}
                  </p>
                  <p className="mb-2 text-[11px] text-[#8B95A1]">
                    칩을 누를 때마다 순서대로 추가돼요 (중복 가능)
                  </p>
                  <MotionRow className="mb-3 flex flex-wrap gap-1">
                    {chipsA.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => appendStepChip(selectedTpl.id, c.id)}
                        className="rounded-full bg-[#EDF5FF] px-2.5 py-1 text-[11px] font-bold text-[#3182F6] ring-1 ring-[#3182F6]/20"
                      >
                        + {c.name}
                      </button>
                    ))}
                  </MotionRow>
                  {selectedTpl.stepChipIds.length > 0 ? (
                    <ul className="space-y-1">
                      {selectedTpl.stepChipIds.map((cid, i) => (
                        <li
                          key={`${cid}-${i}`}
                          className="flex items-center gap-2 rounded-lg bg-[#F9FAFB] px-2 py-1.5"
                        >
                          <span className="w-5 text-[11px] font-bold text-[#8B95A1]">
                            {i + 1}
                          </span>
                          <span className="flex-1 text-[13px] font-semibold text-[#191F28]">
                            {chipsById.get(cid)?.name ?? "?"}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeStepAt(selectedTpl.id, i)}
                            className="text-[#B0B8C1]"
                            aria-label="이 단계 제거"
                          >
                            <X className="size-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[12px] text-[#B0B8C1]">
                      아직 등록된 단계가 없어요.
                    </p>
                  )}
                </>
              )}
            </section>
            <MotionRow className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 rounded-xl font-bold"
                onClick={() => goWizard("tasks")}
              >
                <ChevronLeft className="mr-1 size-4" />
                이전
              </Button>
              <Button
                type="button"
                className="h-11 flex-1 rounded-xl font-bold"
                onClick={() => goWizard("schedule")}
              >
                다음: 요일 배정
                <ChevronRight className="ml-1 size-4" />
              </Button>
            </MotionRow>
          </>
        ) : null}

        {wizardStep === "schedule" ? (
          <>
            <section className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
              <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">
                배정할 업무 선택
              </p>
              <MotionRow className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTplId(t.id)}
                    className={cn(
                      "shrink-0 rounded-xl px-3 py-1.5 text-[12px] font-bold",
                      selectedTplId === t.id
                        ? "bg-[#3182F6] text-white"
                        : t.daysBeforeExam != null
                          ? "bg-[#E8F3FF] text-[#3182F6]"
                          : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    {t.title}
                  </button>
                ))}
              </MotionRow>
              {!selectedTplId ? (
                <p className="mb-2 text-[12px] text-[#F04452]">
                  업무를 선택한 뒤 달력에서 날짜를 눌러 주세요.
                </p>
              ) : selectedTpl ? (
                <p className="mb-2 text-[13px] font-semibold text-[#191F28]">
                  「{selectedTpl.title}」
                  {selectedTpl.daysBeforeExam != null
                    ? ` · ${selectedTpl.daysBeforeExam === 0 ? "시험 당일" : `시험 ${selectedTpl.daysBeforeExam}일 전`}`
                    : " · 날짜 미선택"}
                </p>
              ) : null}
          <MotionRow className="mb-2 flex gap-2">
            {([1, 2] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWeekTab(w)}
                className={cn(
                  "h-8 flex-1 rounded-lg text-[12px] font-bold",
                  weekTab === w
                    ? "bg-[#191F28] text-white"
                    : "bg-[#F2F4F6] text-[#6B7684]",
                )}
              >
                {w}주차
              </button>
            ))}
          </MotionRow>
          <MotionRow className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#8B95A1]">
            {DOW.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </MotionRow>
          <MotionRow className="grid grid-cols-7 gap-1">
            {weekGrid.map((d, col) => {
              if (!d) {
                return (
                  <MotionCell
                    key={`empty-${weekTab}-${col}`}
                    className="min-h-[52px] rounded-lg bg-[#FAFAFA]"
                  />
                );
              }
              const onDay = templatesOnDay(d.daysBefore);
              const isExam = d.daysBefore === 0;
              return (
                <button
                  key={d.dateKey}
                  type="button"
                  onClick={() => assignDay(d.daysBefore)}
                  className={cn(
                    "flex min-h-[52px] flex-col items-center rounded-lg p-1 text-[11px] tabular-nums",
                    isExam
                      ? "bg-[#FFF4E5] ring-1 ring-[#F59E0B]/50"
                      : "bg-[#F9FAFB] ring-1 ring-[#F2F4F6] hover:bg-[#EDF5FF]",
                  )}
                >
                  <span className="font-bold">{d.dateKey.slice(8, 10)}</span>
                  {onDay.length > 0 ? (
                    <span className="mt-0.5 line-clamp-2 text-[9px] font-semibold text-[#3182F6]">
                      {onDay.length}건
                    </span>
                  ) : null}
                </button>
              );
            })}
          </MotionRow>
              {occurrence ? (
                <p className="mt-2 text-[11px] text-[#8B95A1]">
                  시험일 {formatKoreanDateShort(occurrence)} · 같은 날 여러
                  업무 가능
                </p>
              ) : null}
            </section>
            <MotionRow className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 rounded-xl font-bold"
                onClick={() => goWizard("steps")}
              >
                <ChevronLeft className="mr-1 size-4" />
                이전
              </Button>
              <Button
                type="button"
                className="h-11 flex-1 rounded-xl font-bold"
                onClick={() => goWizard("progress")}
              >
                다음: 회차·진행
                <ChevronRight className="ml-1 size-4" />
              </Button>
            </MotionRow>
          </>
        ) : null}

        {wizardStep === "progress" ? (
          <>
            <section className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
              <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">회차</p>
              <MotionRow className="mb-2 flex gap-1.5 overflow-x-auto">
                {datesForProgram.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setOccurrence(d)}
                    className={cn(
                      "shrink-0 rounded-xl px-3 py-1.5 text-[12px] font-bold",
                      occurrence === d
                        ? "bg-[#3182F6] text-white"
                        : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    {formatKoreanDateShort(d)}
                  </button>
                ))}
              </MotionRow>
              <Button
                type="button"
                disabled={busy || !occurrence}
                className="h-9 w-full rounded-xl text-[13px] font-bold"
                onClick={() => void handleSync()}
              >
                <RefreshCw
                  className={cn("mr-1 size-3.5", busy && "animate-spin")}
                />
                이 회차 할 일 만들기
              </Button>
            </section>

            <section className="space-y-2">
              <p className="text-[12px] font-bold text-[#8B95A1]">
                이 회차 진행
              </p>
              {tasks.length === 0 ? (
                <p className="text-center text-[13px] text-[#B0B8C1]">
                  회차를 고른 뒤 할 일을 만드세요.「다음 단계」는 업무
                  단계,&nbsp;아래 칩은 상태 기록이에요.
                </p>
              ) : (
                tasks.map((task) => {
                  const names = timelineNames(task);
                  return (
                    <MotionCard
                      key={task.id}
                      className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-[#F2F4F6]"
                    >
                      <p className="text-[13px] font-semibold text-[#191F28]">
                        {task.title}
                      </p>
                      <p className="text-[11px] text-[#8B95A1]">
                        {task.day ? formatKoreanDateShort(task.day) : ""}
                      </p>
                      {names.length > 0 ? (
                        <MotionRow className="mt-2 flex flex-wrap gap-1">
                          {names.map((name, i) => (
                            <MotionFragment key={`${task.id}-${i}-${name}`}>
                              {i > 0 ? (
                                <span className="text-[#B0B8C1]">→</span>
                              ) : null}
                              <span className="rounded-full bg-[#F2F4F6] px-2 py-0.5 text-[11px] font-bold text-[#4E5968]">
                                {name}
                              </span>
                            </MotionFragment>
                          ))}
                        </MotionRow>
                      ) : null}
                      <MotionRow className="mt-2 flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => void handleAdvance(task)}
                          disabled={!canAdvancePipeline(task)}
                          className="rounded-lg bg-[#EDF5FF] px-2.5 py-1 text-[11px] font-bold text-[#3182F6] disabled:opacity-40"
                        >
                          다음 단계
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void patchExamTaskStatusApi(task.id, "done").then(
                              () => reloadOccurrenceTasks(),
                            )
                          }
                          className="rounded-lg bg-[#F2F4F6] px-2.5 py-1 text-[11px] font-bold text-[#4E5968]"
                        >
                          완료
                        </button>
                      </MotionRow>
                      {chipsB.length > 0 ? (
                        <>
                          <p className="mt-2 text-[11px] font-bold text-[#8B95A1]">
                            상태 기록 (자유 클릭 · 중복 가능)
                          </p>
                          <MotionRow className="flex flex-wrap gap-1">
                            {chipsB.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => void handleLogStatus(task, c.id)}
                                className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#6E44FF] ring-1 ring-[#6E44FF]/30"
                              >
                                {c.name}
                              </button>
                            ))}
                          </MotionRow>
                        </>
                      ) : null}
                    </MotionCard>
                  );
                })
              )}
            </section>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full rounded-xl font-bold"
              onClick={() => goWizard("schedule")}
            >
              <ChevronLeft className="mr-1 size-4" />
              요일 배정으로
            </Button>
          </>
        ) : null}
      </MotionRoot>
    </div>
  );
}

function MotionRoot({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={className}>{children}</div>;
}

function MotionRow({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={className}>{children}</div>;
}

function MotionCard({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={className}>{children}</div>;
}

function MotionFragment({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function MotionCell({ className }: { className?: string }) {
  return <div className={className} aria-hidden />;
}