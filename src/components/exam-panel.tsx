"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deleteExamProgramApi,
  fetchExamOccurrenceTasks,
  fetchExamOverview,
  patchExamTaskStatusApi,
  patchExamTaskWorkflow,
  saveExamProgramApi,
  syncExamOccurrenceApi,
  type ExamBundleDto,
} from "@/lib/client-api";
import { formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import type { Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  setError: (message: string | null) => void;
  onTasksChanged?: () => void;
};

const STATUS_CYCLE: TaskStatus[] = ["todo", "doing", "done"];
const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "할 일",
  doing: "진행",
  done: "완료",
};

const DEFAULT_STAGES = [
  "기획안 올리기",
  "승인",
  "타팀 보고",
  "승인",
  "진행",
];

type ProgramDraft = {
  programId?: string;
  name: string;
  intervalWeeks: number;
  anchorDate: string;
  stages: { id?: string; name: string }[];
  templates: {
    id?: string;
    title: string;
    daysBeforeExam: number;
    workflowStageId: string | null;
  }[];
};

function buildDraftFromBundle(
  bundle: ExamBundleDto,
  programId: string,
): ProgramDraft | null {
  const program = bundle.programs.find((p) => p.id === programId);
  if (!program) return null;
  const stages = bundle.stages
    .filter((s) => s.programId === programId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((s) => ({ id: s.id, name: s.name }));
  const templates = bundle.templates
    .filter((t) => t.programId === programId)
    .map((t) => ({
      id: t.id,
      title: t.title,
      daysBeforeExam: t.daysBeforeExam,
      workflowStageId: t.workflowStageId,
    }));
  return {
    programId: program.id,
    name: program.name,
    intervalWeeks: program.intervalWeeks,
    anchorDate: program.anchorDate,
    stages,
    templates,
  };
}

function emptyProgramDraft(): ProgramDraft {
  const today = todayKeyKst();
  return {
    name: "어학 시험",
    intervalWeeks: 2,
    anchorDate: today,
    stages: DEFAULT_STAGES.map((name) => ({ name })),
    templates: [],
  };
}

export function ExamPanel({ setError, onTasksChanged }: Props) {
  const [bundle, setBundle] = useState<ExamBundleDto | null>(null);
  const [occurrenceMap, setOccurrenceMap] = useState<
    Record<string, string[]>
  >({});
  const [programId, setProgramId] = useState<string | null>(null);
  const [occurrence, setOccurrence] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [draft, setDraft] = useState<ProgramDraft | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [busy, setBusy] = useState(false);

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
          setDraft(buildDraftFromBundle(data.bundle, first.id));
          const dates = data.occurrences.find((o) => o.programId === first.id)
            ?.dates;
          if (dates?.[0]) setOccurrence(dates[0]);
        } else {
          setDraft(emptyProgramDraft());
        }
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "시험 정보를 불러오지 못했어요.");
      });
  }, [reloadOverview, setError]);

  function mapDates(
    data: { occurrences: { programId: string; dates: string[] }[] },
    pid: string,
  ) {
    return data.occurrences.find((o) => o.programId === pid)?.dates ?? [];
  }

  const programStages = useMemo(() => {
    if (!bundle || !programId) return [];
    return bundle.stages
      .filter((s) => s.programId === programId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [bundle, programId]);

  async function loadTasksFor(pid: string, occ: string, sync?: boolean) {
    setBusy(true);
    setError(null);
    try {
      const data = await fetchExamOccurrenceTasks(pid, occ, { sync });
      setBundle(data.bundle);
      setTasks(data.tasks);
    } catch (e) {
      setError(e instanceof Error ? e.message : "회차 업무 불러오기 실패");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!programId || !occurrence) return;
    void loadTasksFor(programId, occurrence);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- occurrence/program only
  }, [programId, occurrence]);

  const columns = useMemo(() => {
    const cols: {
      id: string | null;
      name: string;
      tasks: Task[];
    }[] = [];
    for (const stage of programStages) {
      cols.push({
        id: stage.id,
        name: stage.name,
        tasks: tasks.filter((t) => t.workflowStageId === stage.id),
      });
    }
    cols.push({
      id: "__none",
      name: "단계 없음",
      tasks: tasks.filter((t) => !t.workflowStageId),
    });
    return cols;
  }, [programStages, tasks]);

  async function handleSaveProgram() {
    if (!draft || !draft.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const nextBundle = await saveExamProgramApi({
        programId: draft.programId,
        name: draft.name,
        intervalWeeks: draft.intervalWeeks,
        anchorDate: draft.anchorDate,
        stages: draft.stages.filter((s) => s.name.trim()),
        templates: draft.templates.filter((t) => t.title.trim()),
      });
      setBundle(nextBundle);
      const saved = draft.programId
        ? nextBundle.programs.find((p) => p.id === draft.programId)
        : nextBundle.programs[nextBundle.programs.length - 1];
      const pid = saved?.id ?? null;
      if (pid) {
        setProgramId(pid);
        setDraft(buildDraftFromBundle(nextBundle, pid));
      }
      const overview = await reloadOverview();
      if (pid) {
        const dates = mapDates(overview, pid);
        if (dates.length > 0 && !occurrence) setOccurrence(dates[0] ?? null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateFirst() {
    setDraft(emptyProgramDraft());
    setConfigOpen(true);
  }

  async function handleDeleteProgram() {
    if (!programId) return;
    if (!window.confirm("이 시험 프로그램과 연결된 템플릿 설정을 삭제할까요?")) {
      return;
    }
    setBusy(true);
    try {
      const nextBundle = await deleteExamProgramApi(programId);
      setBundle(nextBundle);
      const first = nextBundle.programs[0];
      setProgramId(first?.id ?? null);
      setDraft(
        first ? buildDraftFromBundle(nextBundle, first.id) : emptyProgramDraft(),
      );
      setTasks([]);
      setOccurrence(null);
      await reloadOverview();
      onTasksChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncOccurrence() {
    if (!programId || !occurrence) return;
    setBusy(true);
    try {
      const nextTasks = await syncExamOccurrenceApi(programId, occurrence);
      setTasks(nextTasks);
      onTasksChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "할 일 생성 실패");
    } finally {
      setBusy(false);
    }
  }

  async function cycleStatus(task: Task) {
    const idx = STATUS_CYCLE.indexOf(task.status);
    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length]!;
    await patchExamTaskStatusApi(task.id, next);
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)),
    );
    onTasksChanged?.();
  }

  async function moveToStage(task: Task, stageId: string | null) {
    await patchExamTaskWorkflow(task.id, stageId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, workflowStageId: stageId } : t,
      ),
    );
  }

  const datesForProgram = programId ? (occurrenceMap[programId] ?? []) : [];

  if (!bundle) {
    return (
      <div className="flex flex-1 items-center justify-center px-6 py-12 text-[13px] text-[#8B95A1]">
        불러오는 중…
      </div>
    );
  }

  if (bundle.programs.length === 0 && !draft?.programId) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
        <p className="text-[15px] font-bold text-[#191F28]">
          시험 일정을 등록해 보세요
        </p>
        <p className="text-[12px] leading-5 text-[#8B95A1]">
          2주 간격 시험처럼 주기와 기준일을 정하고, 시험 몇 일 전에 어떤 업무를
          할지 템플릿으로 두면 회차마다 할 일이 자동으로 생겨요.
        </p>
        <Button
          type="button"
          className="h-11 rounded-2xl px-6"
          onClick={() => void handleCreateFirst()}
        >
          <Plus className="mr-1 size-4" />
          첫 프로그램 만들기
        </Button>
        {configOpen && draft ? (
          <ProgramConfig
            draft={draft}
            setDraft={setDraft}
            busy={busy}
            onSave={() => void handleSaveProgram()}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 space-y-3 px-4 pt-2 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="exam-program">
            시험 프로그램
          </label>
          <select
            id="exam-program"
            value={programId ?? ""}
            onChange={(e) => {
              const pid = e.target.value;
              setProgramId(pid);
              const built = buildDraftFromBundle(bundle, pid);
              if (built) setDraft(built);
              const dates = occurrenceMap[pid] ?? [];
              setOccurrence(dates[0] ?? null);
            }}
            className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-[#F2F4F6] px-3 text-[12px] font-semibold text-[#191F28]"
          >
            {bundle.programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.intervalWeeks}주 간격
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9 shrink-0 rounded-xl"
            onClick={() => {
              setDraft(emptyProgramDraft());
              setConfigOpen(true);
            }}
          >
            <Plus className="size-3.5" />
          </Button>
          {programId ? (
            <button
              type="button"
              onClick={() => void handleDeleteProgram()}
              className="grid size-9 place-items-center rounded-xl text-[#B0B8C1] hover:bg-[#FEF2F2] hover:text-[#F04452]"
              aria-label="프로그램 삭제"
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>

        <div>
          <p className="mb-1.5 text-[11px] font-bold text-[#8B95A1]">
            시험 회차 (다가오는 날)
          </p>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {datesForProgram.length === 0 ? (
              <span className="text-[12px] text-[#B0B8C1]">
                기준일·간격을 저장하면 회차가 보여요.
              </span>
            ) : (
              datesForProgram.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setOccurrence(d)}
                  className={cn(
                    "shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold tabular-nums",
                    occurrence === d
                      ? "bg-[#3182F6] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
                  )}
                >
                  {formatKoreanDateShort(d)}
                </button>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={busy || !programId || !occurrence}
            className="h-9 rounded-xl text-[12px] font-bold"
            onClick={() => void handleSyncOccurrence()}
          >
            <RefreshCw className={cn("mr-1 size-3.5", busy && "animate-spin")} />
            이 회차 업무 생성
          </Button>
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="ml-auto flex items-center gap-1 text-[11px] font-bold text-[#8B95A1]"
          >
            프로그램·템플릿 설정
            <ChevronDown
              className={cn(
                "size-4 transition-transform",
                configOpen && "rotate-180",
              )}
            />
          </button>
        </div>

        {configOpen && draft ? (
          <ProgramConfig
            draft={draft}
            setDraft={setDraft}
            busy={busy}
            onSave={() => void handleSaveProgram()}
          />
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden px-3 pb-4">
        {!occurrence ? (
          <p className="px-2 py-8 text-center text-[12px] text-[#8B95A1]">
            시험 회차를 선택해 주세요.
          </p>
        ) : tasks.length === 0 ? (
          <p className="px-2 py-8 text-center text-[12px] text-[#8B95A1]">
            아직 이 회차 업무가 없어요. 위에서「이 회차 업무 생성」을 눌러
            템플릿을 할 일로 만들어 보세요.
          </p>
        ) : (
          <div className="flex h-full min-h-[280px] gap-2">
            {columns.map((col) => (
              <div
                key={col.id ?? col.name}
                className="flex w-[168px] shrink-0 flex-col rounded-2xl bg-[#F9FAFB] p-2 ring-1 ring-[#F2F4F6]"
              >
                <p className="mb-2 px-1 text-[11px] font-bold text-[#4E5968]">
                  {col.name}
                  <span className="ml-1 font-semibold text-[#B0B8C1]">
                    {col.tasks.length}
                  </span>
                </p>
                <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
                  {col.tasks.map((task) => (
                    <li
                      key={task.id}
                      className="rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-[#F2F4F6]"
                    >
                      <p className="text-[12px] font-semibold leading-snug text-[#191F28]">
                        {task.title}
                      </p>
                      <p className="mt-0.5 text-[10px] font-medium tabular-nums text-[#8B95A1]">
                        하는 날{" "}
                        {task.day
                          ? formatKoreanDateShort(task.day)
                          : "—"}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => void cycleStatus(task)}
                          className={cn(
                            "rounded-lg px-2 py-0.5 text-[10px] font-bold",
                            task.status === "done"
                              ? "bg-[#E8F9F0] text-[#0B9B6B]"
                              : task.status === "doing"
                                ? "bg-[#FFF4E5] text-[#D97706]"
                                : "bg-[#EDF5FF] text-[#3182F6]",
                          )}
                        >
                          {STATUS_LABEL[task.status]}
                        </button>
                      </div>
                      {programStages.length > 0 ? (
                        <select
                          value={task.workflowStageId ?? ""}
                          onChange={(e) => {
                            const v = e.target.value;
                            void moveToStage(task, v ? v : null);
                          }}
                          className="mt-2 h-7 w-full rounded-lg border-0 bg-[#F7F8FA] px-1.5 text-[10px] font-semibold"
                          aria-label="업무 단계"
                        >
                          <option value="">단계 없음</option>
                          {programStages.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ProgramConfig({
  draft,
  setDraft,
  busy,
  onSave,
}: {
  draft: ProgramDraft;
  setDraft: (d: ProgramDraft) => void;
  busy: boolean;
  onSave: () => void;
}) {
  return (
    <div className="space-y-3 rounded-2xl bg-[#F7F8FA] p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="프로그램 이름"
          className="h-9 rounded-xl border-0 bg-white text-[12px]"
        />
        <div className="flex gap-2">
          <Input
            type="number"
            min={1}
            max={12}
            value={draft.intervalWeeks}
            onChange={(e) =>
              setDraft({
                ...draft,
                intervalWeeks: Math.max(1, Number(e.target.value) || 2),
              })
            }
            className="h-9 w-20 rounded-xl border-0 bg-white text-[12px]"
            aria-label="간격(주)"
          />
          <span className="self-center text-[11px] font-semibold text-[#8B95A1]">
            주 간격
          </span>
          <Input
            type="date"
            value={draft.anchorDate}
            onChange={(e) =>
              setDraft({ ...draft, anchorDate: e.target.value })
            }
            className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-white text-[12px]"
            aria-label="기준 시험일"
          />
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[11px] font-bold text-[#8B95A1]">
          업무 단계 (왼쪽→오른쪽 칸)
        </p>
        <ul className="space-y-1.5">
          {draft.stages.map((stage, i) => (
            <li key={stage.id ?? `s-${i}`} className="flex gap-1.5">
              <Input
                value={stage.name}
                onChange={(e) => {
                  const stages = [...draft.stages];
                  stages[i] = { ...stages[i]!, name: e.target.value };
                  setDraft({ ...draft, stages });
                }}
                className="h-8 flex-1 rounded-lg border-0 bg-white text-[12px]"
              />
              <button
                type="button"
                onClick={() => {
                  const stages = draft.stages.filter((_, j) => j !== i);
                  setDraft({ ...draft, stages });
                }}
                className="grid size-8 place-items-center text-[#B0B8C1] hover:text-[#F04452]"
                aria-label="단계 삭제"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1 h-8 text-[11px] font-bold"
          onClick={() =>
            setDraft({
              ...draft,
              stages: [...draft.stages, { name: "" }],
            })
          }
        >
          <Plus className="mr-1 size-3" />
          단계 추가
        </Button>
      </div>

      <div>
        <p className="mb-1.5 text-[11px] font-bold text-[#8B95A1]">
          회차별 업무 템플릿 (시험일 기준 며칠 전)
        </p>
        <ul className="space-y-2">
          {draft.templates.map((tpl, i) => (
            <li
              key={tpl.id ?? `t-${i}`}
              className="rounded-xl bg-white p-2 ring-1 ring-[#F2F4F6]"
            >
              <Input
                value={tpl.title}
                onChange={(e) => {
                  const templates = [...draft.templates];
                  templates[i] = { ...templates[i]!, title: e.target.value };
                  setDraft({ ...draft, templates });
                }}
                placeholder="업무 이름"
                className="mb-1.5 h-8 border-0 bg-[#F9FAFB] text-[12px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-[10px] font-semibold text-[#8B95A1]">
                  D-
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={tpl.daysBeforeExam}
                    onChange={(e) => {
                      const templates = [...draft.templates];
                      templates[i] = {
                        ...templates[i]!,
                        daysBeforeExam: Number(e.target.value) || 0,
                      };
                      setDraft({ ...draft, templates });
                    }}
                    className="h-7 w-12 border-0 bg-[#F9FAFB] px-1 text-center text-[11px]"
                  />
                </label>
                <select
                  value={tpl.workflowStageId ?? ""}
                  onChange={(e) => {
                    const templates = [...draft.templates];
                    templates[i] = {
                      ...templates[i]!,
                      workflowStageId: e.target.value || null,
                    };
                    setDraft({ ...draft, templates });
                  }}
                  className="h-7 min-w-0 flex-1 rounded-lg border-0 bg-[#F9FAFB] px-2 text-[10px] font-semibold"
                >
                  <option value="">시작 단계</option>
                  {draft.stages
                    .filter((s) => s.name.trim())
                    .map((s, si) => (
                      <option key={s.id ?? `opt-${si}`} value={s.id ?? ""}>
                        {s.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const templates = draft.templates.filter((_, j) => j !== i);
                    setDraft({ ...draft, templates });
                  }}
                  className="text-[#B0B8C1] hover:text-[#F04452]"
                  aria-label="템플릿 삭제"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1 h-8 text-[11px] font-bold"
          onClick={() =>
            setDraft({
              ...draft,
              templates: [
                ...draft.templates,
                {
                  title: "",
                  daysBeforeExam: 0,
                  workflowStageId: draft.stages[0]?.id ?? null,
                },
              ],
            })
          }
        >
          <Plus className="mr-1 size-3" />
          템플릿 추가
        </Button>
      </div>

      <Button
        type="button"
        disabled={busy || !draft.name.trim()}
        className="h-10 w-full rounded-xl font-bold"
        onClick={onSave}
      >
        프로그램 저장
      </Button>
    </div>
  );
}