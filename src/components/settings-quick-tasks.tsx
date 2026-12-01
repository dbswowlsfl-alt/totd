"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatChecklistTime } from "@/lib/checklist";
import { postDay } from "@/lib/client-api";
import { todayKeyKst } from "@/lib/time";
import type {
  ChecklistTemplate,
  DayLog,
  RecurringCadence,
  RecurringTaskRule,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  day: DayLog | null;
  onDayChange: (next: DayLog) => void;
  setError: (message: string | null) => void;
};

type RowDraft = {
  checked: boolean;
  startTime: string;
  endTime: string;
};

const DOW_KO = ["월", "화", "수", "목", "금", "토", "일"] as const;
const CHANNEL_TITLE = "채널관리";

function buildWeekDays(anchorDate: string, weekOffset: number) {
  const [y, m, d] = anchorDate.split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const monOffset = (base.getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(
      Date.UTC(y, m - 1, d - monOffset + weekOffset * 7 + i),
    );
    const yyyy = cur.getUTCFullYear();
    const mm = String(cur.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(cur.getUTCDate()).padStart(2, "0");
    return {
      date: `${yyyy}-${mm}-${dd}`,
      md: `${mm}.${dd}`,
      dow: DOW_KO[i],
      isWeekend: i >= 5,
    };
  });
}

function emptyWeekDrafts(
  days: ReturnType<typeof buildWeekDays>,
): Record<string, RowDraft> {
  const out: Record<string, RowDraft> = {};
  for (const d of days) {
    out[d.date] = { checked: false, startTime: "", endTime: "" };
  }
  return out;
}

function formatCadenceLabel(rule: RecurringTaskRule): string {
  if (rule.cadence === "daily") return "매일";
  if (rule.cadence === "weekdays") return "평일";
  const names = rule.weekdays
    .filter((d) => d >= 1 && d <= 7)
    .map((d) => DOW_KO[d - 1]);
  return names.length > 0 ? `매주 ${names.join("·")}` : "매주";
}

