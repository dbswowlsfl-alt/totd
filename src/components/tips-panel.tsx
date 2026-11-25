"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { fetchTips, postDay } from "@/lib/client-api";
import { formatKoreanDate, todayKeyKst } from "@/lib/time";
import type { Tip } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = {
  refreshKey: number;
  setError: (message: string | null) => void;
};

export function TipsPanel({ refreshKey, setError }: Props) {
  const [tips, setTips] = useState<Tip[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [today, setToday] = useState(() => todayKeyKst());
  const [focusId, setFocusId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  async function reload() {
    const rows = await fetchTips();
    setTips(rows);
  }

  useEffect(() => {
    setToday(todayKeyKst());
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchTips()
      .then((rows) => {
        if (!cancelled) setTips(rows);
      })
      .catch((error) => {
        if (!cancelled) {
          setError(
            error instanceof Error ? error.message : "Tips를 불러오지 못했어요.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, setError]);

  const byDate = useMemo(() => {
    const map = new Map<string, Tip[]>();
    for (const tip of tips) {
      const list = map.get(tip.date) ?? [];
      list.push(tip);
      map.set(tip.date, list);
    }
    return [...map.entries()];
  }, [tips]);

  const keywords = useMemo(() => {
    const seen = new Set<string>();
    const rows: Tip[] = [];
    for (const tip of tips) {
      const key = tip.tip.trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      rows.push(tip);
    }
    return rows;
  }, [tips]);

  function jumpTo(id: string) {
    setFocusId(id);
    const el = document.getElementById(`tip-${id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => {
      setFocusId((prev) => (prev === id ? null : prev));
    }, 1600);
  }

  async function onAdd() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      await postDay({
        action: "add_learned",
        date: today,
        learned: text,
      });
      setDraft("");
      await reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : "등록 실패");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(tip: Tip) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await postDay({
        action: "delete_learned",
        date: tip.date,
        learningId: tip.id,
      });
      await reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : "삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="px-5 pt-2 pb-3">
        <p className="text-[20px] font-extrabold tracking-tight text-[#191F28]">
          Tips
        </p>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">
        <div className="rounded-2xl bg-[#F2F8FF] px-3.5 py-3">
          <p className="text-[13px] font-semibold text-[#191F28]">
            오늘 배운 것
          </p>
          <Textarea
            value={draft}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="오늘 새로 안 것"
            className="mt-2 min-h-16 w-full rounded-xl border-0 bg-white text-[14px] text-[#191F28] shadow-none placeholder:text-[#B0B8C1] focus-visible:ring-[#3182F6]/30"
          />
          <Button
            type="button"
            disabled={busy || !draft.trim()}
            className="mt-2 h-10 w-full rounded-xl bg-[#3182F6] text-[14px] font-semibold text-white hover:bg-[#1B64DA] disabled:opacity-40"
            onClick={() => void onAdd()}
          >
            등록
          </Button>
        </div>

        {loading ? (
          <p className="mt-4 px-1 text-[13px] text-[#8B95A1]">불러올게요…</p>
        ) : (
          <>
            {keywords.length > 0 ? (
              <div className="mt-4">
                <div className="flex flex-wrap gap-1.5">
                  {keywords.map((tip) => (
                    <button
                      key={`kw-${tip.id}`}
                      type="button"
                      onClick={() => jumpTo(tip.id)}
                      className={cn(
                        "inline-flex max-w-full items-center rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                        focusId === tip.id
                          ? "bg-[#191F28] text-white"
                          : "bg-[#E8F3FF] text-[#1B64DA] hover:bg-[#D6E8FF]",
                      )}
                    >
                      <span className="truncate">{tip.tip}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {tips.length === 0 ? (
              <div className="mt-4 rounded-2xl bg-[#F9FAFB] px-4 py-10 text-center">
                <p className="text-[14px] font-semibold text-[#191F28]">
                  아직 없어요
                </p>
              </div>
            ) : (
              <ul className="mt-5 space-y-4">
                {byDate.map(([date, items]) => (
                  <li key={date}>
                    <p className="mb-2 px-1 text-[12px] font-semibold text-[#8B95A1]">
                      {formatKoreanDate(date)}
                    </p>
                    <ul className="space-y-1.5">
                      {items.map((tip) => (
                        <li
                          key={tip.id}
                          id={`tip-${tip.id}`}
                          className={cn(
                            "flex items-start gap-2 rounded-xl px-3 py-2.5 transition-colors duration-500",
                            focusId === tip.id
                              ? "bg-[#E8F3FF] ring-2 ring-[#3182F6]/35"
                              : "bg-[#F9FAFB]",
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[12px] font-bold text-[#3182F6]">
                              {tip.tip}
                            </p>
                            {tip.body !== tip.tip ? (
                              <p className="mt-0.5 text-[13px] leading-5 text-[#4E5968]">
                                {tip.body}
                              </p>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            className="mt-0.5 shrink-0 text-[#B0B8C1] hover:text-[#F04452] disabled:opacity-40"
                            aria-label="삭제"
                            onClick={() => void onDelete(tip)}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
