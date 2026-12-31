"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Cat,
  ChevronDown,
  Download,
  GraduationCap,
  ImagePlus,
  ListChecks,
  LogOut,
  Monitor,
  Moon,
  Pin,
  Plus,
  RotateCcw,
  Shield,
  Sun,
  Trash2,
  User,
} from "lucide-react";
import { AdminPanel } from "@/components/admin-panel";
import { AutoTaskLabelSettings } from "@/components/auto-task-label-settings";
import { BackupSettingsSection } from "@/components/backup-settings-section";
import { SettingsQuickTasks } from "@/components/settings-quick-tasks";
import { ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CHEERS } from "@/lib/cheers";
import {
  deleteExamProgramApi,
  fetchExamOverview,
  fetchLeaveBalance,
  applyTaskLabelColorTheme,
  deleteTaskLabelColorTheme,
  fetchTaskLabelsWithThemes,
  saveLeaveBalance,
  saveTaskLabelColorTheme,
  saveTaskLabels,
  type TaskLabelColorThemeDto,
  type TaskLabelDto,
} from "@/lib/client-api";
import { notifyTaskLabelsUpdated } from "@/lib/task-label-colors";
import {
  getDesktopAutoLaunch,
  hasDesktopNativeControls,
  isTotdDesktop,
  notifyDesktopAlwaysOnTop,
  notifyDesktopMinimizeToTray,
  setDesktopAutoLaunch,
} from "@/lib/popup";
import {
  addRoutine,
  loadRoutines,
  removeRoutine,
  resetDefaultRoutines,
  ROUTINES_EVENT,
  type DailyRoutine,
  type RoutinePhase,
} from "@/lib/routines";
import { todayKeyKst } from "@/lib/time";
import {
  addCheerToLibrary,
  CHEER_LIBRARY_EVENT,
  getCachedCheerPool,
  libraryCounts,
  refreshCheerPoolCache,
  removeCheerFromLibrary,
  restoreBuiltinCheers,
  type LibraryCheer,
} from "@/lib/cheer-library";
import {
  getTheme,
  isAlwaysOnTopEnabled,
  isMinimizeToTrayEnabled,
  isWorkRemindersEnabled,
  setAlwaysOnTopEnabled,
  setMinimizeToTrayEnabled,
  setTheme,
  setWorkRemindersEnabled,
  type ThemeMode,
} from "@/lib/settings";
import {
  DEFAULT_WORK_SHIFT_COLORS,
  getWorkShiftColors,
  normalizeHexColor,
  resetWorkShiftColors,
  setWorkShiftColors,
  WORK_SHIFT_COLOR_LABEL,
  WORK_SHIFT_COLOR_ORDER,
  WORK_SHIFT_COLORS_EVENT,
  type WorkShiftColors,
} from "@/lib/work-shift-colors";
import { TRIGGER_TEST_REMINDER_EVENT } from "@/components/work-reminders";
import type { DayLog } from "@/lib/types";
import { cn } from "@/lib/utils";

const LABEL_COLORS = [
  "#3182F6",
  "#0B9B6B",
  "#D97706",
  "#E84B8A",
  "#6E44FF",
  "#0B8FB8",
  "#F04452",
  "#8B95A1",
] as const;

type Props = {
  day: DayLog | null;
  onDayChange: (next: DayLog) => void;
  setError: (message: string | null) => void;
};