export function SettingsQuickTasks({ day, onDayChange, setError }: Props) {
  const anchorDate = day?.date || todayKeyKst();
  const templates: ChecklistTemplate[] = day?.checklistTemplates ?? [];
  const recurringTasks: RecurringTaskRule[] = day?.recurringTasks ?? [];

  const [weekOpen, setWeekOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // 채널관리 주간 등록
  const [weekOffset, setWeekOffset] = useState(0);
  const [includeWeekend, setIncludeWeekend] = useState(false);
  const [weekDrafts, setWeekDrafts] = useState<Record<string, RowDraft>>(() =>
    emptyWeekDrafts(buildWeekDays(anchorDate, 0)),
  );
  const [weekSavedNotice, setWeekSavedNotice] = useState<string | null>(null);

  // 정기 할 일(반복)
  const [recTitle, setRecTitle] = useState("");
  const [recCadence, setRecCadence] = useState<RecurringCadence>("daily");
  const [recWeekdays, setRecWeekdays] = useState<number[]>([1]);
  const [recStart, setRecStart] = useState("");
  const [recEnd, setRecEnd] = useState("");

  // 자주 하는 일 버블
  const [newLabel, setNewLabel] = useState("");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newAskTime, setNewAskTime] = useState(false);

  const weekDays = useMemo(
    () => buildWeekDays(anchorDate, weekOffset),
    [anchorDate, weekOffset],
  );
  const visibleWeekDays = useMemo(
    () => (includeWeekend ? weekDays : weekDays.slice(0, 5)),
    [weekDays, includeWeekend],
  );
  const selectedWeekRows = visibleWeekDays.filter(
    (d) => weekDrafts[d.date]?.checked,
  );

  function shiftWeek(nextOffset: number) {
    setWeekOffset(nextOffset);
    setWeekDrafts(emptyWeekDrafts(buildWeekDays(anchorDate, nextOffset)));
    setWeekSavedNotice(null);
  }

  function copyFirstTimeToChecked() {
    const source = visibleWeekDays
      .map((d) => weekDrafts[d.date])
      .find((draft) => draft?.checked && draft.startTime);
    if (!source) return;
    setWeekDrafts((prev) => {
      const next = { ...prev };
      for (const d of visibleWeekDays) {
        if (next[d.date]?.checked) {
          next[d.date] = {
            ...next[d.date],
            startTime: source.startTime,
            endTime: source.endTime,
          };
        }
      }
      return next;
    });
  }

  async function runDayMutation(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const next = await postDay({ date: anchorDate, ...payload });
      onDayChange(next);
      return next;
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function submitWeekBatch() {
    if (selectedWeekRows.length === 0) return;
    const items = selectedWeekRows.map((d) => {
      const draft = weekDrafts[d.date];
      return {
        targetDay: d.date,
        title: CHANNEL_TITLE,
        scheduledTime: draft?.startTime ?? "",
        scheduledEndTime: draft?.startTime ? draft?.endTime ?? "" : "",
      };
    });
    const next = await runDayMutation({ action: "add_tasks_batch", items });
    if (!next) return;
    const firstMd = selectedWeekRows[0].md;
    const lastMd = selectedWeekRows[selectedWeekRows.length - 1].md;
    const rangeLabel =
      selectedWeekRows.length === 1 ? firstMd : `${firstMd}~${lastMd}`;
    setWeekSavedNotice(
      `${CHANNEL_TITLE} ${items.length}일치 등록 완료 (${rangeLabel})`,
    );
    setWeekDrafts(emptyWeekDrafts(weekDays));
  }

  function toggleWeekday(isoDay: number) {
    setRecWeekdays((prev) =>
      prev.includes(isoDay)
        ? prev.filter((d) => d !== isoDay)
        : [...prev, isoDay].sort((a, b) => a - b),
    );
  }

  async function handleAddRecurring(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = recTitle.trim();
    if (!trimmed) return;
    if (recCadence === "weekly" && recWeekdays.length === 0) return;
    const next = await runDayMutation({
      action: "add_recurring_task",
      title: trimmed,
      cadence: recCadence,
      weekdays: recCadence === "weekly" ? recWeekdays : [],
      startTime: recStart,
      endTime: recStart ? recEnd : "",
    });
    if (next) {
      setRecTitle("");
      setRecStart("");
      setRecEnd("");
    }
  }

  async function handleAddBubble(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    const next = await runDayMutation({
      action: "add_checklist_template",
      label: trimmed,
      taskTitle: newTaskTitle.trim() || trimmed,
      askTime: newAskTime,
      startTime: "",
      endTime: "",
    });
    if (next) {
      setNewLabel("");
      setNewTaskTitle("");
      setNewAskTime(false);
    }
  }

  return (
    <>
      <section className="mt-6">
        <button
          type="button"
          onClick={() => setWeekOpen((v) => !v)}
          aria-expanded={weekOpen}
          className="flex w-full items-center justify-between py-1 text-left"
        >
          <h2 className="flex items-center gap-1.5 text-[13px] font-bold tracking-wide text-[#8B95A1]">
            <CalendarRange className="size-3.5 text-[#6E44FF]" />
            채널관리 주간 등록
          </h2>
          <ChevronDown
            className={cn(
              "size-4 text-[#8B95A1] transition-transform duration-200",
              weekOpen && "rotate-180",
            )}
          />
        </button>

        {weekOpen ? (
          <div className="mt-2 space-y-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#1E232B]">
            <p className="text-[12px] leading-relaxed text-[#6B7684]">
              주간 스케줄이 나오면 날짜별로 다른{" "}
              <strong className="font-bold text-[#6E44FF]">채널관리</strong>{" "}
              시간대를 한 번에 미리 입력해 둘 수 있어요. 시간을 적으면 해당
              날짜가 자동 선택돼요.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftWeek(weekOffset - 1)}
                  aria-label="이전 주"
                  className="grid size-7 place-items-center rounded-lg bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB]"
                >
                  <ChevronLeft className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftWeek(0)}
                  className={cn(
                    "h-7 rounded-lg px-2.5 text-[11px] font-bold",
                    weekOffset === 0
                      ? "bg-[#6E44FF] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
                  )}
                >
                  이번 주
                </button>
                <button
                  type="button"
                  onClick={() => shiftWeek(1)}
                  className={cn(
                    "h-7 rounded-lg px-2.5 text-[11px] font-bold",
                    weekOffset === 1
                      ? "bg-[#6E44FF] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
                  )}
                >
                  다음 주
                </button>
                <button
                  type="button"
                  onClick={() => shiftWeek(weekOffset + 1)}
                  aria-label="다음 주 이동"
                  className="grid size-7 place-items-center rounded-lg bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB]"
                >
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={copyFirstTimeToChecked}
                  title="선택된 첫 번째 날짜의 시간을 나머지 선택된 날짜에 복사"
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#F3EEFF] px-2 text-[11px] font-bold text-[#6E44FF] hover:bg-[#EAE0FF]"
                >
                  <Copy className="size-3" />
                  시간 복사
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeWeekend((v) => !v)}
                  aria-pressed={includeWeekend}
                  className={cn(
                    "h-7 rounded-lg px-2 text-[11px] font-bold",
                    includeWeekend
                      ? "bg-[#191F28] text-white"
                      : "bg-[#F2F4F6] text-[#4E5968]",
                  )}
                >
                  주말
                </button>
              </div>
            </div>

            <ul className="space-y-1.5">
              {visibleWeekDays.map((d) => {
                const draft = weekDrafts[d.date] ?? {
                  checked: false,
                  startTime: "",
                  endTime: "",
                };
                const isTodayRow = d.date === anchorDate;
                return (
                  <li
                    key={d.date}
                    className={cn(
                      "flex flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition-colors",
                      draft.checked
                        ? "bg-[#F8F5FF] ring-1 ring-[#6E44FF]/35 dark:bg-[#2B273A]"
                        : "bg-[#F7F8FA] dark:bg-[#262C36]",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setWeekDrafts((prev) => ({
                          ...prev,
                          [d.date]: { ...draft, checked: !draft.checked },
                        }))
                      }
                      aria-pressed={draft.checked}
                      className="flex min-w-[5.8rem] items-center gap-1.5 text-left"
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-[5px] border-2",
                          draft.checked
                            ? "border-[#6E44FF] bg-[#6E44FF] text-white"
                            : "border-[#C9D1DA] bg-white dark:border-[#4E5968] dark:bg-transparent",
                        )}
                      >
                        {draft.checked ? (
                          <Check className="size-2.5 stroke-[3]" />
                        ) : null}
                      </span>
                      <span className="text-[12px] font-bold tabular-nums text-[#191F28] dark:text-[#F2F4F6]">
                        {d.md}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-bold",
                          d.dow === "토"
                            ? "text-[#3182F6]"
                            : d.dow === "일"
                              ? "text-[#E5484D]"
                              : "text-[#6B7684]",
                        )}
                      >
                        ({d.dow})
                      </span>
                      {isTodayRow ? (
                        <span className="rounded bg-[#6E44FF]/15 px-1 text-[9px] font-extrabold text-[#6E44FF]">
                          오늘
                        </span>
                      ) : null}
                    </button>
                    <div className="ml-auto flex items-center gap-1">
                      <Input
                        type="time"
                        value={draft.startTime}
                        onChange={(event) => {
                          const val = event.target.value;
                          setWeekDrafts((prev) => ({
                            ...prev,
                            [d.date]: {
                              checked: val ? true : draft.checked,
                              startTime: val,
                              endTime: val ? draft.endTime : "",
                            },
                          }));
                        }}
                        className="h-7 w-[6.1rem] rounded-lg border-0 bg-white px-1.5 text-[11px] tabular-nums shadow-none"
                        aria-label={`${d.md} 채널관리 시작 시각`}
                      />
                      <span className="text-[10px] font-bold text-[#9B8AFB]">
                        ~
                      </span>
                      <Input
                        type="time"
                        value={draft.endTime}
                        disabled={!draft.startTime}
                        onChange={(event) =>
                          setWeekDrafts((prev) => ({
                            ...prev,
                            [d.date]: { ...draft, endTime: event.target.value },
                          }))
                        }
                        className="h-7 w-[6.1rem] rounded-lg border-0 bg-white px-1.5 text-[11px] tabular-nums shadow-none disabled:opacity-40"
                        aria-label={`${d.md} 채널관리 종료 시각`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            <Button
              type="button"
              disabled={busy || selectedWeekRows.length === 0}
              onClick={() => void submitWeekBatch()}
              className="h-10 w-full rounded-xl bg-[#6E44FF] text-[13px] font-bold text-white hover:bg-[#5B32E6]"
            >
              {selectedWeekRows.length > 0
                ? `${CHANNEL_TITLE} ${selectedWeekRows.length}일치 등록`
                : "날짜와 시간을 입력해 주세요"}
            </Button>

            {weekSavedNotice ? (
              <p className="rounded-xl bg-[#F3EEFF] px-3 py-2 text-[12px] font-semibold text-[#6E44FF]">
                {weekSavedNotice}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setRecurringOpen((v) => !v)}
          aria-expanded={recurringOpen}
          className="flex w-full items-center justify-between py-1 text-left"
        >
          <h2 className="flex items-center gap-1.5 text-[13px] font-bold tracking-wide text-[#8B95A1]">
            <Repeat className="size-3.5 text-[#3182F6]" />
            정기 할 일 (반복)
            <span className="rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7684]">
              {recurringTasks.length}
            </span>
          </h2>
          <ChevronDown
            className={cn(
              "size-4 text-[#8B95A1] transition-transform duration-200",
              recurringOpen && "rotate-180",
            )}
          />
        </button>

        {recurringOpen ? (
          <div className="mt-2 space-y-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#1E232B]">
            <p className="text-[12px] leading-relaxed text-[#6B7684]">
              매일·평일·매주 특정 요일마다 자동으로 오늘 할 일에 올라가요. 시작
              시각이나 시간 범위(예: 10:00~11:00)를 넣어 두면 알림과 진행 중
              강조도 함께 동작해요.
            </p>

            <form
              onSubmit={(event) => void handleAddRecurring(event)}
              className="space-y-2 rounded-xl bg-[#F7F8FA] p-3 dark:bg-[#262C36]"
            >
              <Input
                value={recTitle}
                onChange={(event) => setRecTitle(event.target.value)}
                placeholder="정기 할 일 이름 (예: 오픈카톡 문안 발송)"
                maxLength={120}
                className="h-9 rounded-lg border-0 bg-white px-3 text-[13px] shadow-none"
                aria-label="정기 할 일 이름"
              />

              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "daily", label: "매일" },
                    { id: "weekdays", label: "평일" },
                    { id: "weekly", label: "매주 요일" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRecCadence(opt.id)}
                    className={cn(
                      "h-7 flex-1 rounded-lg text-[11px] font-bold transition-colors",
                      recCadence === opt.id
                        ? "bg-[#3182F6] text-white"
                        : "bg-white text-[#4E5968] hover:bg-[#EDF5FF]",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {recCadence === "weekly" ? (
                <div className="grid grid-cols-7 gap-1">
                  {DOW_KO.map((name, idx) => {
                    const iso = idx + 1;
                    const active = recWeekdays.includes(iso);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => toggleWeekday(iso)}
                        aria-pressed={active}
                        className={cn(
                          "h-7 rounded-lg text-[11px] font-bold transition-colors",
                          active
                            ? "bg-[#3182F6] text-white"
                            : "bg-white text-[#6B7684] hover:bg-[#EDF5FF]",
                        )}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#6B7684]">
                  시간 (선택):
                </span>
                <Input
                  type="time"
                  value={recStart}
                  onChange={(event) => {
                    const val = event.target.value;
                    setRecStart(val);
                    if (!val) setRecEnd("");
                  }}
                  className="h-8 w-[6.2rem] rounded-lg border-0 bg-white px-2 text-[11px] tabular-nums shadow-none"
                  aria-label="정기 할 일 시작 시각"
                />
                <span className="text-[11px] font-bold text-[#8B95A1]">~</span>
                <Input
                  type="time"
                  value={recEnd}
                  disabled={!recStart}
                  onChange={(event) => setRecEnd(event.target.value)}
                  className="h-8 w-[6.2rem] rounded-lg border-0 bg-white px-2 text-[11px] tabular-nums shadow-none disabled:opacity-40"
                  aria-label="정기 할 일 종료 시각"
                />
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !recTitle.trim() ||
                    (recCadence === "weekly" && recWeekdays.length === 0)
                  }
                  className="ml-auto h-8 rounded-lg bg-[#3182F6] px-3 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
                >
                  <Plus className="size-3.5" />
                  추가
                </Button>
              </div>
            </form>

            {recurringTasks.length === 0 ? (
              <p className="py-2 text-center text-[12px] text-[#8B95A1]">
                등록된 정기 할 일이 없어요.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {recurringTasks.map((rule) => {
                  const timeText = formatChecklistTime(
                    rule.startTime,
                    rule.endTime,
                  );
                  return (
                    <li
                      key={rule.id}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-xl px-3 py-2",
                        rule.enabled
                          ? "bg-[#F7F8FA] dark:bg-[#262C36]"
                          : "bg-[#F7F8FA]/60 opacity-60 dark:bg-[#262C36]/60",
                      )}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runDayMutation({
                            action: "toggle_recurring_task",
                            ruleId: rule.id,
                            enabled: !rule.enabled,
                          })
                        }
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-left"
                      >
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold",
                            rule.enabled
                              ? "bg-[#EDF5FF] text-[#3182F6]"
                              : "bg-[#E5E8EB] text-[#6B7684]",
                          )}
                        >
                          {formatCadenceLabel(rule)}
                        </span>
                        {timeText ? (
                          <span className="rounded-full bg-[#F3EEFF] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#6E44FF]">
                            {timeText}
                          </span>
                        ) : null}
                        <span className="truncate text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                          {rule.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runDayMutation({
                            action: "delete_recurring_task",
                            ruleId: rule.id,
                          })
                        }
                        aria-label={`${rule.title} 정기 할 일 삭제`}
                        className="grid size-7 shrink-0 place-items-center rounded-lg text-[#B0B8C1] hover:bg-[#FDECEC] hover:text-[#E5484D]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : null}
      </section>

      <section className="mt-6">
        <button
          type="button"
          onClick={() => setManageOpen((v) => !v)}
          aria-expanded={manageOpen}
          className="flex w-full items-center justify-between py-1 text-left"
        >
          <h2 className="flex items-center gap-1.5 text-[13px] font-bold tracking-wide text-[#8B95A1]">
            <Sparkles className="size-3.5 text-[#3182F6]" />
            자주 하는 일 버블
            <span className="rounded-full bg-[#F2F4F6] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7684]">
              {templates.length}
            </span>
          </h2>
          <ChevronDown
            className={cn(
              "size-4 text-[#8B95A1] transition-transform duration-200",
              manageOpen && "rotate-180",
            )}
          />
        </button>

        {manageOpen ? (
          <div className="mt-2 space-y-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#1E232B]">
            <p className="text-[12px] leading-relaxed text-[#6B7684]">
              오늘 탭에 짧게 뜨는 버블 이름과 실제로 등록될 할 일 문구를 따로
              설정할 수 있어요.
            </p>

            <form
              onSubmit={(event) => void handleAddBubble(event)}
              className="space-y-2 rounded-xl bg-[#F7F8FA] p-3 dark:bg-[#262C36]"
            >
              <div className="flex items-center gap-1.5">
                <Input
                  value={newLabel}
                  onChange={(event) => setNewLabel(event.target.value)}
                  placeholder="버튼 이름 (예: 옵카)"
                  maxLength={40}
                  className="h-9 w-[7.5rem] shrink-0 rounded-lg border-0 bg-white px-2.5 text-[12px] shadow-none"
                  aria-label="버블 버튼 이름"
                />
                <Input
                  value={newTaskTitle}
                  onChange={(event) => setNewTaskTitle(event.target.value)}
                  placeholder="실제 할 일 내용 (비우면 버튼 이름)"
                  maxLength={120}
                  className="h-9 min-w-0 flex-1 rounded-lg border-0 bg-white px-2.5 text-[12px] shadow-none"
                  aria-label="실제 입력될 할 일 내용"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setNewAskTime((v) => !v)}
                  aria-pressed={newAskTime}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors",
                    newAskTime
                      ? "bg-[#6E44FF] text-white"
                      : "bg-white text-[#6B7684] hover:bg-[#F3EEFF]",
                  )}
                >
                  <Clock className="size-3" />
                  클릭 시 시간대 지정
                </button>
                <Button
                  type="submit"
                  disabled={busy || !newLabel.trim()}
                  className="h-8 rounded-lg bg-[#3182F6] px-3 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
                >
                  <Plus className="size-3.5" />
                  추가
                </Button>
              </div>
            </form>

            {templates.length === 0 ? (
              <p className="py-2 text-center text-[12px] text-[#8B95A1]">
                등록된 버블이 없어요.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {templates.map((t) => {
                  const full = t.taskTitle || t.label;
                  const differs = full !== t.label;
                  return (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#F7F8FA] px-3 py-2 dark:bg-[#262C36]"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-bold text-[#191F28] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                          {t.label}
                        </span>
                        {differs ? (
                          <span className="truncate text-[12px] text-[#6B7684]">
                            → {full}
                          </span>
                        ) : null}
                        {t.askTime ? (
                          <span className="rounded-full bg-[#F3EEFF] px-2 py-0.5 text-[10px] font-bold text-[#6E44FF]">
                            시간 지정
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runDayMutation({
                            action: "delete_checklist_template",
                            templateId: t.id,
                          })
                        }
                        aria-label={`${t.label} 버블 삭제`}
                        className="grid size-7 shrink-0 place-items-center rounded-lg text-[#B0B8C1] hover:bg-[#FDECEC] hover:text-[#E5484D]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runDayMutation({ action: "reset_checklist_templates" })
              }
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B95A1] hover:text-[#3182F6] disabled:opacity-50"
            >
              <RotateCcw className="size-3" />
              기본 버블로 복원 (옵카 · 피드백 · 채널관리)
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
