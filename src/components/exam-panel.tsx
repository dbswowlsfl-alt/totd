"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  NotebookPen,
  PanelLeftClose,
  Plus,
  RefreshCw,
  Settings2,
  SquareKanban,
} from "lucide-react";
import { ExamDailyTaskList } from "@/components/exam-daily-task-list";
import { ExamDayChecklistPanel } from "@/components/exam-day-checklist-panel";
import { ExamMemoPadView } from "@/components/exam-memo-pad-view";
import { ExamPrepDateCalendar } from "@/components/exam-prep-date-calendar";
import { ExamRunbookView } from "@/components/exam-runbook-view";
import { ExamWeekdayBoard } from "@/components/exam-weekday-board";
import type { ExamDayChecklistItem } from "@/lib/exam-day-checklist";
import { ExamFlowTimeline } from "@/components/exam-flow-timeline";
import { ExamPrepStrip } from "@/components/exam-prep-strip";
import { ExamSetupWizardLegacy } from "@/components/exam-setup-wizard";
import {
  ExamSetupWizardV2,
  type ConfigureSegment,
} from "@/components/exam-setup-wizard-v2";
import type { SetupWizardStep } from "@/components/exam-setup-wizard";
import {
  ExamSettingsView,
  type ExamMetaDraft,
} from "@/components/exam-settings-view";
import { Button } from "@/components/ui/button";
import {
  fetchExamOccurrenceTasks,
  fetchExamOverview,
  moveTaskDate,
  saveExamProgramApi,
  syncExamOccurrenceApi,
  type ExamBundleDto,
  type ExamTaskTemplateDto,
} from "@/lib/client-api";
import {
  FEATURE_EXAM_SETUP_MASTER_DETAIL,
  FEATURE_EXAM_TAB_V2,
} from "@/lib/features";
import {
  formatExamPrepWindowSlashed,
  listExamPrepDates,
} from "@/lib/exam-prep-dates";
import { pickDefaultExamOccurrence } from "@/lib/exam-occurrences";
import { formatDaysBeforeLabel } from "@/lib/exam-setup-template-utils";
import {
  examSyncHintLabel,
  markExamOccurrenceSynced,
} from "@/lib/exam-sync-hint";
import { formatKoreanDateShort, todayKeyKst } from "@/lib/time";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  setError: (message: string | null) => void;
  onTasksChanged?: () => void;
  /** PC /desktop: 좌 달력·회차 / 우 업무 목록 */
  desktopLayout?: boolean;
};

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

const EXAM_LEFT_COLLAPSED_KEY = "totd-exam-left-collapsed";

/** PC 시험일 좌측 아이콘 레일(64px)의 하위 탭 — 메모장 · 보드 · 런북 */
const EXAM_RAIL_TABS: {
  id: "memo" | "board" | "runbook";
  label: string;
  icon: typeof NotebookPen;
}[] = [
  { id: "memo", label: "메모장", icon: NotebookPen },
  { id: "board", label: "보드", icon: SquareKanban },
  { id: "runbook", label: "런북", icon: BookOpen },
];

/** PC 시험일 좌측 패널 접힘 상태 — 새로고침·탭 이동에도 유지 */
function initialExamLeftCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(EXAM_LEFT_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function shiftDateKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  return dt.toISOString().slice(0, 10);
}

function daysBetween(fromKey: string, toKey: string): number {
  const parse = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((parse(toKey) - parse(fromKey)) / 86_400_000);
}