export function SettingsPanel({ day, onDayChange, setError }: Props) {
  const [theme, setThemeState] = useState<ThemeMode>("light");
  const [reminders, setReminders] = useState(true);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">(
    "default",
  );
  const [cheers, setCheers] = useState<LibraryCheer[]>([]);
  const [counts, setCounts] = useState({ active: 0, removedBuiltin: 0, custom: 0 });
  const [busy, setBusy] = useState(false);
  const [addKind, setAddKind] = useState<"person" | "other">("person");
  const [accountName, setAccountName] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [adminOpen, setAdminOpen] = useState(false);
  const [routinesOpen, setRoutinesOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [examOpen, setExamOpen] = useState(false);
  const [examPrograms, setExamPrograms] = useState<
    { id: string; name: string }[]
  >([]);
  const [examDeleteId, setExamDeleteId] = useState<string | null>(null);
  const [taskLabels, setTaskLabels] = useState<TaskLabelDto[]>([]);
  const [labelThemes, setLabelThemes] = useState<TaskLabelColorThemeDto[]>([]);
  const [themeNameDraft, setThemeNameDraft] = useState("");
  const [labelsSaved, setLabelsSaved] = useState(false);
  const [shiftColorsOpen, setShiftColorsOpen] = useState(false);
  const [shiftColorDraft, setShiftColorDraft] = useState<WorkShiftColors>(() =>
    getWorkShiftColors(),
  );
  const [shiftColorsSaved, setShiftColorsSaved] = useState(true);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [cheersOpen, setCheersOpen] = useState(false);
  const [routines, setRoutines] = useState<DailyRoutine[]>([]);
  const [routineLabel, setRoutineLabel] = useState("");
  const [routinePhase, setRoutinePhase] = useState<RoutinePhase>("clock_in");
  const [alwaysOnTop, setAlwaysOnTopState] = useState(false);
  const [minimizeToTray, setMinimizeToTrayState] = useState(true);
  const [autoLaunch, setAutoLaunchState] = useState(false);
  const [desktopNative, setDesktopNative] = useState(false);
  const [annualBalance, setAnnualBalance] = useState("0");
  const [subFull, setSubFull] = useState("0");
  const [subHalf, setSubHalf] = useState("0");
  const [subQuarter, setSubQuarter] = useState("0");
  const [leaveSaved, setLeaveSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function reloadCheers() {
    const pool = await refreshCheerPoolCache();
    const builtinIds = new Set(CHEERS.map((c) => c.id));
    setCheers(
      pool.map((c) => ({
        ...c,
        builtin: builtinIds.has(c.id),
      })),
    );
    setCounts(libraryCounts());
  }

  useEffect(() => {
    setThemeState(getTheme());
    setReminders(isWorkRemindersEnabled());
    setRoutines(loadRoutines());
    setAlwaysOnTopState(isAlwaysOnTopEnabled());
    setMinimizeToTrayState(isMinimizeToTrayEnabled());
    const native = hasDesktopNativeControls();
    setDesktopNative(native);
    if (native) {
      void getDesktopAutoLaunch().then((v) => {
        if (v !== null) setAutoLaunchState(v);
      });
    }
    const onRt = () => setRoutines(loadRoutines());
    window.addEventListener(ROUTINES_EVENT, onRt);
    const onShiftColors = () => setShiftColorDraft(getWorkShiftColors());
    window.addEventListener(WORK_SHIFT_COLORS_EVENT, onShiftColors);
    if (typeof Notification === "undefined") setNotifPerm("unsupported");
    else setNotifPerm(Notification.permission);
    void fetchTaskLabelsWithThemes()
      .then(({ labels, themes }) => {
        setTaskLabels(labels);
        setLabelThemes(themes);
      })
      .catch(() => {
        setTaskLabels([]);
        setLabelThemes([]);
      });
    void fetch("/api/auth/me")
      .then((r) => r.json())
      .then(
        (data: {
          authenticated?: boolean;
          name?: string;
          provider?: string;
          isAdmin?: boolean;
          unreadAlerts?: number;
        }) => {
          if (data.authenticated && data.provider === "account") {
            setAccountName(data.name ?? "계정");
            setIsAdmin(Boolean(data.isAdmin));
            setUnreadAlerts(Number(data.unreadAlerts ?? 0));
            if (data.isAdmin && Number(data.unreadAlerts ?? 0) > 0) {
              setAdminOpen(true);
            }
          }
        },
      )
      .catch(() => undefined);

    const today = todayKeyKst();
    const monthFrom = `${today.slice(0, 7)}-01`;
    void fetchLeaveBalance(monthFrom, today)
      .then((data) => {
        setAnnualBalance(String(data.settings.annualBalance));
        setSubFull(String(data.settings.sub.full));
        setSubHalf(String(data.settings.sub.half));
        setSubQuarter(String(data.settings.sub.quarter));
      })
      .catch(() => undefined);

    let cancelled = false;
    void reloadCheers()
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        if (cancelled) return;
      });

    const onLib = () => {
      if (cancelled) return;
      const pool = getCachedCheerPool();
      if (!pool) {
        void reloadCheers().catch(() => undefined);
        return;
      }
      const builtinIds = new Set(CHEERS.map((c) => c.id));
      setCheers(
        pool.map((c) => ({
          ...c,
          builtin: builtinIds.has(c.id),
        })),
      );
      setCounts(libraryCounts());
    };
    window.addEventListener(CHEER_LIBRARY_EVENT, onLib);
    return () => {
      cancelled = true;
      window.removeEventListener(CHEER_LIBRARY_EVENT, onLib);
      window.removeEventListener(ROUTINES_EVENT, onRt);
      window.removeEventListener(WORK_SHIFT_COLORS_EVENT, onShiftColors);
    };
  }, []);

  useEffect(() => {
    if (!examOpen) return;
    void fetchExamOverview()
      .then((data) =>
        setExamPrograms(
          data.bundle.programs.map((p) => ({ id: p.id, name: p.name })),
        ),
      )
      .catch(() => setExamPrograms([]));
  }, [examOpen]);

  async function onDeleteExamProgram(id: string, name: string) {
    if (
      !window.confirm(
        `「${name}」 시험 프로그램과 연결된 설정·할 일 템플릿을 모두 지울까요?\n\n되돌릴 수 없습니다.`,
      )
    ) {
      setExamDeleteId(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteExamProgramApi(id);
      setExamDeleteId(null);
      const data = await fetchExamOverview();
      setExamPrograms(
        data.bundle.programs.map((p) => ({ id: p.id, name: p.name })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "시험 프로그램 삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  function onTheme(mode: ThemeMode) {
    setTheme(mode);
    setThemeState(mode);
  }

  async function onRemove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await removeCheerFromLibrary(id);
      await reloadCheers();
    } catch (e) {
      setError(e instanceof Error ? e.message : "삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onAddFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) continue;
        await addCheerToLibrary(file, addKind);
      }
      await reloadCheers();
    } catch (e) {
      setError(e instanceof Error ? e.message : "추가 실패");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onRestoreBuiltins() {
    setBusy(true);
    try {
      await restoreBuiltinCheers();
      await reloadCheers();
    } finally {
      setBusy(false);
    }
  }

  async function enableNotifications() {
    if (typeof Notification === "undefined") return;
    const next = await Notification.requestPermission();
    setNotifPerm(next);
  }

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  async function onSaveLeaveSettings() {
    setBusy(true);
    setLeaveSaved(false);
    setError(null);
    try {
      await saveLeaveBalance({
        annualBalance: Number(annualBalance) || 0,
        sub: {
          full: Number(subFull) || 0,
          half: Number(subHalf) || 0,
          quarter: Number(subQuarter) || 0,
        },
      });
      setLeaveSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "연차 설정 저장 실패");
    } finally {
      setBusy(false);
    }
  }

  function onSaveShiftColors() {
    setError(null);
    const next = { ...DEFAULT_WORK_SHIFT_COLORS };
    for (const key of WORK_SHIFT_COLOR_ORDER) {
      const hex = normalizeHexColor(shiftColorDraft[key]);
      if (!hex) {
        setError(
          `${WORK_SHIFT_COLOR_LABEL[key]} 색은 #RRGGBB 형식이어야 해요. 예: #3DDC97`,
        );
        return;
      }
      next[key] = hex;
    }
    setWorkShiftColors(next);
    setShiftColorDraft(next);
    setShiftColorsSaved(true);
  }

  function onResetShiftColors() {
    resetWorkShiftColors();
    setShiftColorDraft({ ...DEFAULT_WORK_SHIFT_COLORS });
    setShiftColorsSaved(true);
    setError(null);
  }

  async function onSaveTaskLabels() {
    setBusy(true);
    setLabelsSaved(false);
    setError(null);
    try {
      const normalized = taskLabels.map((l) => {
        const hex = normalizeHexColor(l.color);
        if (!hex) {
          throw new Error(
            `「${l.name || "카테고리"}」 색은 #RRGGBB 형식이어야 해요.`,
          );
        }
        return { id: l.id, name: l.name, color: hex };
      });
      const saved = await saveTaskLabels(normalized);
      setTaskLabels(saved);
      setLabelsSaved(true);
      notifyTaskLabelsUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "카테고리 저장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveLabelTheme() {
    const name = themeNameDraft.trim();
    if (!name) {
      setError("테마 이름을 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const themes = await saveTaskLabelColorTheme(
        name,
        taskLabels.map((l) => ({
          name: l.name,
          color: normalizeHexColor(l.color) ?? l.color,
        })),
      );
      setLabelThemes(themes);
      setThemeNameDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "테마 저장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onApplyLabelTheme(themeId: string) {
    setBusy(true);
    setError(null);
    try {
      const { labels, themes } = await applyTaskLabelColorTheme(themeId);
      setTaskLabels(labels);
      setLabelThemes(themes);
      setLabelsSaved(true);
      notifyTaskLabelsUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "테마 적용 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onDeleteLabelTheme(themeId: string) {
    setBusy(true);
    setError(null);
    try {
      const themes = await deleteTaskLabelColorTheme(themeId);
      setLabelThemes(themes);
    } catch (e) {
      setError(e instanceof Error ? e.message : "테마 삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
      {accountName ? (
        <section className="mt-1">
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            계정
          </h2>
          <p className="mt-2 text-[13px] font-semibold text-[#191F28]">
            {accountName}
          </p>
          <Button
            type="button"
            disabled={busy}
            className="mt-2 h-10 w-full gap-2 rounded-xl bg-[var(--totd-gray-100)] text-[13px] font-semibold text-[#4E5968] hover:bg-[var(--totd-border)]"
            onClick={() => void logout()}
          >
            <LogOut className="size-3.5" />
            로그아웃
          </Button>
        </section>
      ) : null}

      {isAdmin ? (
        <section className="mt-6">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 text-left"
            onClick={() => setAdminOpen((v) => !v)}
          >
            <h2 className="flex items-center gap-1.5 text-[13px] font-bold tracking-wide text-[#8B95A1]">
              <Shield className="size-3.5" />
              관리자
              {unreadAlerts > 0 ? (
                <span className="rounded-full bg-[#F04452] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unreadAlerts}
                </span>
              ) : null}
            </h2>
            <ChevronDown
              className={cn(
                "size-4 text-[#B0B8C1] transition-transform",
                adminOpen && "rotate-180",
              )}
            />
          </button>
          {adminOpen ? (
            <div className="mt-3">
              <AdminPanel setError={setError} />
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
          화면
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onTheme("light")}
            className={cn(
              "flex items-center justify-center gap-2 rounded-2xl px-3 py-3 text-[13px] font-semibold transition-colors",
              theme === "light"
                ? "bg-[var(--totd-accent)] text-white"
                : "bg-[var(--totd-gray-100)] text-[#4E5968]",
            )}
          >
            <Sun className="size-4" />
            일반
          </button>
          <button
            type="button"
            onClick={() => onTheme("dark")}
            className={cn(
              "flex items-center justify-center gap-2 rounded-2xl px-3 py-3 text-[13px] font-semibold transition-colors",
              theme === "dark"
                ? "bg-[var(--totd-accent)] text-white"
                : "bg-[var(--totd-gray-100)] text-[#4E5968]",
            )}
          >
            <Moon className="size-4" />
            나이트
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 px-1">
          <span className="text-[12px] font-medium text-[#8B95A1]">테마 색상</span>
          <ThemePicker />
        </div>
        <Link
          href="/desktop"
          className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--totd-gray-100)] text-[13px] font-semibold text-[#4E5968] transition-colors hover:bg-[var(--totd-border)]"
        >
          <Monitor className="size-4" />
          PC 뷰로 열기
        </Link>
      </section>

      <AutoTaskLabelSettings taskLabels={taskLabels} setError={setError} />

      <SettingsQuickTasks
        day={day}
        onDayChange={onDayChange}
        setError={setError}
      />

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setRoutinesOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={routinesOpen}
        >
          <h2 className="flex items-center gap-1.5 text-[13px] font-bold tracking-wide text-[#8B95A1]">
            <ListChecks className="size-3.5" />
            출퇴근 반복 루틴
            <span className="text-[11px] font-semibold text-[#B0B8C1]">
              {routines.length}
            </span>
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              routinesOpen && "rotate-180",
            )}
          />
        </button>
        {routinesOpen ? (
          <div className="mt-3 space-y-2.5">
            <p className="text-[12px] leading-snug text-[#8B95A1]">
              매일 오늘 탭 상단에 표시돼요.{" "}
              <strong className="font-semibold text-[var(--totd-accent)]">출근</strong>{" "}
              루틴은 출근 5분 후 미완료 시 푸시·팝업 알림이 뜨고,{" "}
              <strong className="font-semibold text-[var(--totd-blue-press)]">퇴근</strong>{" "}
              루틴은 퇴근 버튼 클릭 시 미완료 항목을 알려줘요.
            </p>
            <form
              className="space-y-1.5 rounded-2xl bg-[var(--totd-gray-50)] p-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!routineLabel.trim()) return;
                setRoutines(
                  addRoutine({
                    label: routineLabel.trim(),
                    phase: routinePhase,
                  }),
                );
                setRoutineLabel("");
              }}
            >
              <Input
                value={routineLabel}
                onChange={(e) => setRoutineLabel(e.target.value)}
                placeholder="루틴 이름 (예: 메일 확인)"
                className="h-9 rounded-xl border-0 bg-white px-2.5 text-[12px] shadow-none"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRoutinePhase("clock_in")}
                  className={cn(
                    "h-8 rounded-full px-2.5 text-[11px] font-bold transition-colors",
                    routinePhase === "clock_in"
                      ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]"
                      : "bg-white text-[#8B95A1]",
                  )}
                >
                  출근 (5분 후)
                </button>
                <button
                  type="button"
                  onClick={() => setRoutinePhase("clock_out")}
                  className={cn(
                    "h-8 rounded-full px-2.5 text-[11px] font-bold transition-colors",
                    routinePhase === "clock_out"
                      ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
                      : "bg-white text-[#8B95A1]",
                  )}
                >
                  퇴근 시
                </button>
                <Button
                  type="submit"
                  size="sm"
                  className="ml-auto h-8 gap-1 rounded-xl bg-[var(--totd-accent)] px-3 text-[11px] font-bold text-white hover:bg-[var(--totd-blue-press)]"
                >
                  <Plus className="size-3.5" />
                  추가
                </Button>
              </div>
            </form>

            <ul className="space-y-1.5">
              {routines.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--totd-gray-50)] px-3 py-2 text-[12px]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                        item.phase === "clock_in"
                          ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]"
                          : "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]",
                      )}
                    >
                      {item.phase === "clock_in" ? "출근 · 5분" : "퇴근"}
                    </span>
                    <span className="truncate font-semibold text-[#191F28]">
                      {item.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoutines(removeRoutine(item.id))}
                    className="grid size-6 shrink-0 place-items-center rounded-lg text-[#B0B8C1] hover:bg-white hover:text-[#F04452]"
                    aria-label={`${item.label} 삭제`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setRoutines(resetDefaultRoutines())}
                className="flex items-center gap-1 text-[11px] font-semibold text-[#8B95A1] hover:text-[var(--totd-accent)]"
              >
                <RotateCcw className="size-3" />
                기본 루틴 복원
              </button>
            </div>
          </div>
        ) : null}
      </section>


      <section className="mt-6">
        <button
          type="button"
          onClick={() => setDesktopOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={desktopOpen}
        >
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            데스크톱 설정
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              desktopOpen && "rotate-180",
            )}
          />
        </button>
        {desktopOpen ? (
          <div className="mt-3 space-y-2.5">
            {isTotdDesktop() ? (
              <div className="space-y-1.5 rounded-2xl bg-[var(--totd-gray-50)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-bold text-[#191F28]">
                      항상 위 고정 (Pin)
                    </p>
                    <p className="text-[11px] text-[#8B95A1]">
                      다른 창 위에 Totd 팝업을 항상 띄워둡니다
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !alwaysOnTop;
                      setAlwaysOnTopEnabled(next);
                      setAlwaysOnTopState(next);
                      notifyDesktopAlwaysOnTop(next);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                      alwaysOnTop
                        ? "bg-[var(--totd-accent)] text-white"
                        : "bg-white text-[#8B95A1]",
                    )}
                  >
                    <Pin className="size-3" />
                    {alwaysOnTop ? "켜짐" : "꺼짐"}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--totd-border)]/60 pt-2">
                  <div>
                    <p className="text-[12px] font-bold text-[#191F28]">
                      트레이에서 알림 유지
                    </p>
                    <p className="text-[11px] text-[#8B95A1]">
                      X로 닫아도 백그라운드에서 10분·5분 알림을 보냅니다
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !minimizeToTray;
                      setMinimizeToTrayEnabled(next);
                      setMinimizeToTrayState(next);
                      notifyDesktopMinimizeToTray(next);
                    }}
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                      minimizeToTray
                        ? "bg-[var(--totd-accent)] text-white"
                        : "bg-white text-[#8B95A1]",
                    )}
                  >
                    {minimizeToTray ? "켜짐" : "꺼짐"}
                  </button>
                </div>

                {desktopNative ? (
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--totd-border)]/60 pt-2">
                    <div>
                      <p className="text-[12px] font-bold text-[#191F28]">
                        부팅 시 자동 실행
                      </p>
                      <p className="text-[11px] text-[#8B95A1]">
                        Windows / Mac 로그인 시 자동으로 Totd 실행
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !autoLaunch;
                        setAutoLaunchState(next);
                        void setDesktopAutoLaunch(next).then((res) => {
                          if (res !== null) setAutoLaunchState(res);
                        });
                      }}
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                        autoLaunch
                          ? "bg-[var(--totd-accent)] text-white"
                          : "bg-white text-[#8B95A1]",
                      )}
                    >
                      {autoLaunch ? "켜짐" : "꺼짐"}
                    </button>
                  </div>
                ) : null}

                <p className="border-t border-[var(--totd-border)]/60 pt-2 text-[11px] text-[#8B95A1]">
                  전역 단축키:{" "}
                  <strong className="font-semibold text-[#4E5968]">
                    Ctrl + Shift + Space
                  </strong>{" "}
                  로 어느 화면에서나 Totd를 호출·숨길 수 있어요.
                </p>
              </div>
            ) : null}

            <p className="text-[12px] leading-snug text-[#8B95A1]">
              픽셀 하트 아이콘 · 프레임 없는 팝업 창 · 항상 위/트레이/자동실행/전역단축키(Ctrl+Shift+Space). Windows exe / Mac dmg 모두 같은 키트로 만들 수 있어요.
            </p>
            <a
              href="/downloads/totd-desktop-shell.zip"
              className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--totd-soft)] text-[13px] font-semibold text-[var(--totd-accent)]"
            >
              <Download className="size-3.5" />
              Totd 데스크톱 키트 받기
            </a>
            <p className="mt-1.5 text-[11px] leading-snug text-[#B0B8C1]">
              Win: npm.cmd install → npm.cmd run dist:win →
              release\Totd-0.1.0-portable.exe
            </p>
            <p className="mt-1 text-[11px] leading-snug text-[#B0B8C1]">
              Mac: npm install → npm run dist:mac →
              release/Totd-0.1.0-mac-arm64.dmg (또는 x64)
            </p>
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setLeaveOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={leaveOpen}
        >
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            연차 · 대체휴무 설정
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              leaveOpen && "rotate-180",
            )}
          />
        </button>
        {leaveOpen ? (
          <div className="mt-3">
            <p className="text-[12px] leading-snug text-[#8B95A1]">
              기초 잔여(이월)를 직접 넣어요. 캘린더 사용·적립 계산에 바로
              반영돼요.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-[11px] font-semibold text-[#8B95A1]">
                연차 (일)
                <Input
                  type="number"
                  step="0.25"
                  min="0"
                  value={annualBalance}
                  onChange={(e) => {
                    setAnnualBalance(e.target.value);
                    setLeaveSaved(false);
                  }}
                  className="mt-1 h-10 rounded-xl border-0 bg-[var(--totd-gray-100)] text-[14px] shadow-none"
                />
              </label>
              <label className="text-[11px] font-semibold text-[#8B95A1]">
                대체휴무 (일)
                <Input
                  type="number"
                  step="1"
                  min="0"
                  value={subFull}
                  onChange={(e) => {
                    setSubFull(e.target.value);
                    setLeaveSaved(false);
                  }}
                  className="mt-1 h-10 rounded-xl border-0 bg-[var(--totd-gray-100)] text-[14px] shadow-none"
                />
              </label>
              <label className="text-[11px] font-semibold text-[#8B95A1]">
                대체반차
                <Input
                  type="number"
                  step="1"
                  min="0"
                  value={subHalf}
                  onChange={(e) => {
                    setSubHalf(e.target.value);
                    setLeaveSaved(false);
                  }}
                  className="mt-1 h-10 rounded-xl border-0 bg-[var(--totd-gray-100)] text-[14px] shadow-none"
                />
              </label>
              <label className="text-[11px] font-semibold text-[#8B95A1]">
                대체반반차
                <Input
                  type="number"
                  step="1"
                  min="0"
                  value={subQuarter}
                  onChange={(e) => {
                    setSubQuarter(e.target.value);
                    setLeaveSaved(false);
                  }}
                  className="mt-1 h-10 rounded-xl border-0 bg-[var(--totd-gray-100)] text-[14px] shadow-none"
                />
              </label>
            </div>
            <Button
              type="button"
              disabled={busy}
              className="mt-2 h-10 w-full rounded-xl bg-[#191F28] text-[13px] font-semibold text-white hover:bg-[#333D4B]"
              onClick={() => void onSaveLeaveSettings()}
            >
              {leaveSaved ? "저장됨" : "연차 설정 저장"}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setLabelsOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={labelsOpen}
        >
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            할 일 카테고리
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              labelsOpen && "rotate-180",
            )}
          />
        </button>
        {labelsOpen ? (
          <div className="mt-3 space-y-2">
            <p className="text-[12px] leading-snug text-[#8B95A1]">
              오늘 탭·타임라인에서 쓸 분류 이름과 HEX 색을 정해요.
            </p>
            {taskLabels.map((label, index) => {
              const preview =
                normalizeHexColor(label.color) ?? "#E5E8EB";
              return (
                <div
                  key={label.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--totd-gray-100)] px-2.5 py-2 sm:flex-nowrap"
                >
                  <span
                    className="h-4 w-8 shrink-0 rounded-[4px] ring-1 ring-black/[0.06]"
                    style={{ backgroundColor: preview }}
                    aria-hidden
                  />
                  <Input
                    value={label.name}
                    onChange={(e) => {
                      const name = e.target.value;
                      setTaskLabels((prev) =>
                        prev.map((row, i) =>
                          i === index ? { ...row, name } : row,
                        ),
                      );
                      setLabelsSaved(false);
                    }}
                    className="h-9 min-w-[5.5rem] flex-1 rounded-xl border-0 bg-white text-[13px] shadow-none"
                    placeholder="카테고리 이름"
                  />
                  <Input
                    value={label.color}
                    onChange={(e) => {
                      const color = e.target.value;
                      setTaskLabels((prev) =>
                        prev.map((row, i) =>
                          i === index ? { ...row, color } : row,
                        ),
                      );
                      setLabelsSaved(false);
                    }}
                    className="h-9 w-[6.75rem] shrink-0 rounded-xl border-0 bg-white font-mono text-[12px] shadow-none uppercase sm:w-[7.25rem]"
                    placeholder="#3182F6"
                    aria-label={`${label.name || "카테고리"} 색 코드`}
                    spellCheck={false}
                    autoCapitalize="off"
                  />
                  <input
                    type="color"
                    value={preview.toLowerCase()}
                    onChange={(e) => {
                      const picked = normalizeHexColor(e.target.value);
                      if (!picked) return;
                      setTaskLabels((prev) =>
                        prev.map((row, i) =>
                          i === index ? { ...row, color: picked } : row,
                        ),
                      );
                      setLabelsSaved(false);
                    }}
                    className="size-9 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0"
                    aria-label={`${label.name || "카테고리"} 색 고르기`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setTaskLabels((prev) =>
                        prev.filter((_, i) => i !== index),
                      );
                      setLabelsSaved(false);
                    }}
                    className="shrink-0 text-[#B0B8C1] hover:text-[#F04452]"
                    aria-label="카테고리 삭제"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              );
            })}
            <Button
              type="button"
              variant="ghost"
              disabled={busy || taskLabels.length >= 20}
              className="h-9 w-full rounded-xl text-[12px] font-semibold text-[#4E5968] hover:bg-[var(--totd-gray-100)]"
              onClick={() => {
                setTaskLabels((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    color: LABEL_COLORS[prev.length % LABEL_COLORS.length]!,
                    sortOrder: prev.length,
                  },
                ]);
                setLabelsSaved(false);
              }}
            >
              <Plus className="mr-1 size-3.5" />
              카테고리 추가
            </Button>
            <div className="rounded-xl bg-[var(--totd-gray-50)] px-2.5 py-2.5 ring-1 ring-[var(--totd-border)]">
              <p className="text-[11px] font-bold text-[#8B95A1]">
                색 테마 (프리셋)
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#B0B8C1]">
                지금 카테고리 색 조합을 이름 붙여 저장하고, 나중에 한 번에
                적용해요. 블록 탭 색도 같이 바뀝니다.
              </p>
              <div className="mt-2 flex gap-1.5">
                <Input
                  value={themeNameDraft}
                  onChange={(e) => setThemeNameDraft(e.target.value)}
                  placeholder="예: 파스텔, 야간"
                  className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-white text-[13px] shadow-none"
                />
                <Button
                  type="button"
                  disabled={busy || taskLabels.length === 0}
                  className="h-9 shrink-0 rounded-xl bg-[#4E5968] px-3 text-[12px] font-semibold text-white"
                  onClick={() => void onSaveLabelTheme()}
                >
                  저장
                </Button>
              </div>
              {labelThemes.length === 0 ? (
                <p className="mt-2 text-[11px] text-[#B0B8C1]">
                  저장된 테마가 없어요.
                </p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {labelThemes.map((theme) => (
                    <li
                      key={theme.id}
                      className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 ring-1 ring-[var(--totd-border)]"
                    >
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                        <span className="truncate text-[12px] font-semibold text-[#191F28]">
                          {theme.name}
                        </span>
                        <span className="inline-flex gap-0.5">
                          {theme.colors.slice(0, 6).map((c) => (
                            <span
                              key={`${theme.id}-${c.name}`}
                              className="size-2.5 rounded-full ring-1 ring-black/10"
                              style={{ backgroundColor: c.color }}
                              title={c.name}
                            />
                          ))}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onApplyLabelTheme(theme.id)}
                        className="shrink-0 text-[11px] font-bold text-[var(--totd-accent)]"
                      >
                        적용
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onDeleteLabelTheme(theme.id)}
                        className="shrink-0 text-[#B0B8C1] hover:text-[#F04452]"
                        aria-label={`${theme.name} 테마 삭제`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Button
              type="button"
              disabled={busy}
              className="h-10 w-full rounded-xl bg-[#191F28] text-[13px] font-semibold text-white hover:bg-[#333D4B]"
              onClick={() => void onSaveTaskLabels()}
            >
              {labelsSaved ? "저장됨" : "카테고리 저장"}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => {
            setExamOpen((v) => !v);
            if (examOpen) setExamDeleteId(null);
          }}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={examOpen}
        >
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            시험 프로그램
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              examOpen && "rotate-180",
            )}
          />
        </button>
        {examOpen ? (
          <div className="mt-3 space-y-2">
            <p className="text-[12px] leading-snug text-[#8B95A1]">
              시험일 탭의 업무·회차 설정이에요. 내용은{" "}
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#4E5968]">
                <GraduationCap className="size-3.5" aria-hidden />
                시험일
              </span>{" "}
              탭 설정에서 바꿀 수 있어요.
            </p>
            {examPrograms.length === 0 ? (
              <p className="rounded-xl bg-[var(--totd-gray-50)] px-3 py-4 text-center text-[12px] text-[#B0B8C1]">
                등록된 시험이 없어요.
              </p>
            ) : (
              examPrograms.map((program) => (
                <div
                  key={program.id}
                  className="rounded-xl bg-[var(--totd-gray-100)] px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[13px] font-semibold text-[#191F28]">
                      {program.name}
                    </p>
                    {examDeleteId === program.id ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setExamDeleteId(null)}
                          className="rounded-lg px-2 py-1 text-[11px] font-bold text-[#6B7684] hover:bg-white"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onDeleteExamProgram(program.id, program.name)
                          }
                          className="rounded-lg bg-[#FEE2E2] px-2 py-1 text-[11px] font-bold text-[#F04452]"
                        >
                          삭제 확인
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setExamDeleteId(program.id)}
                        className="shrink-0 text-[12px] font-semibold text-[#B0B8C1] hover:text-[#F04452]"
                      >
                        삭제
                      </button>
                    )}
                  </div>
                  {examDeleteId === program.id ? (
                    <p className="mt-2 text-[11px] leading-snug text-[#F04452]">
                      확인 후에도 한 번 더 물어봐요. 지우면 되돌릴 수 없어요.
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setShiftColorsOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={shiftColorsOpen}
        >
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            타임라인 근무 색
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              shiftColorsOpen && "rotate-180",
            )}
          />
        </button>
        {shiftColorsOpen ? (
          <div className="mt-3 space-y-2">
            <p className="text-[12px] leading-snug text-[#8B95A1]">
              캘린더 · 타임라인 월 뷰에서 일근·야근·야출·시험일 날짜 막대 색이에요.
              HEX로 입력해요.
            </p>
            {WORK_SHIFT_COLOR_ORDER.map((key) => {
              const preview =
                normalizeHexColor(shiftColorDraft[key]) ?? "#E5E8EB";
              return (
                <div
                  key={key}
                  className="flex items-center gap-2 rounded-xl bg-[var(--totd-gray-100)] px-2.5 py-2"
                >
                  <span
                    className="h-4 w-8 shrink-0 rounded-[4px] ring-1 ring-black/[0.06]"
                    style={{ backgroundColor: preview }}
                    aria-hidden
                  />
                  <span className="w-11 shrink-0 text-[12px] font-bold text-[#4E5968]">
                    {WORK_SHIFT_COLOR_LABEL[key]}
                  </span>
                  <Input
                    value={shiftColorDraft[key]}
                    onChange={(e) => {
                      setShiftColorDraft((prev) => ({
                        ...prev,
                        [key]: e.target.value,
                      }));
                      setShiftColorsSaved(false);
                    }}
                    className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-white font-mono text-[13px] shadow-none uppercase"
                    placeholder="#3DDC97"
                    aria-label={`${WORK_SHIFT_COLOR_LABEL[key]} 색 코드`}
                    spellCheck={false}
                    autoCapitalize="off"
                  />
                  <input
                    type="color"
                    value={
                      normalizeHexColor(shiftColorDraft[key])?.toLowerCase() ??
                      DEFAULT_WORK_SHIFT_COLORS[key].toLowerCase()
                    }
                    onChange={(e) => {
                      const picked = normalizeHexColor(e.target.value);
                      if (!picked) return;
                      setShiftColorDraft((prev) => ({
                        ...prev,
                        [key]: picked,
                      }));
                      setShiftColorsSaved(false);
                    }}
                    className="size-9 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0"
                    aria-label={`${WORK_SHIFT_COLOR_LABEL[key]} 색 고르기`}
                  />
                </div>
              );
            })}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                className="h-10 flex-1 rounded-xl text-[12px] font-semibold text-[#4E5968] hover:bg-[var(--totd-gray-100)]"
                onClick={onResetShiftColors}
              >
                <RotateCcw className="mr-1 size-3.5" />
                기본값
              </Button>
              <Button
                type="button"
                className="h-10 flex-1 rounded-xl bg-[#191F28] text-[13px] font-semibold text-white hover:bg-[#333D4B]"
                onClick={onSaveShiftColors}
              >
                {shiftColorsSaved ? "저장됨" : "색 저장"}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setNotifyOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={notifyOpen}
        >
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            알림 설정
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              notifyOpen && "rotate-180",
            )}
          />
        </button>
        {notifyOpen ? (
          <div className="mt-3">
            <p className="text-[12px] leading-snug text-[#8B95A1]">
              할 일 일정·마감 10분·5분·2분 전 큰 빨간 알림 · 푸시, 업무 일정 10분·5분 전 푸시
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !reminders;
                  setWorkRemindersEnabled(next);
                  setReminders(next);
                }}
                className={cn(
                  "flex flex-1 items-center justify-center gap-2 rounded-2xl px-3 py-3 text-[13px] font-semibold",
                  reminders
                    ? "bg-[var(--totd-soft)] text-[var(--totd-blue-press)]"
                    : "bg-[var(--totd-gray-100)] text-[#8B95A1]",
                )}
              >
                <Bell className="size-4" />
                {reminders ? "알림 켜짐" : "알림 꺼짐"}
              </button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-11 rounded-2xl bg-[#FFF0F1] px-3 text-[12px] font-bold text-[#D90429] hover:bg-[#FFE4E8]"
                onClick={() =>
                  window.dispatchEvent(new Event(TRIGGER_TEST_REMINDER_EVENT))
                }
              >
                미리보기
              </Button>
              {reminders && notifPerm === "default" ? (
                <Button
                  type="button"
                  size="sm"
                  className="h-11 rounded-2xl bg-[var(--totd-accent)] px-3 text-[12px] text-white"
                  onClick={() => void enableNotifications()}
                >
                  권한
                </Button>
              ) : null}
            </div>
            {notifPerm === "denied" ? (
              <p className="mt-1.5 text-[11px] text-[#F04452]">
                브라우저에서 알림이 차단돼 있어요.
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setCheersOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={cheersOpen}
        >
          <h2 className="text-[13px] font-bold tracking-wide text-[#8B95A1]">
            응원 사진
          </h2>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-[#B0B8C1] transition-transform duration-200",
              cheersOpen && "rotate-180",
            )}
          />
        </button>

        {cheersOpen ? (
          <div className="mt-3">
            <p className="text-[12px] text-[#8B95A1]">
              랜덤 리스트 · {counts.active}장
              {counts.custom > 0 ? ` · 추가 ${counts.custom}` : ""}
            </p>
            <div className="mt-2 flex items-center justify-end">
              {counts.removedBuiltin > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRestoreBuiltins()}
                  className="flex items-center gap-1 text-[11px] font-semibold text-[var(--totd-accent)]"
                >
                  <RotateCcw className="size-3" />
                  기본 복구
                </button>
              ) : null}
            </div>

            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setAddKind("person")}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-[12px] font-semibold",
                  addKind === "person"
                    ? "bg-[#191F28] text-white"
                    : "bg-[var(--totd-gray-100)] text-[#8B95A1]",
                )}
              >
                <User className="size-3.5" />
                사람
              </button>
              <button
                type="button"
                onClick={() => setAddKind("other")}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-[12px] font-semibold",
                  addKind === "other"
                    ? "bg-[#191F28] text-white"
                    : "bg-[var(--totd-gray-100)] text-[#8B95A1]",
                )}
              >
                <Cat className="size-3.5" />
                그 외
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-[#B0B8C1]">
              추가 시 캡션:{" "}
              {addKind === "person" ? "얘보고힘내세요누나.." : "아좌잣!!!!!!"}
            </p>

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void onAddFiles(e.target.files)}
            />
            <Button
              type="button"
              disabled={busy}
              className="mt-2 h-11 w-full rounded-2xl bg-[var(--totd-accent)] text-[13px] font-semibold text-white hover:bg-[var(--totd-blue-press)]"
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus className="size-4" />
              사진 추가
            </Button>

            <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
              {cheers.map((item) => (
                <div
                  key={item.id}
                  className="group relative overflow-hidden rounded-2xl bg-[var(--totd-gray-100)]"
                >
                  <div className="aspect-square">
                    {item.src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.src}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="grid size-full place-items-center text-[10px] text-[#B0B8C1]">
                        —
                      </div>
                    )}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/55 to-transparent px-1.5 pt-4 pb-1.5">
                    <span className="truncate text-[9px] font-semibold text-white/90">
                      {item.builtin ? "기본" : "추가"} ·{" "}
                      {item.kind === "person" ? "사람" : "그외"}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRemove(item.id)}
                      className="grid size-6 place-items-center rounded-full bg-white/95 text-[#F04452] shadow-sm"
                      aria-label="리스트에서 빼기"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <BackupSettingsSection />

      <p className="mt-8 pb-2 text-center text-[11px] leading-relaxed text-[#B0B8C1]">
        응원 사진 추가는 이 기기에만 저장돼요. 일정·할 일은 계정으로
        동기화됩니다. Tips 다듬기는 OpenAI로 내용이 전송될 수 있어요.
      </p>
    </div>
  );
}
