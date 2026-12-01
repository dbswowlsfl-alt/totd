"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { postDay } from "@/lib/client-api";
import { todayKeyKst } from "@/lib/time";
import type { ChecklistTemplate, DayLog } from "@/lib/types";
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

export function SettingsQuickTasks({ day, onDayChange, setError }: Props) {
  const anchorDate = day?.date || todayKeyKst();
  const templates: ChecklistTemplate[] = day?.checklistTemplates ?? [];

  const [weekOpen, setWeekOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [weekOffset, setWeekOffset] = useState(0);
  const [includeWeekend, setIncludeWeekend] = useState(false);
  const [weekDrafts, setWeekDrafts] = useState<Record<string, RowDraft>>(() =>
    emptyWeekDrafts(buildWeekDays(anchorDate, 0)),
  );
  const [weekSavedNotice, setWeekSavedNotice] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState("");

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

  async function handleAddBubble(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    const next = await runDayMutation({
      action: "add_checklist_template",
      label: trimmed,
      startTime: "",
      endTime: "",
    });
    if (next) setNewLabel("");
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
              주간 일정이 나왔을 때 날짜별로 다른{" "}
              <strong className="font-bold text-[#6E44FF]">채널관리</strong>{" "}
              시간을 한 번에 할 일로 등록해요. 시간을 입력하면 해당 날짜가
              자동으로 선택돼요.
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
              오늘 탭 입력창 위에 뜨는 빠른 추가 버블이에요. 누르면 타자 없이
              바로 오늘 할 일로 들어가요.
            </p>

            <form
              onSubmit={(event) => void handleAddBubble(event)}
              className="flex items-center gap-1.5"
            >
              <Input
                value={newLabel}
                onChange={(event) => setNewLabel(event.target.value)}
                placeholder="버블 이름 (예: 옵카)"
                maxLength={40}
                className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-[#F2F4F6] px-3 text-[13px] shadow-none"
                aria-label="새 버블 이름"
              />
              <Button
                type="submit"
                disabled={busy || !newLabel.trim()}
                className="h-9 shrink-0 rounded-xl bg-[#3182F6] px-3.5 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
              >
                <Plus className="size-3.5" />
                추가
              </Button>
            </form>

            {templates.length === 0 ? (
              <p className="py-2 text-center text-[12px] text-[#8B95A1]">
                등록된 버블이 없어요.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {templates.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#F7F8FA] px-3 py-2 dark:bg-[#262C36]"
                  >
                    <span className="truncate text-[13px] font-semibold text-[#191F28] dark:text-[#F2F4F6]">
                      {t.label}
                    </span>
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
                ))}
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