function dDayLabel(examDate: string, fromDate: string): string {
  const diff = daysBetween(fromDate, examDate);
  if (diff === 0) return "D-Day";
  if (diff > 0) return `D-${diff}`;
  return `D+${-diff}`;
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

function OccurrenceArrowNav({
  dates,
  value,
  onChange,
}: {
  dates: string[];
  value: string | null;
  onChange: (dateKey: string) => void;
}) {
  const idx = value ? dates.indexOf(value) : -1;
  const resolvedIdx = idx >= 0 ? idx : dates.length > 0 ? 0 : -1;
  const resolved = resolvedIdx >= 0 ? dates[resolvedIdx]! : null;
  const today = todayKeyKst();
  if (dates.length === 0) {
    return (
      <p className="py-2 text-center text-[12px] text-[#6B7684]">
        설정에서 시험 간격을 저장하면 회차가 생겨요.
      </p>
    );
  }
  return (
    <div className="mt-2 flex min-h-[36px] shrink-0 items-center gap-1 overflow-hidden">
      <button
        type="button"
        disabled={resolvedIdx <= 0}
        onClick={() => {
          if (resolvedIdx > 0) onChange(dates[resolvedIdx - 1]!);
        }}
        className="grid size-8 shrink-0 place-items-center rounded-full text-[#6B7684] transition-colors hover:bg-[var(--totd-border)] hover:text-[var(--totd-accent)] disabled:cursor-default disabled:hover:bg-transparent"
        aria-label="이전 회차"
      >
        <ChevronLeft className="size-4" />
      </button>
      <div className="min-w-0 flex-1 px-1 text-center">
        <p className="truncate text-[13px] font-medium text-[#6B7684]">
          {resolved ? formatKoreanDateShort(resolved) : "—"}
          <span className="ml-1 text-[11px] font-semibold text-[#6B7684]">
            시험
          </span>
        </p>
        {resolved ? (
          <p className="text-[11px] font-semibold text-[var(--totd-accent)] tabular-nums">
            {dDayLabel(resolved, today)}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        disabled={resolvedIdx < 0 || resolvedIdx >= dates.length - 1}
        onClick={() => {
          if (resolvedIdx >= 0 && resolvedIdx < dates.length - 1) {
            onChange(dates[resolvedIdx + 1]!);
          }
        }}
        className="grid size-8 shrink-0 place-items-center rounded-full text-[#6B7684] transition-colors hover:bg-[var(--totd-border)] hover:text-[var(--totd-accent)] disabled:cursor-default disabled:hover:bg-transparent"
        aria-label="다음 회차"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

export function ExamPanel({
  setError,
  onTasksChanged,
  desktopLayout = false,
}: Props) {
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
    name: "지텔프",
    intervalWeeks: 2,
    anchorDate: todayKeyKst(),
  });
  const [poolA, setPoolA] = useState<string[]>(DEFAULT_POOL_A);
  const [poolB, setPoolB] = useState<string[]>(DEFAULT_POOL_B);

  const [pasteLine, setPasteLine] = useState("");
  const [selectedTplId, setSelectedTplId] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState<SetupWizardStep>("tasks");
  const [configureSegment, setConfigureSegment] =
    useState<ConfigureSegment>("steps");
  const [assignToast, setAssignToast] = useState<string | null>(null);
  const [syncHintTick, setSyncHintTick] = useState(0);
  const [viewDate, setViewDate] = useState(todayKeyKst());
  const [examSubTab, setExamSubTab] = useState<
    "board" | "today" | "flow" | "memo" | "runbook"
  >(desktopLayout ? "memo" : "today");
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(
    initialExamLeftCollapsed,
  );
  const setLeftCollapsedPersisted = useCallback((next: boolean) => {
    setLeftCollapsed(next);
    try {
      localStorage.setItem(EXAM_LEFT_COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, []);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropHoverDate, setDropHoverDate] = useState<string | null>(null);
  const [moveMode, setMoveMode] = useState(false);
  const [selectedMoveIds, setSelectedMoveIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [moveToast, setMoveToast] = useState<string | null>(null);
  /** 런북 탭이 보고한 완료/전체 개수 — 상단 1줄 요약에 표시 (아직 안 불러왔으면 null) */
  const [runbookProgress, setRunbookProgress] = useState<{
    key: string;
    done: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    if (!assignToast) return;
    const timer = window.setTimeout(() => setAssignToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [assignToast]);

  useEffect(() => {
    if (!moveToast) return;
    const timer = window.setTimeout(() => setMoveToast(null), 2200);
    return () => window.clearTimeout(timer);
  }, [moveToast]);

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
          if (dates?.length) {
            setOccurrence(pickDefaultExamOccurrence(dates, todayKeyKst()));
          }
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
        if (dates && (occurrence == null || !dates.includes(occurrence))) {
          const next = pickDefaultExamOccurrence(dates, todayKeyKst());
          if (next) setOccurrence(next);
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
      setError("먼저 업무를 선택해 주세요.");
      return;
    }
    const selected = templates.find((t) => t.id === selectedTplId);
    if (!selected) return;
    setError(null);

    const unassign = selected.daysBeforeExam === daysBefore;
    const next = templates.map((t) =>
      t.id === selectedTplId
        ? { ...t, daysBeforeExam: unassign ? null : daysBefore }
        : t,
    );
    setTemplates(next);
    void persist(next).then(() => {
      if (!unassign) void handleSync();
    });

    if (unassign) {
      setAssignToast(`「${selected.title}」 요일 배정을 해제했어요`);
      return;
    }
    const occ =
      occurrence ??
      (programId ? occurrenceMap[programId]?.[0] : null) ??
      meta.anchorDate;
    const dateKey = occ ? shiftDateKey(occ, -daysBefore) : null;
    const dateLabel = dateKey
      ? formatKoreanDateShort(dateKey)
      : formatDaysBeforeLabel(daysBefore);
    setAssignToast(
      `「${selected.title}」→ ${formatDaysBeforeLabel(daysBefore)} (${dateLabel})`,
    );
  }

  function copyStepsFrom(targetId: string, sourceId: string) {
    const source = templates.find((t) => t.id === sourceId);
    if (!source || source.stepChipIds.length === 0) return;
    const next = templates.map((t) =>
      t.id === targetId
        ? { ...t, stepChipIds: [...source.stepChipIds] }
        : t,
    );
    setTemplates(next);
    void persist(next);
    const target = templates.find((t) => t.id === targetId);
    if (target) {
      setAssignToast(`「${target.title}」에 단계를 복사했어요`);
    }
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
      markExamOccurrenceSynced(programId, occurrence);
      setSyncHintTick((n) => n + 1);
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


  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.day === viewDate)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [tasks, viewDate],
  );

  const datesWithTasks = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.day) set.add(t.day);
    }
    return set;
  }, [tasks]);

  const prepDateKeys = useMemo(() => {
    if (!occurrence) return [];
    return listExamPrepDates(occurrence).map((d) => d.dateKey);
  }, [occurrence]);

  const today = todayKeyKst();

  /** 현재 회차 기준 런북 진행률 — 다른 회차의 값은 버린다 */
  const runbookKey = programId && occurrence ? `${programId}:${occurrence}` : null;
  const runbookSummary =
    runbookProgress && runbookProgress.key === runbookKey
      ? runbookProgress
      : null;
  const handleRunbookProgress = useCallback(
    (progress: { done: number; total: number } | null) => {
      if (!runbookKey) return;
      setRunbookProgress(progress ? { key: runbookKey, ...progress } : null);
    },
    [runbookKey],
  );

  if (!bundle) {
    return (
      <div className="flex flex-1 items-center justify-center text-[13px] text-[#6B7684]">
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
              <p className="mb-1 text-[11px] font-semibold text-[#6B7684]">
                달력 기준 회차
              </p>
              <OccurrenceArrowNav
                dates={datesForProgram}
                value={occurrence}
                onChange={setOccurrence}
              />
              {occurrence ? (
                <p className="mb-2 text-center text-[11px] font-semibold text-[var(--totd-accent)]">
                  요일 배정 기간 {formatExamPrepWindowSlashed(occurrence)}
                </p>
              ) : null}
              <div className="mb-4">
                <button
                  type="button"
                  disabled={busy || !occurrence}
                  onClick={() => void handleSync()}
                  className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--totd-gray-100)] py-3 text-[13px] font-semibold text-[#4E5968] transition-colors hover:bg-[var(--totd-soft)] hover:text-[var(--totd-accent)] disabled:cursor-default"
                >
                  <RefreshCw
                    className={cn("size-4", busy && "animate-spin")}
                  />
                  이 회차 할 일 가져오기
                </button>
                {programId && occurrence ? (
                  <p
                    className="mt-2 text-center text-[11px] font-medium text-[#6B7684]"
                    key={syncHintTick}
                  >
                    {examSyncHintLabel(programId, occurrence)}
                  </p>
                ) : null}
              </div>
              {FEATURE_EXAM_SETUP_MASTER_DETAIL ? (
                <ExamSetupWizardV2
                  phase={
                    wizardStep === "tasks" ? "tasks" : "configure"
                  }
                  onPhase={(phase) =>
                    setWizardStep(
                      phase === "tasks" ? "tasks" : "configure",
                    )
                  }
                  configureSegment={configureSegment}
                  onConfigureSegment={setConfigureSegment}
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
                  onCopyStepsFrom={copyStepsFrom}
                  scheduleOccurrence={scheduleOccurrence}
                  templatesOnDay={templatesOnDay}
                  onAssignDay={assignDay}
                  assignToast={assignToast}
                />
              ) : (
                <ExamSetupWizardLegacy
                  wizardStep={
                    wizardStep === "configure" ? "steps" : wizardStep
                  }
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
                  scheduleOccurrence={scheduleOccurrence}
                  templatesOnDay={templatesOnDay}
                  onAssignDay={assignDay}
                />
              )}
            </>
          ) : null
        }
      />
    );
  }

  if (bundle.programs.length === 0) {
    return (
      <MotionRoot className="flex flex-1 flex-col items-center gap-4 px-6 py-12 text-center">
        <p className="text-[15px] font-semibold text-[#191F28]">시험 프로그램이 없어요</p>
        <p className="text-[13px] leading-relaxed text-[#6B7684]">
          첫 시험 종류와 단계·상태 목록을 설정해 주세요.
        </p>
        <Button
          type="button"
          onClick={() => {
            const id = crypto.randomUUID();
            setProgramId(id);
            setMeta({
              name: "지텔프",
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

  async function moveTasksToDate(
    taskIds: string[],
    targetDate: string,
    fromDate: string,
  ) {
    if (taskIds.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const id of taskIds) {
        await moveTaskDate(id, targetDate, {
          fromDate,
          viewDate: targetDate,
        });
      }
      setViewDate(targetDate);
      setMoveMode(false);
      setSelectedMoveIds(new Set());
      setDragTaskId(null);
      setDropHoverDate(null);
      await refreshTasks();
      setMoveToast(
        `${taskIds.length}개 → ${formatKoreanDateShort(targetDate)}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "날짜 이동 실패");
    } finally {
      setBusy(false);
    }
  }

  function handlePrepDrop(targetDate: string) {
    const ids =
      moveMode && selectedMoveIds.size > 0
        ? Array.from(selectedMoveIds)
        : dragTaskId
          ? [dragTaskId]
          : [];
    if (ids.length === 0) return;
    void moveTasksToDate(ids, targetDate, viewDate);
  }

  function toggleMoveSelect(taskId: string) {
    setSelectedMoveIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  function pickPrepOrMove(dateKey: string) {
    if (
      FEATURE_EXAM_TAB_V2 &&
      moveMode &&
      selectedMoveIds.size > 0
    ) {
      void moveTasksToDate(Array.from(selectedMoveIds), dateKey, viewDate);
      return;
    }
    setViewDate(dateKey);
  }

  const showProgramPicker = bundle.programs.length > 1;

  const showBoardSub =
    desktopLayout && FEATURE_EXAM_TAB_V2 && examSubTab === "board";
  const showMemoSub =
    desktopLayout && FEATURE_EXAM_TAB_V2 && examSubTab === "memo";
  const showRunbookSub =
    desktopLayout && FEATURE_EXAM_TAB_V2 && examSubTab === "runbook";
  const showTodaySub =
    examSubTab === "today" || !FEATURE_EXAM_TAB_V2 || !desktopLayout;

  const examDayChecklist: ExamDayChecklistItem[] =
    programId && bundle
      ? (bundle.programs.find((p) => p.id === programId)?.examDayChecklist ?? [])
      : [];

  const dateNavRow = (
    <div className="flex items-center gap-1 overflow-hidden">
      <button
        type="button"
        onClick={() => setViewDate((d) => shiftDateKey(d, -1))}
        className="grid size-8 shrink-0 place-items-center rounded-full text-[#6B7684] transition-colors hover:bg-[var(--totd-border)] hover:text-[var(--totd-accent)]"
        aria-label="이전 날"
      >
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => setViewDate(today)}
        className="app-no-drag min-w-0 truncate rounded-md px-2 py-1 text-left text-[13px] font-medium text-[#4E5968] transition-colors hover:bg-[var(--totd-soft)] hover:text-[var(--totd-accent)]"
      >
        {formatKoreanDateShort(viewDate)}
      </button>
      <button
        type="button"
        onClick={() => setViewDate((d) => shiftDateKey(d, 1))}
        className="grid size-8 shrink-0 place-items-center rounded-full text-[#6B7684] transition-colors hover:bg-[var(--totd-border)] hover:text-[var(--totd-accent)]"
        aria-label="다음 날"
      >
        <ChevronRight className="size-4" />
      </button>
      {viewDate !== today ? (
        <button
          type="button"
          className="inline-flex min-h-8 shrink-0 items-center rounded-full bg-[var(--totd-soft)] px-3 py-1 text-[12px] font-semibold whitespace-nowrap text-[var(--totd-accent)]"
          onClick={() => setViewDate(today)}
        >
          오늘로
        </button>
      ) : null}
    </div>
  );

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1",
        desktopLayout
          ? "flex-row overflow-hidden"
          : "flex-col overflow-y-auto overscroll-contain",
      )}
    >
      {desktopLayout && leftCollapsed ? (
        /* PC: 접힌 좌측 패널 — 64px 아이콘 레일 (대메뉴 사이드바와 같은 결)
           맨 위 » 로 펼치고, 아래 아이콘 버튼으로 메모장·보드·런북을 1클릭 전환 */
        <div
          aria-label="시험일 왼쪽 메뉴 (접힘)"
          className="flex w-[64px] shrink-0 flex-col items-center gap-1 bg-[var(--totd-gray-50)] px-2 py-3 transition-[width] duration-200 ease-out"
        >
          <button
            type="button"
            onClick={() => setLeftCollapsedPersisted(false)}
            aria-expanded={false}
            aria-label="메뉴 펼치기"
            title="메뉴 펼치기"
            className="grid size-8 min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-[var(--totd-muted)] transition-colors hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]"
          >
            <ChevronsRight className="size-4" />
          </button>
          <div
            role="tablist"
            aria-label="시험일 하위 메뉴"
            className="mt-2 flex w-full flex-col items-center gap-1"
          >
            {EXAM_RAIL_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = examSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setExamSubTab(tab.id)}
                  aria-label={tab.label}
                  title={tab.label}
                  className={cn(
                    "grid size-10 min-h-10 min-w-10 shrink-0 place-items-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--totd-accent)]/40",
                    active
                      ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]"
                      : "text-[var(--totd-muted)] hover:bg-[var(--totd-hover)] hover:text-[var(--foreground)]",
                  )}
                >
                  <Icon
                    className="size-[18px]"
                    strokeWidth={active ? 2 : 1.75}
                  />
                </button>
              );
            })}
          </div>
        </div>
      ) : (
      <div
        className={cn(
          desktopLayout
            ? "flex w-[min(300px,30vw)] min-w-[260px] shrink-0 flex-col gap-3 overflow-y-auto bg-[var(--totd-gray-50)] px-4 py-3"
            : "shrink-0 px-3 pt-1 pb-2",
        )}
      >
        {/* 상단 헤더 — 높이 고정(min-h-9)으로 탭 전환 시 점프 없음 */}
        <div
          className={cn(
            "relative flex min-h-9 shrink-0 items-center",
            desktopLayout ? "justify-between gap-2 px-0" : "justify-center px-10",
          )}
        >
          {showProgramPicker ? (
            <select
              value={programId ?? ""}
              onChange={(e) => {
                const pid = e.target.value;
                setProgramId(pid);
                if (bundle) syncFromBundle(bundle, pid);
                setOccurrence(
                  pickDefaultExamOccurrence(
                    occurrenceMap[pid] ?? [],
                    todayKeyKst(),
                  ),
                );
                setSelectedTplId(null);
              }}
              className="min-w-0 max-w-full rounded-xl bg-[var(--totd-border)] px-3 py-2 text-center text-[15px] font-semibold tracking-tight text-[#191F28]"
            >
              {bundle.programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="min-w-0 truncate text-center text-[15px] font-semibold tracking-tight text-[#191F28]">
              {program?.name ?? "지텔프"}
            </p>
          )}
          <div
            className={cn(
              "flex shrink-0 items-center gap-1",
              !desktopLayout && "absolute right-0",
            )}
          >
            {desktopLayout ? (
              <button
                type="button"
                onClick={() => setLeftCollapsedPersisted(true)}
                aria-expanded={true}
                aria-label="시험일 왼쪽 패널 접기"
                title="왼쪽 패널 접기"
                className="grid size-9 shrink-0 place-items-center rounded-xl text-[#6B7684] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)]"
              >
                <PanelLeftClose className="size-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setScreen("settings")}
              className="grid size-9 shrink-0 place-items-center rounded-xl text-[#6B7684] transition-colors hover:bg-[var(--totd-gray-100)] hover:text-[var(--totd-accent)]"
              aria-label="시험 설정"
              title="시험 설정"
            >
              <Settings2 className="size-4" />
            </button>
          </div>
        </div>

        {/* D-day 자리 — 보드처럼 문구가 없을 때도 같은 높이(min-h-8)로 자리를 지켜 탭 전환 점프 0px */}
        {desktopLayout ? (
          <p className="flex min-h-8 shrink-0 items-center text-[17px] leading-none font-semibold tracking-tight text-[#191F28] tabular-nums">
            {occurrence && examSubTab !== "board"
              ? dDayLabel(occurrence, viewDate)
              : "\u00A0"}
          </p>
        ) : null}

        {FEATURE_EXAM_TAB_V2 ? (
          <div
            className={cn(
              "mb-2 flex min-h-[34px] shrink-0 gap-1 rounded-xl bg-[var(--totd-border)] p-1",
              desktopLayout ? "w-full" : "mx-auto max-w-[220px]",
            )}
          >
            {desktopLayout ? (
              <>
                <button
                  type="button"
                  onClick={() => setExamSubTab("memo")}
                  className={cn(
                    "min-h-8 flex-1 rounded-lg py-2 text-[12px] font-semibold",
                    examSubTab === "memo"
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#6B7684]",
                  )}
                >
                  메모장
                </button>
                <button
                  type="button"
                  onClick={() => setExamSubTab("board")}
                  className={cn(
                    "min-h-8 flex-1 rounded-lg py-2 text-[12px] font-semibold",
                    examSubTab === "board"
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#6B7684]",
                  )}
                >
                  보드
                </button>
                <button
                  type="button"
                  onClick={() => setExamSubTab("runbook")}
                  className={cn(
                    "min-h-8 flex-1 rounded-lg py-2 text-[12px] font-semibold",
                    examSubTab === "runbook"
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#6B7684]",
                  )}
                >
                  런북
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setExamSubTab("today")}
                  className={cn(
                    "min-h-8 flex-1 rounded-lg py-2 text-[12px] font-semibold",
                    examSubTab === "today"
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#6B7684]",
                  )}
                >
                  오늘
                </button>
                <button
                  type="button"
                  onClick={() => setExamSubTab("flow")}
                  className={cn(
                    "min-h-8 flex-1 rounded-lg py-2 text-[12px] font-semibold",
                    examSubTab === "flow"
                      ? "bg-white text-[#191F28] shadow-sm"
                      : "text-[#6B7684]",
                  )}
                >
                  흐름
                </button>
              </>
            )}
          </div>
        ) : null}

        <OccurrenceArrowNav
          dates={datesForProgram}
          value={occurrence}
          onChange={setOccurrence}
        />

        {desktopLayout && occurrence && showMemoSub ? (
          <div className="mt-3 shrink-0">
            <ExamPrepDateCalendar
              occurrenceDate={occurrence}
              viewDate={viewDate}
              datesWithTasks={datesWithTasks}
              onPickDate={setViewDate}
            />
          </div>
        ) : null}

        {occurrence && !desktopLayout ? (
          <p className="mb-1 text-center text-[12px] font-medium text-[#6B7684]">
            이 회차 배정·조회 {formatExamPrepWindowSlashed(occurrence)}
          </p>
        ) : null}

        {showTodaySub && occurrence && !desktopLayout ? (
          <div className="mb-2 mt-1">
            <ExamPrepStrip
              occurrenceDate={occurrence}
              viewDate={viewDate}
              datesWithTasks={datesWithTasks}
              onPickDate={pickPrepOrMove}
              dropEnabled={
                FEATURE_EXAM_TAB_V2 &&
                (Boolean(dragTaskId) ||
                  (moveMode && selectedMoveIds.size > 0))
              }
              dropHighlightDate={dropHoverDate}
              onDragHoverDate={setDropHoverDate}
              onDropOnDate={handlePrepDrop}
            />
          </div>
        ) : null}

        {desktopLayout &&
        occurrence &&
        (examSubTab === "today" || examSubTab === "memo") ? (
          <button
            type="button"
            disabled={busy || !programId}
            onClick={() => void handleSync()}
            className="flex min-h-8 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-white py-2 text-[12px] font-medium text-[#4E5968] transition-colors hover:bg-[var(--totd-soft)] hover:text-[var(--totd-accent)] disabled:cursor-default"
          >
            <RefreshCw className={cn("size-4", busy && "animate-spin")} />
            이 회차 할 일 가져오기
          </button>
        ) : null}

        {!desktopLayout && showTodaySub ? (
          <>
            {dateNavRow}
            {moveToast ? (
              <p className="mt-2 rounded-xl bg-[var(--totd-soft)] px-3 py-2 text-center text-[12px] font-semibold text-[var(--totd-accent)]">
                {moveToast}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
      )}

      <div
        className={cn(
          "min-h-0 flex-1",
          desktopLayout ? "flex flex-col px-4 py-3" : "pb-4",
        )}
      >
        {/* Apple HIG 1줄 요약 — 메모장·보드·런북 공통 헤더, 높이 고정(h-8)으로 탭 전환 점프 0 */}
        {desktopLayout && occurrence ? (
          <div className="mb-2 flex h-8 shrink-0 items-center justify-between gap-3">
            <p className="min-w-0 truncate text-[12px] leading-none text-[#6E6E73] tabular-nums dark:text-[#A3AEB9]">
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F2F4F6]">
                {formatKoreanDateShort(occurrence)} 시험
              </span>
              <span className="mx-1">·</span>
              <span className="font-medium">
                {dDayLabel(occurrence, today)}
              </span>
            </p>
            {runbookSummary && runbookSummary.total > 0 ? (
              <p className="shrink-0 text-[12px] leading-none font-medium text-[#6E6E73] tabular-nums dark:text-[#A3AEB9]">
                런북{" "}
                <span className="font-semibold text-[#1D1D1F] dark:text-[#F2F4F6]">
                  {runbookSummary.done}/{runbookSummary.total}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}

        <div
          className={cn(
            desktopLayout && "flex min-h-0 flex-1 flex-col overflow-y-auto",
          )}
        >
        {desktopLayout && showTodaySub ? (
          <div className="mb-3 shrink-0 space-y-2">
            {dateNavRow}
            {moveToast ? (
              <p className="rounded-lg bg-[var(--totd-gray-100)] px-3 py-2 text-center text-[12px] font-medium text-[#4E5968]">
                {moveToast}
              </p>
            ) : null}
            <p className="text-[12px] font-medium text-[#6B7684]">
              {dayTasks.length > 0
                ? `${formatKoreanDateShort(viewDate)} 업무 ${dayTasks.length}개`
                : `${formatKoreanDateShort(viewDate)} — 등록된 시험 업무 없음`}
            </p>
          </div>
        ) : null}

        {FEATURE_EXAM_TAB_V2 && examSubTab === "flow" && occurrence ? (
          <ExamFlowTimeline
            occurrenceDate={occurrence}
            tasks={tasks}
            viewDate={viewDate}
            onPickDate={setViewDate}
            onOpenTodayTab={() => setExamSubTab("today")}
          />
        ) : showRunbookSub && programId && occurrence ? (
          <ExamRunbookView
            key={`${programId}:${occurrence}`}
            programId={programId}
            occurrenceDate={occurrence}
            setError={setError}
            onProgress={handleRunbookProgress}
          />
        ) : showMemoSub && occurrence ? (
          <ExamMemoPadView
            tasks={tasks}
            viewDate={viewDate}
            occurrenceDate={occurrence}
            chipNameById={chipNameById}
            busy={busy}
            onRefresh={refreshTasks}
            onOpenSettings={() => setScreen("settings")}
          />
        ) : showBoardSub && occurrence ? (
          <ExamWeekdayBoard
            occurrenceDate={occurrence}
            viewDate={viewDate}
            tasks={tasks}
            onPickDate={(dateKey) => {
              setViewDate(dateKey);
              setExamSubTab(desktopLayout ? "memo" : "today");
            }}
            onOpenExamDayChecklist={() => setChecklistOpen(true)}
          />
        ) : (
          <div className={cn(!desktopLayout && "px-3")}>
            <ExamDailyTaskList
              tasks={dayTasks}
              viewDate={viewDate}
              statusChips={chipsB.map((c) => ({ id: c.id, name: c.name }))}
              chipNameById={chipNameById}
              busy={busy}
              onRefresh={() => void refreshTasks()}
              onOpenSettings={() => setScreen("settings")}
              dragMoveEnabled={FEATURE_EXAM_TAB_V2}
              onDragTask={setDragTaskId}
              moveMode={moveMode}
              onMoveModeChange={(on) => {
                setMoveMode(on);
                if (!on) setSelectedMoveIds(new Set());
              }}
              selectedMoveIds={selectedMoveIds}
              onToggleMoveSelect={toggleMoveSelect}
              prepDateKeys={prepDateKeys}
              denseGrid={desktopLayout}
            />
          </div>
        )}
        </div>
      </div>

      {programId && occurrence ? (
        <ExamDayChecklistPanel
          open={checklistOpen}
          onClose={() => setChecklistOpen(false)}
          programId={programId}
          occurrence={occurrence}
          items={examDayChecklist}
          onSaved={(next) => {
            setBundle((prev) =>
              prev
                ? {
                    ...prev,
                    programs: prev.programs.map((p) =>
                      p.id === programId
                        ? { ...p, examDayChecklist: next }
                        : p,
                    ),
                  }
                : prev,
            );
          }}
          setError={setError}
        />
      ) : null}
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

