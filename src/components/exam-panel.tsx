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
} from "lucide-react";
import { ExamDailyTaskList } from "@/components/exam-daily-task-list";
import {
  ExamSetupWizard,
  type SetupWizardStep,
} from "@/components/exam-setup-wizard";
import {
  ExamSettingsView,
  type ExamMetaDraft,
} from "@/components/exam-settings-view";
import { Button } from "@/components/ui/button";
import {
  deleteExamProgramApi,
  fetchExamOccurrenceTasks,
  fetchExamOverview,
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

function shiftDateKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  return dt.toISOString().slice(0, 10);
}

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
  const [wizardStep, setWizardStep] = useState<SetupWizardStep>("tasks");
  const [weekTab, setWeekTab] = useState<1 | 2>(2);
  const [viewDate, setViewDate] = useState(todayKeyKst());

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

  const selectedTpl = templates.find((t) => t.id === selectedTplId) ?? null;

  const datesForProgram = programId ? (occurrenceMap[programId] ?? []) : [];
  const scheduleOccurrence =
    occurrence ?? datesForProgram[0] ?? meta.anchorDate;

  const chipNameById = useMemo(() => {
    const m = new Map<string, string>();
    if (!bundle || !programId) return m;
    for (const c of bundle.chips) {
      if (c.programId === programId) m.set(c.id, c.name);
    }
    return m;
  }, [bundle, programId]);

  const setupWeekGrid = useMemo(
    () => prepWeekGrid(scheduleOccurrence, weekTab),
    [scheduleOccurrence, weekTab],
  );

  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.day === viewDate)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [tasks, viewDate],
  );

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
        setupSection={
          programId ? (
            <>
              <section className="mb-3 rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
                <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">
                  달력 기준 회차
                </p>
                <div className="mb-2 flex gap-1.5 overflow-x-auto">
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
                </div>
              </section>
              <ExamSetupWizard
                wizardStep={wizardStep}
                onWizardStep={setWizardStep}
                templates={templates}
                selectedTplId={selectedTplId}
                onSelectTpl={setSelectedTplId}
                selectedTpl={selectedTpl}
                pasteLine={pasteLine}
                onPasteLineChange={setPasteLine}
                onPasteKeyDown={onPasteKeyDown}
                onPasteBulk={addTitlesFromText}
                onRemoveTemplate={removeTemplate}
                chipsA={bundle.chips.filter(
                  (c) => c.programId === programId && c.poolCode === "A",
                )}
                chipsById={chipNameById}
                onAppendStep={appendStepChip}
                onRemoveStepAt={removeStepAt}
                weekTab={weekTab}
                onWeekTab={setWeekTab}
                weekGrid={setupWeekGrid}
                scheduleOccurrence={scheduleOccurrence}
                templatesOnDay={templatesOnDay}
                onAssignDay={assignDay}
              />
            </>
          ) : null
        }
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

  const chipsB = bundle.chips.filter(
    (c) => c.programId === programId && c.poolCode === "B",
  );

  async function refreshTasks() {
    await reloadOccurrenceTasks();
    onTasksChanged?.();
  }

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

        <section className="rounded-2xl bg-white p-3 ring-1 ring-[#F2F4F6]">
          <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">회차</p>
          <div className="mb-2 flex gap-1.5 overflow-x-auto">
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
          </div>
          <Button
            type="button"
            disabled={busy || !occurrence}
            className="mb-3 h-9 w-full rounded-xl text-[13px] font-bold"
            onClick={() => void handleSync()}
          >
            <RefreshCw className={cn("mr-1 size-3.5", busy && "animate-spin")} />
            이 회차 할 일 만들기
          </Button>
          <p className="mb-2 text-[12px] font-bold text-[#8B95A1]">날짜</p>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setViewDate((d) => shiftDateKey(d, -1))}
              className="grid size-9 place-items-center rounded-xl bg-[#F2F4F6]"
              aria-label="이전 날"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewDate(todayKeyKst())}
              className="min-w-0 flex-1 rounded-xl bg-[#F9FAFB] py-2 text-[13px] font-bold text-[#191F28] ring-1 ring-[#F2F4F6]"
            >
              {formatKoreanDateShort(viewDate)}
              {viewDate === todayKeyKst() ? (
                <span className="ml-1 text-[11px] font-semibold text-[#3182F6]">
                  오늘
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setViewDate((d) => shiftDateKey(d, 1))}
              className="grid size-9 place-items-center rounded-xl bg-[#F2F4F6]"
              aria-label="다음 날"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </section>

        <section>
          <p className="mb-2 px-1 text-[12px] font-bold text-[#8B95A1]">
            할 일 · 오늘 탭과 동일하게 체크
          </p>
          <ExamDailyTaskList
            tasks={dayTasks}
            viewDate={viewDate}
            statusChips={chipsB.map((c) => ({ id: c.id, name: c.name }))}
            chipNameById={chipNameById}
            busy={busy}
            onRefresh={() => void refreshTasks()}
          />
        </section>

        <p className="text-center text-[11px] leading-relaxed text-[#8B95A1]">
          업무·단계·요일은{" "}
          <button
            type="button"
            className="font-bold text-[#3182F6]"
            onClick={() => setScreen("settings")}
          >
            설정
          </button>
          에서 바꿀 수 있어요.
        </p>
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
