"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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
  Trash2,
} from "lucide-react";
import {
  HalfHourTimeInput,
  normalizeHalfHourTime,
} from "@/components/half-hour-time-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatChecklistTime } from "@/lib/checklist";
import { fetchDay, postDay } from "@/lib/client-api";
import { todayKeyKst } from "@/lib/time";
import type {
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
  /** 해당 날짜에 채널관리 할 일이 이미 있음 */
  alreadyRegistered?: boolean;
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
    out[d.date] = {
      checked: false,
      startTime: "",
      endTime: "",
      alreadyRegistered: false,
    };
  }
  return out;
}

function channelRowFromDayLog(log: Awaited<ReturnType<typeof fetchDay>> | null): RowDraft {
  const task = log?.tasks.find((t) => t.title === CHANNEL_TITLE);
  if (!task?.scheduledTime) {
    return {
      checked: false,
      startTime: "",
      endTime: "",
      alreadyRegistered: false,
    };
  }
  return {
    checked: false,
    startTime: normalizeHalfHourTime(task.scheduledTime),
    endTime: task.scheduledEndTime
      ? normalizeHalfHourTime(task.scheduledEndTime)
      : "",
    alreadyRegistered: true,
  };
}

function formatCadenceLabel(rule: RecurringTaskRule): string {
  if (rule.cadence === "daily") return "매일";
  if (rule.cadence === "weekdays") return "평일";
  if (rule.cadence === "monthly") {
    const days = rule.monthDays?.slice().sort((a, b) => a - b) ?? [];
    return days.length > 0
      ? `매월 ${days.map((d) => `${d}일`).join("·")}`
      : "매월";
  }
  const names = rule.weekdays
    .filter((d) => d >= 1 && d <= 7)
    .map((d) => DOW_KO[d - 1]);
  return names.length > 0 ? `매주 ${names.join("·")}` : "매주";
}

