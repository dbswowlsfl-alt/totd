"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatChecklistTime } from "@/lib/checklist";
import type { ChecklistTemplate, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type BatchItem = {
  targetDay: string;
  title: string;
  scheduledTime: string;
  scheduledEndTime: string;
};

type Props = {
  dayDate: string;
  todayTasks: Task[];
  templates: ChecklistTemplate[];
  busy: boolean;
  onAddBatch: (items: BatchItem[]) => Promise<void>;
  onTemplateAction: (payload: Record<string, unknown>) => Promise<void>;
};

type PanelMode = "closed" | "today" | "week" | "manage";

type RowDraft = {
  checked: boolean;
  startTime: string;
  endTime: string;
};

const DOW_KO = ["월", "화", "수", "목", "금", "토", "일"] as const;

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

export function QuickTaskPresets({
  dayDate,
  todayTasks,
  templates,
  busy,
  onAddBatch,
  onTemplateAction,
}: Props) {
  const [panel, setPanel] = useState<PanelMode>("closed");
  const [notice, setNotice] = useState<string | null>(null);

  // 오늘 묶음 상태
  const [todayDrafts, setTodayDrafts] = useState<Record<string, RowDraft>>({});

  // 주간 등록 상태
  const [weekTitle, setWeekTitle] = useState("");
  const [weekOffset, setWeekOffset] = useState(0);
  const [includeWeekend, setIncludeWeekend] = useState(false);
  const [weekDrafts, setWeekDrafts] = useState<Record<string, RowDraft>>({});

  // 관리(프리셋 추가) 상태
  const [newLabel, setNewLabel] = useState("");
  const [newStart, setNewStart] = useState("");
  const [newEnd, setNewEnd] = useState("");

  const todayTitleSet = useMemo(
    () => new Set(todayTasks.map((t) => t.title.trim())),
    [todayTasks],
  );

  const weekDays = useMemo(
    () => buildWeekDays(dayDate, weekOffset),
    [dayDate, weekOffset],
  );
  const visibleWeekDays = useMemo(
    () => (includeWeekend ? weekDays : weekDays.slice(0, 5)),
    [weekDays, includeWeekend],
  );

  function showNotice(text: string) {
    setNotice(text);
  }

  function openTodayBatch() {
    if (panel === "today") {
      setPanel("closed");
      return;
    }
    const next: Record<string, RowDraft> = {};
    for (const t of templates) {
      next[t.id] = {
        checked: false,
        startTime: t.startTime,
        endTime: t.endTime,
      };
    }
    setTodayDrafts(next);
    setNotice(null);
    setPanel("today");
  }

  function initWeekDrafts(
    days: ReturnType<typeof buildWeekDays>,
    defaultStart: string,
    defaultEnd: string,
    precheckWorkdays: boolean,
  ) {
    const next: Record<string, RowDraft> = {};
    for (const d of days) {
      next[d.date] = {
        checked: precheckWorkdays && !d.isWeekend,
        startTime: defaultStart,
        endTime: defaultEnd,
      };
    }
    setWeekDrafts(next);
  }

  function openWeekBatch(preferredTemplate?: ChecklistTemplate) {
    if (!preferredTemplate && panel === "week") {
      setPanel("closed");
      return;
    }
    const picked =
      preferredTemplate ??
      templates.find((t) => !t.startTime) ??
      templates[0];
    const start = picked?.startTime ?? "";
    const end = picked?.endTime ?? "";
    const days = buildWeekDays(dayDate, 0);
    setWeekOffset(0);
    setIncludeWeekend(false);
    setWeekTitle(picked?.label ?? "");
    initWeekDrafts(days, start, end, Boolean(start));
    setNotice(null);
    setPanel("week");
  }

  function selectWeekPreset(t: ChecklistTemplate) {
    setWeekTitle(t.label);
    initWeekDrafts(weekDays, t.startTime, t.endTime, Boolean(t.startTime));
  }

  function shiftWeek(nextOffset: number) {
    setWeekOffset(nextOffset);
    const days = buildWeekDays(dayDate, nextOffset);
    const matched = templates.find((t) => t.label === weekTitle.trim());
    initWeekDrafts(
      days,
      matched?.startTime ?? "",
      matched?.endTime ?? "",
      Boolean(matched?.startTime),
    );
  }

  async function handleQuickChipClick(t: ChecklistTemplate) {
    if (busy) return;
    await onAddBatch([
      {
        targetDay: dayDate,
        title: t.label,
        scheduledTime: t.startTime,
        scheduledEndTime: t.endTime,
      },
    ]);
    const timePart = formatChecklistTime(t.startTime, t.endTime);
    showNotice(
      timePart
        ? `'${t.label}' (${timePart}) 할 일에 넣었어요.`
        : `'${t.label}' 할 일에 넣었어요.`,
    );
  }

  const selectedTodayCount = templates.filter(
    (t) => todayDrafts[t.id]?.checked,
  ).length;

  async function submitTodayBatch() {
    const items: BatchItem[] = [];
    for (const t of templates) {
      const draft = todayDrafts[t.id];
      if (!draft?.checked) continue;
      items.push({
        targetDay: dayDate,
        title: t.label,
        scheduledTime: draft.startTime,
        scheduledEndTime: draft.startTime ? draft.endTime : "",
      });
    }
    if (items.length === 0) return;
    await onAddBatch(items);
    setPanel("closed");
    showNotice(`${items.length}개를 오늘 할 일에 넣었어요.`);
  }

  const selectedWeekRows = visibleWeekDays.filter(
    (d) => weekDrafts[d.date]?.checked,
  );

  async function submitWeekBatch() {
    const title = weekTitle.trim();
    if (!title || selectedWeekRows.length === 0) return;
    const items: BatchItem[] = selectedWeekRows.map((d) => {
      const draft = weekDrafts[d.date];
      return {
        targetDay: d.date,
        title,
        scheduledTime: draft?.startTime ?? "",
        scheduledEndTime: draft?.startTime ? draft?.endTime ?? "" : "",
      };
    });
    await onAddBatch(items);
    setPanel("closed");
    const firstMd = selectedWeekRows[0].md;
    const lastMd = selectedWeekRows[selectedWeekRows.length - 1].md;
    const rangeLabel =
      selectedWeekRows.length === 1 ? firstMd : `${firstMd}~${lastMd}`;
    showNotice(`'${title}' ${items.length}일치 등록했어요 (${rangeLabel}).`);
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

  async function submitNewTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    await onTemplateAction({
      action: "add_checklist_template",
      label: trimmed,
      startTime: newStart,
      endTime: newStart ? newEnd : "",
    });
    setNewLabel("");
    setNewStart("");
    setNewEnd("");
  }

  return (
    <div className="px-5 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5">
        <span className="text-[11px] font-bold tracking-tight text-[#8B95A1]">
          자주 하는 일
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={busy || templates.length === 0}
            onClick={openTodayBatch}
            aria-pressed={panel === "today"}
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors disabled:opacity-40",
              panel === "today"
                ? "bg-[#3182F6] text-white"
                : "bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB] dark:bg-[#262C36] dark:text-[#B0B8C1]",
            )}
          >
            <Layers className="size-3" />
            오늘 묶음
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => openWeekBatch()}
            aria-pressed={panel === "week"}
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors disabled:opacity-40",
              panel === "week"
                ? "bg-[#6E44FF] text-white"
                : "bg-[#F3EEFF] text-[#6E44FF] hover:bg-[#EAE0FF] dark:bg-[#2A2340] dark:text-[#B69CFF]",
            )}
          >
            <CalendarRange className="size-3" />
            주간 등록
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setNotice(null);
              setPanel((p) => (p === "manage" ? "closed" : "manage"));
            }}
            aria-pressed={panel === "manage"}
            aria-label="자주 하는 일 관리"
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors disabled:opacity-40",
              panel === "manage"
                ? "bg-[#191F28] text-white"
                : "bg-[#F2F4F6] text-[#4E5968] hover:bg-[#E5E8EB] dark:bg-[#262C36] dark:text-[#B0B8C1]",
            )}
          >
            <Settings2 className="size-3" />
            관리
          </button>
        </div>
      </div>

      {panel === "closed" ? (
        templates.length > 0 ? (
          <div
            className="flex flex-wrap items-center gap-1.5"
            aria-label="자주 하는 일 빠른 추가"
          >
            {templates.map((t) => {
              const alreadyToday = todayTitleSet.has(t.label.trim());
              const timeText = formatChecklistTime(t.startTime, t.endTime);
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickChipClick(t)}
                  title={
                    timeText
                      ? `클릭해서 오늘 할 일에 바로 추가 (${timeText})`
                      : "클릭해서 오늘 할 일에 바로 추가"
                  }
                  className={cn(
                    "inline-flex h-7 max-w-full items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-all active:scale-95 disabled:opacity-50",
                    alreadyToday
                      ? "border-[#D4E7FF] bg-[#EDF5FF] text-[#1B64DA] hover:bg-[#E1EEFF] dark:border-[#2B4160] dark:bg-[#1E2C40] dark:text-[#7BB4FF]"
                      : "border-[#E5E8EB] bg-white text-[#333D4B] hover:border-[#3182F6]/40 hover:bg-[#F7FAFF] dark:border-white/10 dark:bg-[#1E232B] dark:text-[#D5DCE4]",
                  )}
                >
                  {alreadyToday ? (
                    <Check className="size-3 shrink-0 text-[#3182F6]" />
                  ) : (
                    <Plus className="size-3 shrink-0 text-[#8B95A1]" />
                  )}
                  <span className="truncate">{t.label}</span>
                  {timeText ? (
                    <span className="shrink-0 text-[10px] font-bold tabular-nums text-[#6E44FF] dark:text-[#B69CFF]">
                      {timeText}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onTemplateAction({ action: "seed_checklist_templates" })
              }
              className="inline-flex h-7 items-center gap-1 rounded-full bg-[#EDF5FF] px-3 text-[11px] font-bold text-[#3182F6] transition-colors hover:bg-[#E1EEFF] disabled:opacity-50"
            >
              <Sparkles className="size-3" />
              예시 묶음 불러오기
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setPanel("manage")}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-[#F2F4F6] px-3 text-[11px] font-semibold text-[#4E5968] hover:bg-[#E5E8EB]"
            >
              <Plus className="size-3" />
              직접 만들기
            </button>
          </div>
        )
      ) : null}

      {notice && panel === "closed" ? (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl bg-[#EDF5FF] px-3 py-1.5 text-[11px] font-semibold text-[#1B64DA] dark:bg-[#1E2C40] dark:text-[#86B6FF]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="알림 닫기"
            className="rounded p-0.5 hover:bg-white/60"
          >
            <X className="size-3" />
          </button>
        </div>
      ) : null}

      {panel === "today" ? (
        <div className="mt-1.5 space-y-2 rounded-2xl bg-[#F7F9FC] p-3 ring-1 ring-[#E5E8EB] dark:bg-[#1E232B] dark:ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
              오늘 할 일에 묶음 등록
            </p>
            <button
              type="button"
              onClick={() => setPanel("closed")}
              aria-label="닫기"
              className="grid size-6 place-items-center rounded-full text-[#8B95A1] hover:bg-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-[#8B95A1]">
            오늘 할 항목을 체크하고 필요한 시간만 적어서 한 번에 넣어요.
          </p>
          <ul className="space-y-1.5">
            {templates.map((t) => {
              const draft = todayDrafts[t.id] ?? {
                checked: false,
                startTime: t.startTime,
                endTime: t.endTime,
              };
              const alreadyToday = todayTitleSet.has(t.label.trim());
              return (
                <li
                  key={t.id}
                  className={cn(
                    "rounded-xl px-2.5 py-2 transition-colors",
                    draft.checked
                      ? "bg-white ring-1 ring-[#3182F6]/40 dark:bg-[#262C36]"
                      : "bg-white/60 dark:bg-[#222730]",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTodayDrafts((prev) => ({
                          ...prev,
                          [t.id]: { ...draft, checked: !draft.checked },
                        }))
                      }
                      aria-pressed={draft.checked}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded-[5px] border-2",
                          draft.checked
                            ? "border-[#3182F6] bg-[#3182F6] text-white"
                            : "border-[#C9D1DA] bg-white dark:border-[#4E5968] dark:bg-transparent",
                        )}
                      >
                        {draft.checked ? (
                          <Check className="size-2.5 stroke-[3]" />
                        ) : null}
                      </span>
                      <span className="truncate text-[12px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
                        {t.label}
                      </span>
                      {alreadyToday ? (
                        <span className="shrink-0 rounded bg-[#EDF5FF] px-1.5 py-0.5 text-[10px] font-bold text-[#3182F6]">
                          오늘 있음
                        </span>
                      ) : null}
                    </button>
                    <div className="flex items-center gap-1">
                      <Input
                        type="time"
                        value={draft.startTime}
                        onChange={(event) => {
                          const val = event.target.value;
                          setTodayDrafts((prev) => ({
                            ...prev,
                            [t.id]: {
                              checked: val ? true : draft.checked,
                              startTime: val,
                              endTime: val ? draft.endTime : "",
                            },
                          }));
                        }}
                        className="h-7 w-[6.1rem] rounded-lg border-0 bg-[#F2F4F6] px-1.5 text-[11px] tabular-nums shadow-none"
                        aria-label={`${t.label} 시작 시각`}
                      />
                      <span className="text-[10px] font-bold text-[#8B95A1]">
                        ~
                      </span>
                      <Input
                        type="time"
                        value={draft.endTime}
                        disabled={!draft.startTime}
                        onChange={(event) =>
                          setTodayDrafts((prev) => ({
                            ...prev,
                            [t.id]: { ...draft, endTime: event.target.value },
                          }))
                        }
                        className="h-7 w-[6.1rem] rounded-lg border-0 bg-[#F2F4F6] px-1.5 text-[11px] tabular-nums shadow-none disabled:opacity-40"
                        aria-label={`${t.label} 종료 시각`}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            disabled={busy || selectedTodayCount === 0}
            onClick={() => void submitTodayBatch()}
            className="h-9 w-full rounded-xl bg-[#3182F6] text-[13px] font-bold text-white hover:bg-[#1B64DA]"
          >
            {selectedTodayCount > 0
              ? `선택한 ${selectedTodayCount}개 오늘 할 일에 넣기`
              : "넣을 항목을 선택해 주세요"}
          </Button>
        </div>
      ) : null}

      {panel === "week" ? (
        <div className="mt-1.5 space-y-2.5 rounded-2xl bg-[#F8F5FF] p-3 ring-1 ring-[#E4DAFF] dark:bg-[#1F1C2C] dark:ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
              일주일치 일괄 등록
            </p>
            <button
              type="button"
              onClick={() => setPanel("closed")}
              aria-label="닫기"
              className="grid size-6 place-items-center rounded-full text-[#8B95A1] hover:bg-white"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {templates.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {templates.map((t) => {
                const selected = weekTitle.trim() === t.label;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectWeekPreset(t)}
                    className={cn(
                      "h-6 rounded-full px-2.5 text-[11px] font-bold transition-colors",
                      selected
                        ? "bg-[#6E44FF] text-white"
                        : "bg-white text-[#4E5968] hover:bg-[#EFEAFF] dark:bg-[#2B273A] dark:text-[#D5DCE4]",
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <Input
            value={weekTitle}
            onChange={(event) => setWeekTitle(event.target.value)}
            placeholder="할 일 이름 (예: 채널 관리)"
            maxLength={120}
            className="h-9 rounded-xl border-0 bg-white px-3 text-[13px] font-semibold text-[#191F28] shadow-none placeholder:text-[#B0B8C1] focus-visible:ring-[#6E44FF]/30"
            aria-label="주간 등록할 할 일 이름"
          />

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftWeek(weekOffset - 1)}
                aria-label="이전 주"
                className="grid size-6 place-items-center rounded-lg bg-white text-[#4E5968] hover:bg-[#EFEAFF]"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => shiftWeek(0)}
                className={cn(
                  "h-6 rounded-lg px-2 text-[11px] font-bold",
                  weekOffset === 0
                    ? "bg-[#6E44FF] text-white"
                    : "bg-white text-[#4E5968]",
                )}
              >
                이번 주
              </button>
              <button
                type="button"
                onClick={() => shiftWeek(1)}
                className={cn(
                  "h-6 rounded-lg px-2 text-[11px] font-bold",
                  weekOffset === 1
                    ? "bg-[#6E44FF] text-white"
                    : "bg-white text-[#4E5968]",
                )}
              >
                다음 주
              </button>
              <button
                type="button"
                onClick={() => shiftWeek(weekOffset + 1)}
                aria-label="다음 주 이동"
                className="grid size-6 place-items-center rounded-lg bg-white text-[#4E5968] hover:bg-[#EFEAFF]"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={copyFirstTimeToChecked}
                title="체크된 첫 번째 날짜의 시간을 나머지 체크된 날짜에 복사"
                className="inline-flex h-6 items-center gap-1 rounded-lg bg-white px-2 text-[10px] font-bold text-[#6E44FF] hover:bg-[#EFEAFF]"
              >
                <Copy className="size-3" />
                시간 복사
              </button>
              <button
                type="button"
                onClick={() => setIncludeWeekend((v) => !v)}
                aria-pressed={includeWeekend}
                className={cn(
                  "h-6 rounded-lg px-2 text-[10px] font-bold",
                  includeWeekend
                    ? "bg-[#191F28] text-white"
                    : "bg-white text-[#4E5968]",
                )}
              >
                주말
              </button>
            </div>
          </div>

          <ul className="space-y-1">
            {visibleWeekDays.map((d) => {
              const draft = weekDrafts[d.date] ?? {
                checked: false,
                startTime: "",
                endTime: "",
              };
              const isTodayRow = d.date === dayDate;
              return (
                <li
                  key={d.date}
                  className={cn(
                    "flex flex-wrap items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition-colors",
                    draft.checked
                      ? "bg-white ring-1 ring-[#6E44FF]/35 dark:bg-[#2B273A]"
                      : "bg-white/60 dark:bg-[#252233]",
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
                      className="h-7 w-[6.1rem] rounded-lg border-0 bg-[#F2F4F6] px-1.5 text-[11px] tabular-nums shadow-none"
                      aria-label={`${d.md} 시작 시각`}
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
                      className="h-7 w-[6.1rem] rounded-lg border-0 bg-[#F2F4F6] px-1.5 text-[11px] tabular-nums shadow-none disabled:opacity-40"
                      aria-label={`${d.md} 종료 시각`}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <Button
            type="button"
            disabled={
              busy || !weekTitle.trim() || selectedWeekRows.length === 0
            }
            onClick={() => void submitWeekBatch()}
            className="h-9 w-full rounded-xl bg-[#6E44FF] text-[13px] font-bold text-white hover:bg-[#5B32E6]"
          >
            {selectedWeekRows.length > 0 && weekTitle.trim()
              ? `'${weekTitle.trim()}' ${selectedWeekRows.length}일치 할 일에 등록`
              : "날짜와 시간을 입력해 주세요"}
          </Button>
        </div>
      ) : null}

      {panel === "manage" ? (
        <div className="mt-1.5 space-y-2.5 rounded-2xl bg-[#F7F9FC] p-3 ring-1 ring-[#E5E8EB] dark:bg-[#1E232B] dark:ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
              자주 하는 일 관리
            </p>
            <button
              type="button"
              onClick={() => setPanel("closed")}
              aria-label="닫기"
              className="grid size-6 place-items-center rounded-full text-[#8B95A1] hover:bg-white"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {templates.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5">
              <span className="text-[12px] text-[#8B95A1]">
                아직 저장된 항목이 없어요.
              </span>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onTemplateAction({ action: "seed_checklist_templates" })
                }
                className="h-7 rounded-lg bg-[#EDF5FF] px-2.5 text-[11px] font-bold text-[#3182F6] hover:bg-[#E1EEFF]"
              >
                예시 불러오기
              </Button>
            </div>
          ) : (
            <ul className="space-y-1">
              {templates.map((t) => {
                const timeText = formatChecklistTime(t.startTime, t.endTime);
                return (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-1.5 dark:bg-[#262C36]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[12px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                        {t.label}
                      </span>
                      {timeText ? (
                        <span className="shrink-0 rounded-full bg-[#F3EEFF] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#6E44FF]">
                          {timeText}
                        </span>
                      ) : (
                        <span className="shrink-0 text-[10px] text-[#8B95A1]">
                          시간 유동
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onTemplateAction({
                          action: "delete_checklist_template",
                          templateId: t.id,
                        })
                      }
                      aria-label={`${t.label} 삭제`}
                      className="grid size-7 shrink-0 place-items-center rounded-lg text-[#B0B8C1] hover:bg-[#FDECEC] hover:text-[#E5484D]"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <form
            onSubmit={(event) => void submitNewTemplate(event)}
            className="space-y-1.5 border-t border-[#E5E8EB] pt-2 dark:border-white/10"
          >
            <div className="flex items-center gap-1.5">
              <Input
                value={newLabel}
                onChange={(event) => setNewLabel(event.target.value)}
                placeholder="자주 하는 일 이름 (예: 채널 관리)"
                maxLength={40}
                className="h-8 min-w-0 flex-1 rounded-lg border-0 bg-white px-2.5 text-[12px] shadow-none"
                aria-label="새 자주 하는 일 이름"
              />
              <Button
                type="submit"
                disabled={busy || !newLabel.trim()}
                className="h-8 shrink-0 rounded-lg bg-[#3182F6] px-3 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
              >
                <Plus className="size-3.5" />
                저장
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-[#8B95A1]">
                고정 시간 (선택):
              </span>
              <Input
                type="time"
                value={newStart}
                onChange={(event) => {
                  const val = event.target.value;
                  setNewStart(val);
                  if (!val) setNewEnd("");
                }}
                className="h-7 w-[6.1rem] rounded-lg border-0 bg-white px-1.5 text-[11px] tabular-nums shadow-none"
                aria-label="기본 시작 시각"
              />
              <span className="text-[10px] font-bold text-[#8B95A1]">~</span>
              <Input
                type="time"
                value={newEnd}
                disabled={!newStart}
                onChange={(event) => setNewEnd(event.target.value)}
                className="h-7 w-[6.1rem] rounded-lg border-0 bg-white px-1.5 text-[11px] tabular-nums shadow-none disabled:opacity-40"
                aria-label="기본 종료 시각"
              />
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
