"use client";

import { useState, type FormEvent } from "react";
import { Check, ListChecks, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checklistCheckKey, formatChecklistTime } from "@/lib/checklist";
import type { ChecklistItem, ChecklistTemplate } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  items: ChecklistItem[];
  templates: ChecklistTemplate[];
  checks: Record<string, boolean>;
  busy: boolean;
  isToday: boolean;
  nowHm: string;
  onAction: (payload: Record<string, unknown>) => void;
};

function isInProgress(nowHm: string, startTime: string, endTime: string) {
  return Boolean(startTime && endTime && nowHm >= startTime && nowHm < endTime);
}

export function DailyChecklist({
  items,
  templates,
  checks,
  busy,
  isToday,
  nowHm,
  onAction,
}: Props) {
  const [managing, setManaging] = useState(false);
  const [label, setLabel] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");

  const activeByTemplate = new Map(items.map((item) => [item.templateId, item]));
  const sorted = [...items].sort((a, b) =>
    (a.startTime || "99:99").localeCompare(b.startTime || "99:99"),
  );
  const doneCount = items.filter((item) => checks[checklistCheckKey(item.id)])
    .length;

  function submitTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) return;
    onAction({
      action: "add_checklist_template",
      label: trimmed,
      startTime,
      endTime,
    });
    setLabel("");
    setStartTime("");
    setEndTime("");
  }

  return (
    <section
      aria-label="오늘의 점검"
      className="mx-5 mb-3 rounded-2xl bg-white p-3.5 shadow-[0_1px_3px_rgba(25,31,40,0.06)] ring-1 ring-[#E5E8EB] dark:bg-[#1E232B] dark:ring-white/10"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ListChecks className="size-4 text-[#3182F6]" />
          <h2 className="text-[13px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
            오늘의 점검
          </h2>
          {items.length > 0 ? (
            <span className="rounded-full bg-[#EDF5FF] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#3182F6] dark:bg-[#1E2C40] dark:text-[#7BB4FF]">
              {doneCount}/{items.length}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setManaging((v) => !v)}
          aria-pressed={managing}
          className={cn(
            "h-7 rounded-lg px-2.5 text-[11px] font-bold transition-colors",
            managing
              ? "bg-[#191F28] text-white"
              : "bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB] dark:bg-[#262C36] dark:text-[#B0B8C1]",
          )}
        >
          {managing ? "닫기" : "점검 고르기"}
        </button>
      </div>

      {sorted.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5">
          {sorted.map((item) => {
            const key = checklistCheckKey(item.id);
            const done = Boolean(checks[key]);
            const live =
              isToday &&
              !done &&
              isInProgress(nowHm, item.startTime, item.endTime);
            const timeText = formatChecklistTime(item.startTime, item.endTime);
            return (
              <li key={item.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAction({
                      action: "set_routine_checks",
                      checks: { [key]: !done },
                    })
                  }
                  aria-pressed={done}
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors active:scale-[0.99] disabled:opacity-50",
                    done
                      ? "bg-[#F2F4F6] text-[#8B95A1] dark:bg-[#262C36] dark:text-[#6B7684]"
                      : "bg-[#F7F8FA] text-[#191F28] hover:bg-[#EEF5FF] dark:bg-[#262C36] dark:text-[#F2F4F6]",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors",
                      done
                        ? "border-[#3182F6] bg-[#3182F6] text-white"
                        : "border-[#C9D1DA] bg-white dark:border-[#4E5968] dark:bg-transparent",
                    )}
                  >
                    {done ? <Check className="size-3 stroke-[3]" /> : null}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-[13px] font-semibold",
                      done && "line-through",
                    )}
                  >
                    {item.label}
                  </span>
                  {timeText ? (
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                        live
                          ? "bg-[#6E44FF] text-white"
                          : "bg-white text-[#3182F6] shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:bg-[#1E232B] dark:text-[#86B6FF]",
                      )}
                    >
                      {live ? (
                        <span className="size-1.5 animate-pulse rounded-full bg-white" />
                      ) : null}
                      {timeText}
                    </span>
                  ) : null}
                </button>
                {managing ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onAction({
                        action: "deactivate_checklist",
                        itemId: item.id,
                      })
                    }
                    aria-label={`${item.label} 오늘 목록에서 빼기`}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-[#8B95A1] hover:bg-[#F2F4F6] hover:text-[#191F28] disabled:opacity-50"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : !managing ? (
        <p className="mt-2 text-[12px] leading-relaxed text-[#8B95A1]">
          오늘 해야 할 점검을 골라 활성화하면 여기에 나타나요.
        </p>
      ) : null}

      {managing ? (
        <div className="mt-3 space-y-2.5 border-t border-[#F2F4F6] pt-3 dark:border-white/10">
          {templates.length === 0 ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-[12px] text-[#8B95A1]">
                등록된 점검 항목이 없어요. 예시 항목을 추가하거나 직접 만들어 보세요.
              </p>
              <Button
                type="button"
                disabled={busy}
                onClick={() => onAction({ action: "seed_checklist_templates" })}
                className="h-8 rounded-lg bg-[#EDF5FF] px-3 text-[12px] font-bold text-[#3182F6] hover:bg-[#E1EEFF]"
              >
                예시 항목 추가
              </Button>
            </div>
          ) : (
            <ul className="space-y-1">
              {templates.map((template) => {
                const active = activeByTemplate.get(template.id);
                const timeText = formatChecklistTime(
                  template.startTime,
                  template.endTime,
                );
                return (
                  <li key={template.id} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      aria-pressed={Boolean(active)}
                      onClick={() =>
                        active
                          ? onAction({
                              action: "deactivate_checklist",
                              itemId: active.id,
                            })
                          : onAction({
                              action: "activate_checklist",
                              templateId: template.id,
                            })
                      }
                      className={cn(
                        "flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors disabled:opacity-50",
                        active
                          ? "bg-[#EDF5FF] text-[#1B64DA] dark:bg-[#1C2D45] dark:text-[#7BB4FF]"
                          : "bg-[#F7F8FA] text-[#191F28] hover:bg-[#EEF5FF] dark:bg-[#262C36] dark:text-[#F2F4F6]",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-[5px] border-2",
                          active
                            ? "border-[#3182F6] bg-[#3182F6] text-white"
                            : "border-[#C9D1DA] bg-white dark:border-[#4E5968] dark:bg-transparent",
                        )}
                      >
                        {active ? <Check className="size-2.5 stroke-[3]" /> : null}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                        {template.label}
                      </span>
                      {timeText ? (
                        <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#8B95A1]">
                          {timeText}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `'${template.label}' 항목을 삭제할까요? 이미 활성화된 날짜의 기록은 그대로 남아요.`,
                          )
                        ) {
                          onAction({
                            action: "delete_checklist_template",
                            templateId: template.id,
                          });
                        }
                      }}
                      aria-label={`${template.label} 삭제`}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-[#B0B8C1] hover:bg-[#FDECEC] hover:text-[#E5484D] disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <form onSubmit={submitTemplate} className="flex flex-wrap items-center gap-1.5">
            <Input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="새 점검 항목"
              maxLength={40}
              className="h-9 min-w-0 flex-1 rounded-lg border-0 bg-[#F2F4F6] px-3 text-[13px] text-[#191F28] shadow-none placeholder:text-[#B0B8C1] focus-visible:ring-[#3182F6]/30"
              aria-label="새 점검 항목 이름"
            />
            <Input
              type="time"
              value={startTime}
              onChange={(event) => {
                setStartTime(event.target.value);
                if (!event.target.value) setEndTime("");
              }}
              className="h-9 w-[6.4rem] rounded-lg border-0 bg-[#F2F4F6] px-2 text-[12px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#3182F6]/30"
              aria-label="점검 시작 시각"
            />
            <Input
              type="time"
              value={endTime}
              disabled={!startTime}
              onChange={(event) => setEndTime(event.target.value)}
              className="h-9 w-[6.4rem] rounded-lg border-0 bg-[#F2F4F6] px-2 text-[12px] tabular-nums text-[#191F28] shadow-none focus-visible:ring-[#3182F6]/30 disabled:opacity-50"
              aria-label="점검 종료 시각"
            />
            <Button
              type="submit"
              disabled={busy || !label.trim()}
              aria-label="점검 항목 추가"
              className="h-9 shrink-0 rounded-lg bg-[#3182F6] px-3 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
            >
              <Plus className="size-4" />
              추가
            </Button>
          </form>
        </div>
      ) : null}
    </section>
  );
}