export function SettingsQuickTasks({ day, onDayChange, setError }: Props) {
  const anchorDate = day?.date || todayKeyKst();
  const recurringTasks: RecurringTaskRule[] = day?.recurringTasks ?? [];

  const [weekOpen, setWeekOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // 채널관리 주간 등록
  const [weekOffset, setWeekOffset] = useState(0);
  const [includeWeekend, setIncludeWeekend] = useState(false);
  const [weekDrafts, setWeekDrafts] = useState<Record<string, RowDraft>>(() =>
    emptyWeekDrafts(buildWeekDays(anchorDate, 0)),
  );
  const [weekSavedNotice, setWeekSavedNotice] = useState<string | null>(null);
  const [weekLoading, setWeekLoading] = useState(false);

  // 정기 할 일(반복)
  const [recTitle, setRecTitle] = useState("");
  const [recCadence, setRecCadence] = useState<RecurringCadence>("daily");
  const [recWeekdays, setRecWeekdays] = useState<number[]>([1]);
  const [recMonthDays, setRecMonthDays] = useState<number[]>([1]);
  const [recStart, setRecStart] = useState("");
  const [recEnd, setRecEnd] = useState("");

  const weekDays = useMemo(
    () => buildWeekDays(anchorDate, weekOffset),
    [anchorDate, weekOffset],
  );
  const visibleWeekDays = useMemo(
    () => (includeWeekend ? weekDays : weekDays.slice(0, 5)),
    [weekDays, includeWeekend],
  );
  const selectedWeekRows = visibleWeekDays.filter((d) => {
    const row = weekDrafts[d.date];
    return row?.checked && !row.alreadyRegistered;
  });

  const loadWeekDrafts = useCallback(async (days: ReturnType<typeof buildWeekDays>) => {
    setWeekLoading(true);
    try {
      const logs = await Promise.all(
        days.map((d) => fetchDay(d.date).catch(() => null)),
      );
      const next: Record<string, RowDraft> = {};
      for (let i = 0; i < days.length; i++) {
        const d = days[i]!;
        next[d.date] = channelRowFromDayLog(logs[i] ?? null);
      }
      setWeekDrafts(next);
    } finally {
      setWeekLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!weekOpen) return;
    void loadWeekDrafts(weekDays);
  }, [weekOpen, weekDays, loadWeekDrafts]);

  function shiftWeek(nextOffset: number) {
    setWeekOffset(nextOffset);
    setWeekSavedNotice(null);
    const days = buildWeekDays(anchorDate, nextOffset);
    setWeekDrafts(emptyWeekDrafts(days));
    void loadWeekDrafts(days);
  }

  function copyFirstTimeToChecked() {
    const source = visibleWeekDays
      .map((d) => weekDrafts[d.date])
      .find((draft) => draft?.checked && draft.startTime);
    if (!source) return;
    setWeekDrafts((prev) => {
      const next = { ...prev };
      for (const d of visibleWeekDays) {
        const row = next[d.date];
        if (row?.checked && !row.alreadyRegistered) {
          next[d.date] = {
            ...row,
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
    await loadWeekDrafts(weekDays);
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
    if (recCadence === "monthly" && recMonthDays.length === 0) return;
    const next = await runDayMutation({
      action: "add_recurring_task",
      title: trimmed,
      cadence: recCadence,
      weekdays: recCadence === "weekly" ? recWeekdays : [],
      monthDays: recCadence === "monthly" ? recMonthDays : [],
      startTime: recStart,
      endTime: recStart ? recEnd : "",
    });
    if (next) {
      setRecTitle("");
      setRecStart("");
      setRecEnd("");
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
            <CalendarRange className="size-3.5 text-[var(--totd-accent-ink)]" />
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
          <div className="mt-2 space-y-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--card)]">
            <p className="text-[12px] leading-relaxed text-[#6B7684]">
              주간 스케줄이 나오면 날짜별로 다른{" "}
              <strong className="font-bold text-[var(--totd-accent-ink)]">채널관리</strong>{" "}
              시간대를 한 번에 미리 입력해 둘 수 있어요. 시간을 적으면 해당
              날짜가 자동 선택되고,{" "}
              <strong className="font-bold text-[var(--totd-accent-ink)]">피드백</strong>도
              같이 들어가요. 옵카는 출근한 근무일에 자동으로 붙어요.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftWeek(weekOffset - 1)}
                  aria-label="이전 주"
                  className="grid size-7 place-items-center rounded-lg bg-[var(--totd-gray-100)] text-[#4E5968] hover:bg-[var(--totd-border)]"
                >
                  <ChevronLeft className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftWeek(0)}
                  className={cn(
                    "h-7 rounded-lg px-2.5 text-[11px] font-bold",
                    weekOffset === 0
                      ? "bg-[var(--totd-accent)] text-white"
                      : "bg-[var(--totd-gray-100)] text-[#4E5968]",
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
                      ? "bg-[var(--totd-accent)] text-white"
                      : "bg-[var(--totd-gray-100)] text-[#4E5968]",
                  )}
                >
                  다음 주
                </button>
                <button
                  type="button"
                  onClick={() => shiftWeek(weekOffset + 1)}
                  aria-label="다음 주 이동"
                  className="grid size-7 place-items-center rounded-lg bg-[var(--totd-gray-100)] text-[#4E5968] hover:bg-[var(--totd-border)]"
                >
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={copyFirstTimeToChecked}
                  title="선택된 첫 번째 날짜의 시간을 나머지 선택된 날짜에 복사"
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--totd-accent-soft)] px-2 text-[11px] font-bold text-[var(--totd-accent-ink)] hover:bg-[var(--totd-accent-soft)]"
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
                      : "bg-[var(--totd-gray-100)] text-[#4E5968]",
                  )}
                >
                  주말
                </button>
              </div>
            </div>

            {weekLoading ? (
              <p className="text-center text-[11px] font-medium text-[#8B95A1]">
                이번 주 일정 불러오는 중…
              </p>
            ) : null}

            <ul className="space-y-1.5">
              {visibleWeekDays.map((d) => {
                const draft = weekDrafts[d.date] ?? {
                  checked: false,
                  startTime: "",
                  endTime: "",
                  alreadyRegistered: false,
                };
                const isTodayRow = d.date === anchorDate;
                const isRegistered = Boolean(draft.alreadyRegistered);
                return (
                  <li
                    key={d.date}
                    className={cn(
                      "flex flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition-colors",
                      isRegistered
                        ? "bg-[#E8F6F0] ring-1 ring-[#1D8560]/25 dark:bg-[#1A2B24]"
                        : draft.checked
                          ? "bg-[var(--totd-accent-soft)] ring-1 ring-[var(--totd-accent)]/35 dark:bg-[var(--totd-soft)]"
                          : "bg-[var(--totd-gray-50)] dark:bg-[var(--totd-hover)]",
                    )}
                  >
                    <button
                      type="button"
                      disabled={isRegistered}
                      onClick={() => {
                        if (isRegistered) return;
                        setWeekDrafts((prev) => ({
                          ...prev,
                          [d.date]: { ...draft, checked: !draft.checked },
                        }));
                      }}
                      aria-pressed={isRegistered ? true : draft.checked}
                      className="flex min-w-[5.8rem] items-center gap-1.5 text-left disabled:cursor-default"
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-[5px] border-2",
                          isRegistered
                            ? "border-[#1D8560] bg-[#1D8560] text-white"
                            : draft.checked
                              ? "border-[var(--totd-accent)] bg-[var(--totd-accent)] text-white"
                              : "border-[#C9D1DA] bg-white dark:border-[#4E5968] dark:bg-transparent",
                        )}
                      >
                        {isRegistered || draft.checked ? (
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
                            ? "text-[var(--totd-accent)]"
                            : d.dow === "일"
                              ? "text-[#E5484D]"
                              : "text-[#6B7684]",
                        )}
                      >
                        ({d.dow})
                      </span>
                      {isTodayRow ? (
                        <span className="rounded bg-[var(--totd-accent)]/15 px-1 text-[9px] font-extrabold text-[var(--totd-accent-ink)]">
                          오늘
                        </span>
                      ) : null}
                      {isRegistered ? (
                        <span className="rounded bg-[#1D8560]/12 px-1 text-[9px] font-extrabold text-[#1D8560]">
                          등록됨
                        </span>
                      ) : null}
                    </button>
                    <div className="ml-auto flex items-center gap-1">
                      <HalfHourTimeInput
                        value={draft.startTime}
                        disabled={isRegistered}
                        onChange={(val) => {
                          if (isRegistered) return;
                          setWeekDrafts((prev) => ({
                            ...prev,
                            [d.date]: {
                              ...draft,
                              checked: val ? true : draft.checked,
                              startTime: val,
                              endTime: val ? draft.endTime : "",
                              alreadyRegistered: false,
                            },
                          }));
                        }}
                        aria-label={`${d.md} 채널관리 시작 시각`}
                      />
                      <span className="text-[10px] font-bold text-[var(--totd-accent-ink)]">
                        ~
                      </span>
                      <HalfHourTimeInput
                        value={draft.endTime}
                        disabled={isRegistered || !draft.startTime}
                        onChange={(val) => {
                          if (isRegistered) return;
                          setWeekDrafts((prev) => ({
                            ...prev,
                            [d.date]: { ...draft, endTime: val },
                          }));
                        }}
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
              className="h-10 w-full rounded-xl bg-[var(--totd-accent)] text-[13px] font-bold text-white hover:bg-[var(--totd-blue-press)]"
            >
              {selectedWeekRows.length > 0
                ? `${CHANNEL_TITLE} ${selectedWeekRows.length}일치 등록`
                : "날짜와 시간을 입력해 주세요"}
            </Button>

            {weekSavedNotice ? (
              <p className="rounded-xl bg-[var(--totd-accent-soft)] px-3 py-2 text-[12px] font-semibold text-[var(--totd-accent-ink)]">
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
            <Repeat className="size-3.5 text-[var(--totd-accent)]" />
            정기 할 일 (반복)
            <span className="rounded-full bg-[var(--totd-gray-100)] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7684]">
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
          <div className="mt-2 space-y-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--card)]">
            <p className="text-[12px] leading-relaxed text-[#6B7684]">
              매일·평일·매주·매월 정해진 날마다 자동으로 오늘 할 일에 올라가요.
              시작 시각이나 시간 범위(예: 10:00~11:00)를 넣어 두면 알림과 진행
              중 강조도 함께 동작해요.
            </p>

            <form
              onSubmit={(event) => void handleAddRecurring(event)}
              className="space-y-2 rounded-xl bg-[var(--totd-gray-50)] p-3 dark:bg-[var(--totd-hover)]"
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
                    { id: "monthly", label: "매월 날짜" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRecCadence(opt.id)}
                    className={cn(
                      "h-7 flex-1 rounded-lg text-[11px] font-bold transition-colors",
                      recCadence === opt.id
                        ? "bg-[var(--totd-accent)] text-white"
                        : "bg-white text-[#4E5968] hover:bg-[var(--totd-soft)]",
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
                            ? "bg-[var(--totd-accent)] text-white"
                            : "bg-white text-[#6B7684] hover:bg-[var(--totd-soft)]",
                        )}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {recCadence === "monthly" ? (
                <MonthDayGrid
                  selected={recMonthDays}
                  onChange={setRecMonthDays}
                />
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
                    (recCadence === "weekly" && recWeekdays.length === 0) ||
                    (recCadence === "monthly" && recMonthDays.length === 0)
                  }
                  className="ml-auto h-8 rounded-lg bg-[var(--totd-accent)] px-3 text-[12px] font-bold text-white hover:bg-[var(--totd-blue-press)]"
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
                          ? "bg-[var(--totd-gray-50)] dark:bg-[var(--totd-hover)]"
                          : "bg-[var(--totd-gray-50)]/60 opacity-60 dark:bg-[var(--totd-hover)]/60",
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
                              ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]"
                              : "bg-[var(--totd-border)] text-[#6B7684]",
                          )}
                        >
                          {formatCadenceLabel(rule)}
                        </span>
                        {timeText ? (
                          <span className="rounded-full bg-[var(--totd-accent-soft)] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[var(--totd-accent-ink)]">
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

    </>
  );
}

function MonthDayGrid({
  selected,
  onChange,
}: {
  selected: number[];
  onChange: (next: number[]) => void;
}) {
  function toggle(day: number) {
    onChange(
      selected.includes(day)
        ? selected.filter((d) => d !== day)
        : [...selected, day].sort((a, b) => a - b),
    );
  }
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold text-[#6B7684]">
        매달 이 날짜에 등록 (복수 선택 가능)
      </p>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
          const active = selected.includes(day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => toggle(day)}
              aria-pressed={active}
              className={cn(
                "h-7 rounded-lg text-[10px] font-bold tabular-nums transition-colors",
                active
                  ? "bg-[var(--totd-accent)] text-white"
                  : "bg-white text-[#6B7684] hover:bg-[var(--totd-soft)]",
              )}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}
