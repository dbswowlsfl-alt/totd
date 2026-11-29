"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  Lightbulb,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchWeeklyReport, searchWorkspaceApi } from "@/lib/client-api";
import { todayKeyKst } from "@/lib/time";
import type { Task, Tip } from "@/lib/types";
import { cn } from "@/lib/utils";

type Mode = "search" | "report";

type Props = {
  open: boolean;
  onClose: () => void;
  onGoToDate: (date: string) => void;
};

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** 월요일~일요일 기준 주간 범위 */
function weekRangeOf(dateKey: string): { from: string; to: string } {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const from = addDays(dateKey, diffToMon);
  const to = addDays(from, 6);
  return { from, to };
}

function shortMd(dateKey: string): string {
  return `${Number(dateKey.slice(5, 7))}.${Number(dateKey.slice(8, 10))}`;
}

function buildReportDraft(report: {
  from: string;
  to: string;
  completedTasks: Task[];
  openTasks: Task[];
  tips: Tip[];
}): string {
  const lines: string[] = [];
  lines.push(`[주간 업무 리포트] ${report.from} ~ ${report.to}`);
  lines.push("");
  lines.push(`■ 완료한 업무 (${report.completedTasks.length}건)`);
  if (report.completedTasks.length === 0) {
    lines.push("- 없음");
  } else {
    for (const task of report.completedTasks) {
      const dateTag = task.scheduledDate || task.dueDate || task.day || "";
      lines.push(`- ${dateTag ? `[${shortMd(dateTag)}] ` : ""}${task.title}`);
    }
  }
  lines.push("");
  lines.push(`■ 진행 중 / 예정 업무 (${report.openTasks.length}건)`);
  if (report.openTasks.length === 0) {
    lines.push("- 없음");
  } else {
    for (const task of report.openTasks) {
      const schedText = task.scheduledTime
        ? task.scheduledEndTime
          ? ` ${task.scheduledTime}~${task.scheduledEndTime}`
          : ` ${task.scheduledTime}`
        : "";
      const extra = task.scheduledDate
        ? `일시 ${shortMd(task.scheduledDate)}${schedText}`
        : task.dueDate
          ? `마감 ${shortMd(task.dueDate)}${task.time ? ` ${task.time}` : ""}`
          : "";
      lines.push(`- ${task.title}${extra ? ` (${extra})` : ""}`);
    }
  }
  if (report.tips.length > 0) {
    lines.push("");
    lines.push(`■ 배운 점 · Tips (${report.tips.length}건)`);
    for (const tip of report.tips) {
      lines.push(`- [${shortMd(tip.date)}] ${tip.tip || tip.body}`);
    }
  }
  return lines.join("\n");
}

