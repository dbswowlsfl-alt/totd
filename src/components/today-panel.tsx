"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Clock,
  Flag,
  GripVertical,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { CheerCard } from "@/components/cheer-card";
import { ProgressRing } from "@/components/progress-ring";
import { TodayDueSheet } from "@/components/today-due-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  fetchDay,
  fetchUpcomingDueTasks,
  patchTask,
  postDay,
  removeTask,
  reorderDayTasks,
} from "@/lib/client-api";
import {
  formatScheduleHint,
  isFullDayLeave,
  isLeaveForm,
  isPartialLeave,
  LEAVE_ROOT_OPTIONS,
  needsLeaveSlot,
  nextDateKey,
  previousDateKey,
  SUB_LEAVE_OPTIONS,
  WORK_FORM_LABEL,
  workChoicesForDay,
} from "@/lib/schedule";
import {
  FEATURE_TASK_WORK_DESK,
  FEATURE_TODAY_DUE_SHEET,
} from "@/lib/features";
import {
  formatKoreanDate,
  formatKstClock,
  formatKstDateTime,
} from "@/lib/time";
import type {
  DayLog,
  LeaveSlot,
  Task,
  TaskStatus,
  WorkForm,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const SLOT_LABEL: Record<LeaveSlot, string> = {
  am: "오전",
  pm: "오후",
};

const STATUS_CYCLE: TaskStatus[] = ["todo", "doing", "done"];
const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "할 일",
  doing: "진행 중",
  done: "완료",
};

type TaskSectionId = "overdue" | "active" | "done";

const SECTION_LABEL: Record<TaskSectionId, string> = {
  overdue: "지난 미완료",
  active: "할 일",
  done: "완료",
};

function sectionForTask(task: Task, viewDay: string): TaskSectionId {
  if (task.status === "done") return "done";
  const due = task.dueDate;
  if (due && due < viewDay) return "overdue";
  return "active";
}

function formatDueLabel(task: Task, viewDay: string): string | null {
  if (!task.dueDate) return null;
  const datePart =
    task.dueDate === viewDay
      ? "오늘 마감"
      : `${task.dueDate.slice(5).replace("-", ".")} 마감`;
  return task.time ? `${datePart} ${task.time}` : datePart;
}

function formatScheduledLabel(task: Task, viewDay: string): string | null {
  if (!task.scheduledDate) return null;
  const datePart =
    task.scheduledDate === viewDay
      ? "오늘"
      : task.scheduledDate.slice(5).replace("-", ".");
  return task.scheduledTime ? `${datePart} ${task.scheduledTime}` : `${datePart} 일시`;
}

type LeaveStep = "root" | "sub" | "slot";

function nextStatus(status: TaskStatus): TaskStatus {
  const index = STATUS_CYCLE.indexOf(status);
  return STATUS_CYCLE[(index + 1) % STATUS_CYCLE.length]!;
}

type Props = {
  day: DayLog;
  cheerKey?: number;
  onChange: (day: DayLog) => void;
  onGoToDate: (date: string) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  setError: (message: string | null) => void;
};

