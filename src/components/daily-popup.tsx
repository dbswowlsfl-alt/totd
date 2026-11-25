"use client";

import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { InstallHint } from "@/components/install-hint";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  createTask,
  formatKoreanDate,
  loadDayLog,
  saveDayLog,
  todayKey,
} from "@/lib/storage";
import type { Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_CYCLE: TaskStatus[] = ["todo", "doing", "done"];

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "할 일",
  doing: "진행 중",
  done: "완료",
};

function nextStatus(status: TaskStatus): TaskStatus {
  const index = STATUS_CYCLE.indexOf(status);
  return STATUS_CYCLE[(index + 1) % STATUS_CYCLE.length];
}

function ProgressRing({ value }: { value: number }) {
  const size = 52;
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (value / 100) * circumference;

  return (
    <div className="relative size-[52px] shrink-0" aria-hidden>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E5E8EB"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#3182F6"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[11px] font-bold tabular-nums text-[#191F28]">
        {value}%
      </span>
    </div>
  );
}

export function DailyPopup() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const log = loadDayLog(todayKey());
    setTasks(log.tasks);
    setMounted(true);
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    saveDayLog({ date: todayKey(), tasks });
  }, [tasks, mounted]);

  const doneCount = tasks.filter((task) => task.status === "done").length;
  const doingCount = tasks.filter((task) => task.status === "doing").length;
  const progress =
    tasks.length === 0 ? 0 : Math.round((doneCount / tasks.length) * 100);

  const sortedTasks = useMemo(() => {
    const rank: Record<TaskStatus, number> = { doing: 0, todo: 1, done: 2 };
    return [...tasks].sort((a, b) => {
      const byStatus = rank[a.status] - rank[b.status];
      if (byStatus !== 0) return byStatus;
      return a.createdAt - b.createdAt;
    });
  }, [tasks]);

  function addTask() {
    const trimmed = title.trim();
    if (!trimmed) return;
    setTasks((prev) => [...prev, createTask(trimmed, time)]);
    setTitle("");
    setTime("");
  }

  function updateStatus(id: string, status: TaskStatus) {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, status } : task)),
    );
  }

  function removeTask(id: string) {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }

  if (!mounted) {
    return (
      <div className="flex min-h-full flex-1 items-center justify-center bg-[#F2F4F6]">
        <div className="h-10 w-10 animate-pulse rounded-full bg-[#E5E8EB]" />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-full flex-1 items-center justify-center overflow-hidden bg-[#F2F4F6] px-4 py-8">
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            "radial-gradient(circle at 18% 20%, rgba(49,130,246,0.10), transparent 36%), radial-gradient(circle at 82% 78%, rgba(49,130,246,0.08), transparent 32%)",
        }}
      />

      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            "fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-[28px] bg-white px-4 py-3 shadow-[0_10px_40px_rgba(25,31,40,0.16)] transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]",
            entered ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
          )}
          aria-label="totd 열기"
        >
          <ProgressRing value={progress} />
          <div className="pr-1 text-left">
            <p className="text-[15px] font-bold tracking-tight text-[#191F28]">
              totd
            </p>
            <p className="text-[12px] text-[#8B95A1]">
              {doneCount}/{tasks.length || 0} 완료
            </p>
          </div>
        </button>
      )}

      {open && (
        <section
          className={cn(
            "relative z-10 flex w-full max-w-[420px] flex-col overflow-hidden rounded-[24px] bg-white shadow-[0_16px_48px_rgba(25,31,40,0.12)] transition-all duration-400 ease-out",
            entered
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-6 scale-[0.98] opacity-0",
          )}
          aria-label="totd — Task of the Day"
        >
          <header className="flex items-start justify-between gap-3 border-b border-[#F2F4F6] px-5 pt-5 pb-4">
            <div className="min-w-0">
              <p className="text-[28px] leading-none font-extrabold tracking-tight text-[#191F28]">
                totd
              </p>
              <p className="mt-1.5 text-[12px] font-medium tracking-wide text-[#3182F6]">
                Task of the Day
              </p>
              <p className="mt-1.5 text-[13px] text-[#8B95A1]">
                {formatKoreanDate()}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-[#8B95A1] hover:bg-[#F2F4F6] hover:text-[#191F28]"
                onClick={() => setOpen(false)}
                aria-label="최소화"
              >
                <Minus />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-[#8B95A1] hover:bg-[#F2F4F6] hover:text-[#191F28]"
                onClick={() => setOpen(false)}
                aria-label="닫기"
              >
                <X />
              </Button>
            </div>
          </header>

          <div className="flex items-center gap-4 px-5 py-4">
            <ProgressRing value={progress} />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-[#191F28]">
                오늘 {doneCount}개 끝냈어요
              </p>
              <p className="mt-1 text-[13px] text-[#8B95A1]">
                전체 {tasks.length}개 · 진행 중 {doingCount}개
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E5E8EB]">
                <div
                  className="h-full rounded-full bg-[#3182F6] transition-all duration-500 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>

          <InstallHint />

          <form
            className="flex gap-2 px-5 pb-4"
            onSubmit={(event) => {
              event.preventDefault();
              addTask();
            }}
          >
            <Input
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="h-11 w-[108px] shrink-0 rounded-xl border-0 bg-[#F2F4F6] px-3 text-[14px] text-[#191F28] shadow-none focus-visible:ring-[#3182F6]/30"
              aria-label="시간"
            />
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="할 일을 입력하세요"
              className="h-11 flex-1 rounded-xl border-0 bg-[#F2F4F6] px-3 text-[15px] text-[#191F28] shadow-none placeholder:text-[#B0B8C1] focus-visible:ring-[#3182F6]/30"
            />
            <Button
              type="submit"
              size="icon-lg"
              className="size-11 rounded-xl bg-[#3182F6] text-white hover:bg-[#1B64DA]"
              aria-label="할 일 추가"
            >
              <Plus className="size-5" />
            </Button>
          </form>

          <div className="max-h-[min(52vh,420px)] overflow-y-auto px-3 pb-5">
            {sortedTasks.length === 0 ? (
              <div className="mx-2 rounded-2xl bg-[#F9FAFB] px-4 py-10 text-center">
                <p className="text-[15px] font-semibold text-[#191F28]">
                  아직 할 일이 없어요
                </p>
                <p className="mt-1.5 text-[13px] leading-5 text-[#8B95A1]">
                  출근하면 오늘 할 일을 적어두고
                  <br />
                  끝낸 건 바로 체크해 보세요.
                </p>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {sortedTasks.map((task) => {
                  const checked = task.status === "done";
                  return (
                    <li
                      key={task.id}
                      className={cn(
                        "group flex items-start gap-3 rounded-2xl px-3 py-3 transition-colors duration-200",
                        task.status === "doing" && "bg-[#F2F8FF]",
                        task.status === "done" && "bg-[#F9FAFB]",
                        task.status === "todo" && "hover:bg-[#F9FAFB]",
                      )}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          updateStatus(
                            task.id,
                            checked ? "todo" : "done",
                          )
                        }
                        className="mt-0.5 size-5 rounded-[6px] border-[#D1D6DB] data-checked:border-[#3182F6] data-checked:bg-[#3182F6]"
                        aria-label={`${task.title} 완료 여부`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            className="min-w-0 flex-1 text-left"
                            onClick={() =>
                              updateStatus(task.id, nextStatus(task.status))
                            }
                          >
                            <p
                              className={cn(
                                "text-[15px] leading-5 font-medium break-words text-[#191F28] transition-colors",
                                checked && "text-[#8B95A1] line-through",
                              )}
                            >
                              {task.title}
                            </p>
                            {task.time ? (
                              <p className="mt-1 text-[12px] tabular-nums text-[#8B95A1]">
                                {task.time}
                              </p>
                            ) : null}
                          </button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="opacity-0 text-[#B0B8C1] transition-opacity group-hover:opacity-100 hover:bg-transparent hover:text-[#F04452]"
                            onClick={() => removeTask(task.id)}
                            aria-label="삭제"
                          >
                            <Trash2 />
                          </Button>
                        </div>
                        <div className="mt-2 flex items-center gap-1.5">
                          {STATUS_CYCLE.map((status) => (
                            <button
                              key={status}
                              type="button"
                              onClick={() => updateStatus(task.id, status)}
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
            )}
          </div>
        </section>
      )}
    </div>
  );
}