export function SearchReportSheet({ open, onClose, onGoToDate }: Props) {
  const [mode, setMode] = useState<Mode>("search");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    tasks: Task[];
    tips: Tip[];
  }>({ tasks: [], tips: [] });

  const [weekAnchor, setWeekAnchor] = useState(() => todayKeyKst());
  const range = useMemo(() => weekRangeOf(weekAnchor), [weekAnchor]);
  const [reportLoading, setReportLoading] = useState(false);
  const [report, setReport] = useState<{
    from: string;
    to: string;
    completedTasks: Task[];
    openTasks: Task[];
    tips: Tip[];
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || mode !== "search") return;
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResult({ tasks: [], tips: [] });
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchWorkspaceApi(trimmed)
        .then((res) => {
          if (!cancelled) setSearchResult(res);
        })
        .catch(() => {
          if (!cancelled) setSearchResult({ tasks: [], tips: [] });
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, mode, query]);

  useEffect(() => {
    if (!open || mode !== "report") return;
    let cancelled = false;
    setReportLoading(true);
    fetchWeeklyReport(range.from, range.to)
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch(() => {
        if (!cancelled) setReport(null);
      })
      .finally(() => {
        if (!cancelled) setReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode, range.from, range.to]);

  async function copyDraft() {
    if (!report) return;
    const text = buildReportDraft(report);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#191F28]/35 p-3">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="닫기"
        onClick={onClose}
      />
      <div
        className="relative z-[1] flex h-[min(86%,660px)] w-full max-w-[520px] flex-col overflow-hidden rounded-[24px] bg-white shadow-[0_16px_48px_rgba(25,31,40,0.22)] ring-1 ring-black/[0.06]"
        role="dialog"
        aria-modal="true"
        aria-label="검색 및 주간 리포트"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-2">
          <div className="inline-flex rounded-xl bg-[#F2F4F6] p-0.5">
            {(
              [
                { id: "search", label: "통합 검색", icon: Search },
                { id: "report", label: "주간 리포트", icon: FileText },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-[10px] px-3 py-1.5 text-[12px] font-bold transition-colors",
                    active
                      ? "bg-white text-[#191F28] shadow-xs"
                      : "text-[#8B95A1] hover:text-[#4E5968]",
                  )}
                >
                  <Icon className="size-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-[#8B95A1] hover:bg-[#F2F4F6]"
            onClick={onClose}
            aria-label="닫기"
          >
            <X />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {mode === "search" ? (
            <div className="space-y-3 pt-1">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#B0B8C1]" />
                <Input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="업무 제목이나 Tips 키워드를 검색하세요"
                  className="h-10 rounded-xl border-0 bg-[#F2F4F6] pr-3 pl-9 text-[14px] text-[#191F28] shadow-none"
                />
              </div>

              {!query.trim() ? (
                <p className="rounded-2xl bg-[#F7F8FA] px-4 py-8 text-center text-[12px] text-[#8B95A1]">
                  완료된 업무, 예정된 회의·교육, 저장한 Tips를 한 번에 찾아볼 수
                  있어요.
                </p>
              ) : searching ? (
                <p className="py-6 text-center text-[12px] text-[#B0B8C1]">
                  검색 중…
                </p>
              ) : searchResult.tasks.length === 0 &&
                searchResult.tips.length === 0 ? (
                <p className="rounded-2xl bg-[#F7F8FA] px-4 py-8 text-center text-[12px] text-[#8B95A1]">
                  &ldquo;{query.trim()}&rdquo;에 해당하는 결과가 없어요.
                </p>
              ) : (
                <div className="space-y-4">
                  {searchResult.tasks.length > 0 ? (
                    <div>
                      <p className="mb-1.5 text-[11px] font-bold text-[#8B95A1]">
                        업무 ({searchResult.tasks.length})
                      </p>
                      <ul className="space-y-1.5">
                        {searchResult.tasks.map((task) => {
                          const targetDate =
                            task.scheduledDate || task.dueDate || task.day || "";
                          return (
                            <li key={task.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  if (targetDate) {
                                    onGoToDate(targetDate);
                                    onClose();
                                  }
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-xl bg-[#F7F8FA] px-3 py-2.5 text-left transition-colors hover:bg-[#EBF4FF]"
                              >
                                <div className="min-w-0 flex-1">
                                  <p
                                    className={cn(
                                      "truncate text-[13px] font-medium text-[#191F28]",
                                      task.status === "done" &&
                                        "text-[#8B95A1] line-through",
                                    )}
                                  >
                                    {task.title}
                                  </p>
                                  <p className="mt-0.5 text-[11px] tabular-nums text-[#8B95A1]">
                                    {targetDate
                                      ? `${targetDate.slice(2).replaceAll("-", ".")}`
                                      : ""}
                                    {task.scheduledTime
                                      ? ` · 일시 ${task.scheduledEndTime ? `${task.scheduledTime}~${task.scheduledEndTime}` : task.scheduledTime}`
                                      : ""}
                                    {task.dueDate
                                      ? ` · 마감 ${shortMd(task.dueDate)}`
                                      : ""}
                                  </p>
                                </div>
                                <span
                                  className={cn(
                                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                    task.status === "done"
                                      ? "bg-[#E8F8F0] text-[#03B26C]"
                                      : "bg-[#E8F3FF] text-[#3182F6]",
                                  )}
                                >
                                  {task.status === "done" ? "완료" : "진행"}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}

                  {searchResult.tips.length > 0 ? (
                    <div>
                      <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-[#8B95A1]">
                        <Lightbulb className="size-3" />
                        Tips ({searchResult.tips.length})
                      </p>
                      <ul className="space-y-1.5">
                        {searchResult.tips.map((tip) => (
                          <li
                            key={tip.id}
                            className="rounded-xl bg-[#F7F8FA] px-3 py-2.5"
                          >
                            <p className="text-[13px] font-medium text-[#191F28]">
                              {tip.tip || tip.body}
                            </p>
                            <p className="mt-0.5 text-[11px] tabular-nums text-[#8B95A1]">
                              {tip.date}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#F7F8FA] px-2 py-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setWeekAnchor((d) => addDays(d, -7))}
                  aria-label="이전 주"
                >
                  <ChevronLeft />
                </Button>
                <div className="text-center">
                  <p className="text-[13px] font-bold tabular-nums text-[#191F28]">
                    {shortMd(range.from)} ~ {shortMd(range.to)}
                  </p>
                  <p className="text-[10px] text-[#8B95A1]">월~일 주간 기준</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setWeekAnchor((d) => addDays(d, 7))}
                  aria-label="다음 주"
                >
                  <ChevronRight />
                </Button>
              </div>

              <Button
                type="button"
                disabled={!report || reportLoading}
                onClick={() => void copyDraft()}
                className="h-10 w-full gap-1.5 rounded-xl bg-[#3182F6] text-[13px] font-bold text-white hover:bg-[#1B64DA]"
              >
                {copied ? (
                  <>
                    <Check className="size-4" />
                    주간보고 초안 복사됐어요!
                  </>
                ) : (
                  <>
                    <Copy className="size-4" />
                    주간보고 초안 복사
                  </>
                )}
              </Button>

              {reportLoading ? (
                <p className="py-6 text-center text-[12px] text-[#B0B8C1]">
                  리포트를 정리하고 있어요…
                </p>
              ) : report ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-[#E8F8F0] px-3 py-2.5 text-center">
                      <p className="text-[10px] font-bold text-[#03B26C]">
                        완료
                      </p>
                      <p className="mt-0.5 text-[18px] font-extrabold tabular-nums text-[#191F28]">
                        {report.completedTasks.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#E8F3FF] px-3 py-2.5 text-center">
                      <p className="text-[10px] font-bold text-[#3182F6]">
                        진행·예정
                      </p>
                      <p className="mt-0.5 text-[18px] font-extrabold tabular-nums text-[#191F28]">
                        {report.openTasks.length}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F3EEFF] px-3 py-2.5 text-center">
                      <p className="text-[10px] font-bold text-[#6E44FF]">
                        Tips
                      </p>
                      <p className="mt-0.5 text-[18px] font-extrabold tabular-nums text-[#191F28]">
                        {report.tips.length}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#F7F8FA] p-3">
                    <p className="text-[11px] font-bold text-[#8B95A1]">
                      완료한 업무 ({report.completedTasks.length})
                    </p>
                    {report.completedTasks.length === 0 ? (
                      <p className="mt-1.5 text-[12px] text-[#B0B8C1]">
                        이번 주 완료한 업무가 없어요
                      </p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {report.completedTasks.map((t) => (
                          <li
                            key={t.id}
                            className="flex items-baseline gap-2 text-[12px] text-[#191F28]"
                          >
                            <span className="shrink-0 tabular-nums text-[#8B95A1]">
                              {shortMd(t.scheduledDate || t.dueDate || t.day || range.from)}
                            </span>
                            <span className="min-w-0 truncate font-medium">
                              {t.title}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-2xl bg-[#F7F8FA] p-3">
                    <p className="text-[11px] font-bold text-[#8B95A1]">
                      진행 중 · 예정 ({report.openTasks.length})
                    </p>
                    {report.openTasks.length === 0 ? (
                      <p className="mt-1.5 text-[12px] text-[#B0B8C1]">
                        남은 업무가 없어요
                      </p>
                    ) : (
                      <ul className="mt-1.5 space-y-1">
                        {report.openTasks.map((t) => (
                          <li
                            key={t.id}
                            className="flex items-baseline gap-2 text-[12px] text-[#191F28]"
                          >
                            <span className="shrink-0 tabular-nums text-[#3182F6]">
                              {shortMd(t.scheduledDate || t.dueDate || t.day || range.from)}
                            </span>
                            <span className="min-w-0 truncate font-medium">
                              {t.title}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {report.tips.length > 0 ? (
                    <div className="rounded-2xl bg-[#F7F8FA] p-3">
                      <p className="text-[11px] font-bold text-[#8B95A1]">
                        이번 주 Tips ({report.tips.length})
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {report.tips.map((tip) => (
                          <li
                            key={tip.id}
                            className="text-[12px] leading-snug text-[#4E5968]"
                          >
                            · {tip.tip || tip.body}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