export function TodayPanel({
  day,
  cheerKey = 0,
  onChange,
  onGoToDate,
  busy,
  setBusy,
  setError,
}: Props) {
  const [title, setTitle] = useState("");
  const [showScheduledPicker, setShowScheduledPicker] = useState(false);
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const [showDuePicker, setShowDuePicker] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [upcoming, setUpcoming] = useState<Task[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dueSheetOpen, setDueSheetOpen] = useState(false);
  const [peekDate, setPeekDate] = useState(day.date);
  const [mode, setMode] = useState<"work" | "leave">(
    isLeaveForm(day.workForm) ? "leave" : "work",
  );
  const [prevForm, setPrevForm] = useState<WorkForm | null>(null);
  const [workForm, setWorkFormLocal] = useState<WorkForm>(
    day.workForm || "day_office",
  );
  const [leaveSlot, setLeaveSlot] = useState<LeaveSlot | null>(
    day.leaveSlot ?? null,
  );
  const [leaveStep, setLeaveStep] = useState<LeaveStep>("root");

  const workPlan = useMemo(
    () => workChoicesForDay(day.date, prevForm),
    [day.date, prevForm],
  );

  useEffect(() => {
    let cancelled = false;
    fetchDay(previousDateKey(day.date))
      .then((log) => {
        if (!cancelled) setPrevForm(log.workForm);
      })
      .catch(() => {
        if (!cancelled) setPrevForm(null);
      });
    return () => {
      cancelled = true;
    };
  }, [day.date]);

  useEffect(() => {
    if (day.clockInAt) return;
    if (mode === "work") {
      setWorkFormLocal(workPlan.defaultForm);
    }
  }, [workPlan.defaultForm, mode, day.clockInAt]);

  useEffect(() => {
    setLeaveSlot(day.leaveSlot ?? null);
    setShowScheduledPicker(false);
    setScheduledDate("");
    setScheduledTime("");
    setShowDuePicker(false);
    setDueDate("");
    setDueTime("");
    if (!day.clockInAt) {
      setMode(isLeaveForm(day.workForm) ? "leave" : "work");
      setLeaveStep("root");
      setWorkFormLocal(
        isLeaveForm(day.workForm) ? "annual" : workPlan.defaultForm,
      );
    }
  }, [day.date]); // eslint-disable-line react-hooks/exhaustive-deps -- reset picker when date changes

  useEffect(() => {
    if (!FEATURE_TASK_WORK_DESK || !day.clockInAt) return;
    let cancelled = false;
    fetchUpcomingDueTasks()
      .then((tasks) => {
        if (!cancelled) setUpcoming(tasks);
      })
      .catch(() => {
        if (!cancelled) setUpcoming([]);
      });
    return () => {
      cancelled = true;
    };
  }, [day.clockInAt, day.tasks]);

  const doneCount = day.tasks.filter((task) => task.status === "done").length;
  const doingCount = day.tasks.filter((task) => task.status === "doing").length;
  const progress =
    day.tasks.length === 0
      ? 0
      : Math.round((doneCount / day.tasks.length) * 100);

  const sortedTasks = useMemo(() => {
    return [...day.tasks].sort((a, b) => {
      const secA = sectionForTask(a, day.date);
      const secB = sectionForTask(b, day.date);
      const sectionRank: Record<TaskSectionId, number> = {
        overdue: 0,
        active: 1,
        done: 2,
      };
      const bySection = sectionRank[secA] - sectionRank[secB];
      if (bySection !== 0) return bySection;
      if (secA === "overdue") {
        const dueA = a.dueDate ?? "";
        const dueB = b.dueDate ?? "";
        if (dueA !== dueB) return dueA.localeCompare(dueB);
        const timeA = a.time || "99:99";
        const timeB = b.time || "99:99";
        if (timeA !== timeB) return timeA.localeCompare(timeB);
      }
      const byOrder = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      if (byOrder !== 0) return byOrder;
      return a.createdAt - b.createdAt;
    });
  }, [day.date, day.tasks]);

  const taskSections = useMemo(() => {
    const buckets: Record<TaskSectionId, Task[]> = {
      overdue: [],
      active: [],
      done: [],
    };
    for (const task of sortedTasks) {
      buckets[sectionForTask(task, day.date)].push(task);
    }
    return (["overdue", "active", "done"] as const)
      .map((id) => ({ id, tasks: buckets[id] }))
      .filter((section) => section.tasks.length > 0);
  }, [day.date, sortedTasks]);

  const upcomingBlocks = useMemo(() => {
    return upcoming.filter((task) => task.status !== "done").slice(0, 12);
  }, [upcoming]);

  async function run(action: () => Promise<DayLog>) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      onChange(next);
    } catch (error) {
      setError(error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  function ownedTaskIdsInOrder(): string[] {
    return sortedTasks
      .filter((task) => (task.day ?? day.date) === day.date)
      .map((task) => task.id);
  }

  async function onDropReorder(targetId: string) {
    if (!dragId || dragId === targetId || day.clockOutAt) {
      setDragId(null);
      return;
    }
    const ids = ownedTaskIdsInOrder();
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) {
      setDragId(null);
      return;
    }
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    if (!moved) {
      setDragId(null);
      return;
    }
    next.splice(to, 0, moved);
    setDragId(null);
    await run(() => reorderDayTasks(day.date, next));
  }

  function resetLeavePicker() {
    setLeaveStep("root");
    setLeaveSlot(null);
    setWorkFormLocal("annual");
  }

  const canClockInLeave =
    mode === "leave" &&
    ((workForm === "annual" && leaveStep === "root") ||
      (workForm === "sub_full" && leaveStep === "sub") ||
      (needsLeaveSlot(workForm) && leaveSlot != null));

  if (!day.clockInAt) {
    return (
      <div className="flex flex-1 flex-col px-5 py-6">
        <div className="text-center">
          <p className="text-[28px] font-extrabold tracking-tight text-[#191F28]">
            totd
          </p>
          <p className="mt-1 text-[12px] font-medium tracking-wide text-[#3182F6]">
            Task of the Day
          </p>
          <p className="mt-3 text-[14px] text-[#8B95A1]">
            {formatKoreanDate(day.date)}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1">
          {(
            [
              { id: "work", label: "근무" },
              { id: "leave", label: "휴무" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                resetLeavePicker();
                if (tab.id === "work") setWorkFormLocal(workPlan.defaultForm);
              }}
              className={cn(
                "rounded-xl py-2.5 text-[13px] font-bold transition-colors",
                mode === tab.id
                  ? "bg-white text-[#191F28] shadow-sm"
                  : "text-[#8B95A1]",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mode === "work" ? (
          <div className="mt-4">
            <p className="text-[13px] font-semibold text-[#191F28]">근무형태</p>
            <p className="mt-1 text-[12px] leading-5 text-[#8B95A1]">
              {workPlan.note}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {workPlan.choices.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={workPlan.locked}
                  onClick={() => setWorkFormLocal(opt.id)}
                  className={cn(
                    "h-12 rounded-2xl text-[15px] font-bold transition-colors",
                    workForm === opt.id
                      ? "bg-[#3182F6] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-[#8B95A1]">
              {formatScheduleHint(workForm, day.date)}
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-hidden">
            {/* 1단계: 연차 / 반차 / 반반차 / 대체 */}
            <div
              className={cn(
                "transition-all duration-300 ease-out",
                leaveStep === "root"
                  ? "max-h-48 translate-y-0 opacity-100"
                  : "max-h-0 -translate-y-2 opacity-0",
              )}
            >
              <p className="text-[13px] font-semibold text-[#191F28]">
                휴무 종류
              </p>
              <p className="mt-1 text-[12px] text-[#8B95A1]">
                연차·반차는 바로, 대체는 한 번 더 고를게요
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {LEAVE_ROOT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setLeaveSlot(null);
                      if (opt.id === "sub") {
                        setLeaveStep("sub");
                        setWorkFormLocal("sub_full");
                        return;
                      }
                      setWorkFormLocal(opt.id);
                      if (opt.id === "half" || opt.id === "quarter") {
                        setLeaveStep("slot");
                      } else {
                        setLeaveStep("root");
                      }
                    }}
                    className={cn(
                      "rounded-full px-3.5 py-2 text-[13px] font-semibold transition-all duration-300",
                      (opt.id === "annual" && workForm === "annual") ||
                        (opt.id === "half" && workForm === "half") ||
                        (opt.id === "quarter" && workForm === "quarter")
                        ? "bg-[#191F28] text-white"
                        : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2단계: 대체 종류 */}
            <div
              className={cn(
                "transition-all duration-300 ease-out",
                leaveStep === "sub"
                  ? "max-h-56 translate-y-0 opacity-100"
                  : "pointer-events-none max-h-0 translate-y-3 opacity-0",
              )}
            >
              <button
                type="button"
                onClick={resetLeavePicker}
                className="text-[12px] font-medium text-[#8B95A1] hover:text-[#3182F6]"
              >
                ← 다른 휴무 고르기
              </button>
              <p className="mt-3 text-[13px] font-semibold text-[#191F28]">
                대체 종류
              </p>
              <p className="mt-1 text-[12px] text-[#8B95A1]">
                대체휴무는 하루 통으로, 반차·반반차는 오전/오후를 골라요
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {SUB_LEAVE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setWorkFormLocal(opt.id);
                      setLeaveSlot(null);
                      if (needsLeaveSlot(opt.id)) setLeaveStep("slot");
                    }}
                    className={cn(
                      "rounded-full px-3.5 py-2 text-[13px] font-semibold transition-all",
                      workForm === opt.id
                        ? "bg-[#191F28] text-white"
                        : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3단계: 오전 / 오후 */}
            <div
              className={cn(
                "transition-all duration-300 ease-out",
                leaveStep === "slot"
                  ? "max-h-56 translate-y-0 opacity-100"
                  : "pointer-events-none max-h-0 translate-y-3 opacity-0",
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setLeaveSlot(null);
                  if (
                    workForm === "sub_half" ||
                    workForm === "sub_quarter" ||
                    workForm === "sub_full"
                  ) {
                    setLeaveStep("sub");
                  } else {
                    resetLeavePicker();
                  }
                }}
                className="text-[12px] font-medium text-[#8B95A1] hover:text-[#3182F6]"
              >
                ← 뒤로
              </button>
              <p className="mt-3 text-[13px] font-semibold text-[#191F28]">
                {WORK_FORM_LABEL[workForm]} · 오전 / 오후
              </p>
              <p className="mt-1 text-[12px] text-[#8B95A1]">
                출근은 하되 늦게/일찍 하는 쪽을 골라 주세요
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["am", "pm"] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setLeaveSlot(slot)}
                    className={cn(
                      "h-14 rounded-2xl text-[16px] font-bold transition-all duration-200",
                      leaveSlot === slot
                        ? "scale-[1.02] bg-[#3182F6] text-white shadow-sm"
                        : "bg-[#F2F4F6] text-[#4E5968]",
                    )}
                  >
                    {SLOT_LABEL[slot]}
                  </button>
                ))}
              </div>
            </div>

          </div>
        )}

        <Button
          type="button"
          disabled={
            busy ||
            (mode === "leave" && !canClockInLeave) ||
            (mode === "leave" && leaveStep === "sub" && workForm !== "sub_full")
          }
          className="mt-8 h-12 w-full rounded-2xl bg-[#3182F6] text-[16px] font-bold text-white hover:bg-[#1B64DA] disabled:opacity-40"
          onClick={() =>
            run(() =>
              postDay({
                action: "clock_in",
                date: day.date,
                workForm:
                  mode === "work"
                    ? workPlan.locked
                      ? "night_out"
                      : workForm
                    : workForm,
                leaveSlot:
                  mode === "leave" && needsLeaveSlot(workForm)
                    ? leaveSlot
                    : null,
              }),
            )
          }
        >
          {mode === "leave"
            ? leaveStep === "sub" && workForm !== "sub_full"
              ? "대체 종류를 골라 주세요"
              : leaveStep === "slot" && !leaveSlot
                ? "오전 또는 오후를 골라 주세요"
                : isFullDayLeave(workForm)
                  ? "오늘 휴무로 기록"
                  : "반차 기록하고 출근하기"
            : "출근하기"}
        </Button>
      </div>
    );
  }

  // 연차 · 대체휴무 → zzz 쉬는 화면
  if (isFullDayLeave(day.workForm)) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <p
          className="text-[42px] leading-none font-extrabold tracking-[0.2em] text-[#B0B8C1]"
          aria-hidden
        >
          zzz…
        </p>
        <p className="mt-6 text-[22px] font-extrabold tracking-tight text-[#191F28]">
          푹 쉬세요!
        </p>
        <p className="mt-2 text-[14px] leading-6 text-[#8B95A1]">
          오늘은 {WORK_FORM_LABEL[day.workForm]}라서
          <br />
          하루 통으로 쉬는 날이에요.
        </p>
        <p className="mt-4 text-[12px] text-[#B0B8C1]">
          {formatKoreanDate(day.date)}
        </p>
        <Button
          type="button"
          className="mt-8 h-12 w-full max-w-[280px] rounded-2xl bg-[#3182F6] text-[15px] font-bold text-white hover:bg-[#1B64DA]"
          onClick={() => onGoToDate(nextDateKey(day.date))}
        >
          다음 날로 가기
        </Button>
      </div>
    );
  }

  // 근무 · 반차/반반차/대체반차 → 할 일 페이지
  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <div className="px-5 pt-1 pb-3">
        <CheerCard
          key={cheerKey}
          note={isPartialLeave(day.workForm) ? "반차 출근" : null}
          meta={`${WORK_FORM_LABEL[day.workForm] ?? "일근"}${
            day.leaveSlot ? ` · ${SLOT_LABEL[day.leaveSlot]}` : ""
          } · ${formatKstDateTime(day.clockInAt)}`}
        />
      </div>

      <div className="flex items-center gap-3 px-5 py-3">
        <ProgressRing value={progress} />
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-bold tracking-tight text-[#191F28]">
            오늘 {doneCount}개 끝냈어요
          </p>
          <p className="mt-0.5 text-[13px] text-[#8B95A1]">
            전체 {day.tasks.length} · 진행 {doingCount}
          </p>
          <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[#E5E8EB]">
            <div
              className="h-full rounded-full bg-[#3182F6] transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
        {FEATURE_TASK_WORK_DESK && FEATURE_TODAY_DUE_SHEET ? (
          <button
            type="button"
            onClick={() => {
              setPeekDate(day.date);
              setDueSheetOpen(true);
            }}
            className="inline-flex shrink-0 flex-col items-center gap-1 rounded-2xl bg-[#E8F3FF] px-2.5 py-2 text-[#1B64DA] transition-colors hover:bg-[#D6E8FF]"
          >
            <CalendarDays className="size-4" />
            <span className="text-[10px] font-bold">미니달력</span>
          </button>
        ) : null}
      </div>

      {!day.clockOutAt ? (
        <form
          className="space-y-2 px-5 pb-3"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = title.trim();
            if (!trimmed) return;
            void run(async () => {
              const next = await postDay({
                action: "add_task",
                date: day.date,
                title: trimmed,
                time: dueDate ? dueTime : "",
                ...(FEATURE_TASK_WORK_DESK
                  ? {
                      category: "work" as const,
                      dueDate: dueDate || null,
                      scheduledDate: scheduledDate || null,
                      scheduledTime: scheduledDate ? scheduledTime : "",
                    }
                  : {}),
              });
              setTitle("");
              setScheduledDate("");
              setScheduledTime("");
              setShowScheduledPicker(false);
              setDueDate("");
              setDueTime("");
              setShowDuePicker(false);
              return next;
            });
          }}
        >
          <div className="flex gap-2">
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={
                FEATURE_TASK_WORK_DESK
                  ? "업무·회의·교육을 입력하세요"
                  : "할 일을 입력하세요"
              }
              className="h-11 flex-1 rounded-xl border-0 bg-[#F2F4F6] px-3 text-[15px] text-[#191F28] shadow-none placeholder:text-[#B0B8C1] focus-visible:ring-[#3182F6]/30"
            />
            <Button
              type="submit"
              size="icon-lg"
              disabled={busy}
              className="size-11 rounded-xl bg-[#3182F6] text-white hover:bg-[#1B64DA]"
              aria-label="할 일 추가"
            >
              <Plus className="size-5" />
            </Button>
          </div>
          {FEATURE_TASK_WORK_DESK ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (showScheduledPicker) {
                      setShowScheduledPicker(false);
                    } else {
                      if (!scheduledDate) setScheduledDate(day.date);
                      setShowScheduledPicker(true);
                    }
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    scheduledDate || showScheduledPicker
                      ? "bg-[#F3EEFF] text-[#6E44FF]"
                      : "bg-[#F2F4F6] text-[#6B7684] hover:bg-[#E5E8EB]",
                  )}
                >
                  <Clock className="size-3" />
                  {scheduledDate
                    ? `일시 ${scheduledDate === day.date ? "오늘" : scheduledDate.slice(5).replace("-", ".")}${scheduledTime ? ` ${scheduledTime}` : ""}`
                    : "+ 일시 (회의·교육)"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showDuePicker) {
                      setShowDuePicker(false);
                    } else {
                      if (!dueDate) setDueDate(day.date);
                      setShowDuePicker(true);
                    }
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    dueDate || showDuePicker
                      ? "bg-[#E8F3FF] text-[#1B64DA]"
                      : "bg-[#F2F4F6] text-[#6B7684] hover:bg-[#E5E8EB]",
                  )}
                >
                  <Flag className="size-3" />
                  {dueDate
                    ? `마감 ${dueDate === day.date ? "오늘" : dueDate.slice(5).replace("-", ".")}${dueTime ? ` ${dueTime}` : ""}`
                    : "+ 마감일"}
                </button>
              </div>

              {showScheduledPicker ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#F8F5FF] px-2.5 py-2">
                  <span className="shrink-0 text-[11px] font-bold text-[#6E44FF]">
                    일시
                  </span>
                  <Input
                    type="date"
                    value={scheduledDate}
                    onChange={(event) => {
                      const next = event.target.value;
                      setScheduledDate(next);
                      if (!next) setScheduledTime("");
                    }}
                    className="h-8 w-[8.75rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#6E44FF]/30"
                    aria-label="일정 일자"
                  />
                  <Input
                    type="time"
                    value={scheduledTime}
                    onChange={(event) => setScheduledTime(event.target.value)}
                    step={60}
                    className="h-8 w-[6.75rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#6E44FF]/30"
                    aria-label="일정 시각"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setScheduledDate("");
                      setScheduledTime("");
                      setShowScheduledPicker(false);
                    }}
                    className="ml-auto grid size-7 place-items-center rounded-lg text-[#8B95A1] hover:bg-white hover:text-[#191F28]"
                    aria-label="일시 지우기"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : null}

              {showDuePicker ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#F2F8FF] px-2.5 py-2">
                  <span className="shrink-0 text-[11px] font-bold text-[#1B64DA]">
                    마감
                  </span>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(event) => {
                      const next = event.target.value;
                      setDueDate(next);
                      if (!next) setDueTime("");
                    }}
                    className="h-8 w-[8.75rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#3182F6]/30"
                    aria-label="마감일"
                  />
                  <Input
                    type="time"
                    value={dueTime}
                    onChange={(event) => setDueTime(event.target.value)}
                    step={60}
                    className="h-8 w-[6.75rem] rounded-lg border-0 bg-white px-2 text-[12px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#3182F6]/30"
                    aria-label="마감 시각"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setDueDate("");
                      setDueTime("");
                      setShowDuePicker(false);
                    }}
                    className="ml-auto grid size-7 place-items-center rounded-lg text-[#8B95A1] hover:bg-white hover:text-[#191F28]"
                    aria-label="마감 지우기"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </form>
      ) : null}

      <div className="px-3 pb-2">
        {sortedTasks.length === 0 ? (
          <div className="mx-2 rounded-2xl bg-[#F9FAFB] px-4 py-8 text-center">
            <p className="text-[14px] font-semibold text-[#191F28]">
              아직 할 일이 없어요
            </p>
            <p className="mt-1 text-[12px] text-[#8B95A1]">
              {isPartialLeave(day.workForm)
                ? "반차인 날도 짧게 할 일을 적어보세요."
                : FEATURE_TASK_WORK_DESK
                  ? "업무를 적고, 필요하면 마감일·시각을 골라 보세요."
                  : "일정에 맞춰 오늘 할 일을 적어보세요."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {taskSections.map((section) => (
              <div key={section.id}>
                {taskSections.length > 1 ? (
                  <p
                    className={cn(
                      "mb-1 px-3 text-[11px] font-bold tracking-wide",
                      section.id === "overdue"
                        ? "text-[#F04452]"
                        : "text-[#8B95A1]",
                    )}
                  >
                    {SECTION_LABEL[section.id]}
                    <span className="ml-1 font-semibold text-[#B0B8C1]">
                      {section.tasks.length}
                    </span>
                  </p>
                ) : null}
                <ul className="space-y-1.5">
                  {section.tasks.map((task) => {
                    const checked = task.status === "done";
                    const dueLabel = formatDueLabel(task, day.date);
                    const scheduledLabel = formatScheduledLabel(task, day.date);
                    const isOverdue = section.id === "overdue";
                    const canDrag =
                      !day.clockOutAt &&
                      !busy &&
                      (task.day ?? day.date) === day.date;
                    return (
                      <li
                        key={task.id}
                        draggable={canDrag}
                        onDragStart={() => {
                          if (canDrag) setDragId(task.id);
                        }}
                        onDragOver={(event) => {
                          if (!canDrag || !dragId) return;
                          event.preventDefault();
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          if (canDrag) void onDropReorder(task.id);
                        }}
                        onDragEnd={() => setDragId(null)}
                        className={cn(
                          "group flex items-start gap-2 rounded-2xl px-2 py-3 transition-colors",
                          task.status === "doing" && "bg-[#F2F8FF]",
                          task.status === "done" && "bg-[#F9FAFB]",
                          task.status === "todo" && "hover:bg-[#F9FAFB]",
                          isOverdue && "bg-[#FFF5F5]",
                          dragId === task.id && "opacity-60",
                        )}
                      >
                        {canDrag ? (
                          <span
                            className="mt-0.5 cursor-grab text-[#C4CAD2] active:cursor-grabbing"
                            aria-hidden
                          >
                            <GripVertical className="size-4" />
                          </span>
                        ) : (
                          <span className="mt-0.5 w-4" aria-hidden />
                        )}
                        <Checkbox
                          checked={checked}
                          disabled={busy || Boolean(day.clockOutAt)}
                          onCheckedChange={() =>
                            void run(() =>
                              patchTask(
                                task.id,
                                checked ? "todo" : "done",
                                day.date,
                              ),
                            )
                          }
                          className="mt-0.5 size-5 rounded-[6px] border-[#D1D6DB] data-checked:border-[#3182F6] data-checked:bg-[#3182F6]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              className="min-w-0 flex-1 text-left"
                              disabled={busy || Boolean(day.clockOutAt)}
                              onClick={() =>
                                void run(() =>
                                  patchTask(
                                    task.id,
                                    nextStatus(task.status),
                                    day.date,
                                  ),
                                )
                              }
                            >
                              <p
                                className={cn(
                                  "text-[15px] leading-5 font-medium break-words text-[#191F28]",
                                  checked && "text-[#8B95A1] line-through",
                                )}
                              >
                                {task.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[#8B95A1]">
                                {FEATURE_TASK_WORK_DESK ? (
                                  <span className="rounded-md bg-[#E8F3FF] px-1.5 py-0.5 text-[10px] font-bold text-[#3182F6]">
                                    업무
                                  </span>
                                ) : null}
                                {scheduledLabel ? (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-[#F3EEFF] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#6E44FF]">
                                    <Clock className="size-2.5" />
                                    {scheduledLabel}
                                  </span>
                                ) : null}
                                {dueLabel ? (
                                  <span
                                    className={cn(
                                      "tabular-nums",
                                      isOverdue &&
                                        "font-semibold text-[#F04452]",
                                    )}
                                  >
                                    {dueLabel}
                                  </span>
                                ) : null}
                              </div>
                            </button>
                            {!day.clockOutAt ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="opacity-0 text-[#B0B8C1] transition-opacity group-hover:opacity-100 hover:bg-transparent hover:text-[#F04452]"
                                disabled={busy}
                                onClick={() =>
                                  void run(() =>
                                    removeTask(task.id, day.date),
                                  )
                                }
                                aria-label="삭제"
                              >
                                <Trash2 />
                              </Button>
                            ) : null}
                          </div>
                          <div className="mt-2 flex items-center gap-1.5">
                            {STATUS_CYCLE.map((status) => (
                              <button
                                key={status}
                                type="button"
                                disabled={busy || Boolean(day.clockOutAt)}
                                onClick={() =>
                                  void run(() =>
                                    patchTask(task.id, status, day.date),
                                  )
                                }
                                className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3182F6]/40"
                              >
                                <Badge
                                  variant="secondary"
                                  className={cn(
                                    "h-6 rounded-full border-0 px-2.5 text-[11px] font-semibold",
                                    task.status === status
                                      ? status === "done"
                                        ? "bg-[#E8F8F0] text-[#03B26C]"
                                        : status === "doing"
                                          ? "bg-[#E8F3FF] text-[#3182F6]"
                                          : "bg-[#E8EBEE] text-[#4E5968]"
                                      : "bg-transparent text-[#B0B8C1] hover:bg-[#F2F4F6]",
                                  )}
                                >
                                  {STATUS_LABEL[status]}
                                </Badge>
                              </button>
                            ))}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}

        {FEATURE_TASK_WORK_DESK ? (
          <div className="mx-2 mt-3 space-y-1.5 border-t border-[#F2F4F6] pt-3 pb-1">
            <div className="flex items-center justify-between px-1">
              <p className="text-[11px] font-bold tracking-wide text-[#8B95A1]">
                다가오는 일시 · 마감
              </p>
              {FEATURE_TODAY_DUE_SHEET ? (
                <button
                  type="button"
                  onClick={() => {
                    setPeekDate(day.date);
                    setDueSheetOpen(true);
                  }}
                  className="text-[11px] font-bold text-[#3182F6]"
                >
                  미니달력 열기
                </button>
              ) : null}
            </div>
            {upcomingBlocks.length === 0 ? (
              <p className="rounded-xl bg-[#F9FAFB] px-3 py-2.5 text-[12px] text-[#B0B8C1]">
                예정된 일시나 마감 업무가 없어요
              </p>
            ) : (
              upcomingBlocks.map((task) => {
                const schedLabel = formatScheduledLabel(task, day.date);
                const dueLabel = formatDueLabel(task, day.date);
                const showSchedPrimary =
                  Boolean(schedLabel) &&
                  (!task.dueDate ||
                    (task.scheduledDate != null &&
                      task.scheduledDate <= task.dueDate));
                const overdue = Boolean(
                  !showSchedPrimary && task.dueDate && task.dueDate < day.date,
                );
                const targetPeek =
                  (showSchedPrimary ? task.scheduledDate : task.dueDate) ||
                  task.day ||
                  day.date;
                return (
                  <button
                    key={`up-${task.id}`}
                    type="button"
                    onClick={() => {
                      setPeekDate(targetPeek);
                      setDueSheetOpen(true);
                    }}
                    className={cn(
                      "flex w-full items-baseline gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#F2F4F6]",
                      overdue
                        ? "bg-[#FFF5F5]"
                        : showSchedPrimary
                          ? "bg-[#F8F5FF]"
                          : "bg-[#F9FAFB]",
                    )}
                  >
                    <span
                      className={cn(
                        "shrink-0 text-[11px] font-bold tabular-nums",
                        overdue
                          ? "text-[#F04452]"
                          : showSchedPrimary
                            ? "text-[#6E44FF]"
                            : "text-[#3182F6]",
                      )}
                    >
                      {showSchedPrimary
                        ? schedLabel
                        : dueLabel ?? "마감"}
                    </span>
                    <span className="min-w-0 truncate text-[13px] font-medium text-[#191F28]">
                      {task.title}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        ) : null}
      </div>

      <div className="mt-auto space-y-3 border-t border-[#F2F4F6] px-5 py-4">
        {day.clockOutAt ? (
          <div className="rounded-2xl bg-[#F7F8FA] px-4 py-3">
            <p className="text-[15px] leading-6 font-semibold text-[#191F28]">
              {day.clockOutSummary}
            </p>
            <p className="mt-2 text-[12px] text-[#8B95A1]">
              퇴근 {formatKstDateTime(day.clockOutAt)}
              {day.clockInAt
                ? ` · 출근 ${formatKstClock(day.clockInAt)}`
                : null}
            </p>
          </div>
        ) : (
          <Button
            type="button"
            disabled={busy}
            className="h-11 w-full rounded-xl bg-[#191F28] text-[15px] font-semibold text-white hover:bg-[#333D4B]"
            onClick={() =>
              void run(() => postDay({ action: "clock_out", date: day.date }))
            }
          >
            퇴근하기
          </Button>
        )}
      </div>
      </div>

      {FEATURE_TASK_WORK_DESK && FEATURE_TODAY_DUE_SHEET ? (
        <TodayDueSheet
          open={dueSheetOpen}
          onClose={() => setDueSheetOpen(false)}
          peekDate={peekDate}
          viewDate={day.date}
          onPeekDateChange={setPeekDate}
          onTasksMutated={(nextDay) => {
            if (nextDay && nextDay.date === day.date) {
              onChange(nextDay);
            } else {
              void fetchDay(day.date).then(onChange).catch(() => undefined);
            }
          }}
          setError={setError}
        />
      ) : null}
    </div>
  );
}
