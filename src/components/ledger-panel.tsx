"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Dices,
  Download,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { LunchRoulette } from "@/components/lunch-roulette";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchLedgerMonth,
  fetchLedgerPlaces,
  postLedger,
} from "@/lib/client-api";
import {
  CATEGORY_LABEL,
  EXPENSE_CATEGORIES,
  formatKrw,
  INCOME_CATEGORIES,
  PAYMENT_LABEL,
  PAYMENT_OPTIONS,
  shiftMonthKey,
  type LedgerCategory,
  type LedgerEntry,
  type LedgerKind,
  type LedgerMonthResponse,
  type LedgerPayment,
  type PlacesResponse,
} from "@/lib/ledger-types";
import { formatKoreanDate, todayKeyKst } from "@/lib/time";
import { cn } from "@/lib/utils";

type Props = {
  refreshKey: number;
  setError: (message: string | null) => void;
};

type SubTab = "ledger" | "places" | "roulette";
type PlaceSort = "rating" | "visits" | "recent";
type FormPreset = "lunch" | "expense" | "income";

function formatMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return `${y}년 ${m}월`;
}

function parseAmountInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

export function LedgerPanel({ refreshKey, setError }: Props) {
  const today = todayKeyKst();
  const [monthKey, setMonthKey] = useState(() => today.slice(0, 7));
  const [subTab, setSubTab] = useState<SubTab>("ledger");
  const [data, setData] = useState<LedgerMonthResponse | null>(null);
  const [placesData, setPlacesData] = useState<PlacesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // 필터 / 펼침 상태
  const [filterCat, setFilterCat] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [placeSearch, setPlaceSearch] = useState("");
  const [placeSort, setPlaceSort] = useState<PlaceSort>("rating");
  const [expandedPlace, setExpandedPlace] = useState<string | null>(null);

  // 예산 편집
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");

  // 엑셀 내보내기 메뉴
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // 추가 / 수정 폼
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preset, setPreset] = useState<FormPreset>("lunch");
  const [entryDate, setEntryDate] = useState(today);
  const [category, setCategory] = useState<LedgerCategory>("lunch");
  const [payment, setPayment] = useState<LedgerPayment>("card");
  const [amountRaw, setAmountRaw] = useState("");
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [review, setReview] = useState("");
  const [showPlaceFields, setShowPlaceFields] = useState(true);

  const loadMonth = useCallback(
    async (targetMonth: string) => {
      try {
        const res = await fetchLedgerMonth(targetMonth);
        setData(res);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "가계부를 불러오지 못했어요.",
        );
      } finally {
        setLoading(false);
      }
    },
    [setError],
  );

  const loadPlaces = useCallback(async () => {
    try {
      const res = await fetchLedgerPlaces();
      setPlacesData(res);
    } catch {
      /* non-fatal */
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void loadMonth(monthKey);
  }, [monthKey, refreshKey, loadMonth]);

  useEffect(() => {
    void loadPlaces();
  }, [refreshKey, loadPlaces]);

  function openNewForm(
    nextPreset: FormPreset,
    prefill?: { place?: string; title?: string },
  ) {
    setEditingId(null);
    setPreset(nextPreset);
    setEntryDate(todayKeyKst());
    if (nextPreset === "lunch") {
      setCategory("lunch");
      setShowPlaceFields(true);
    } else if (nextPreset === "income") {
      setCategory("salary");
      setShowPlaceFields(false);
    } else {
      setCategory("food");
      setShowPlaceFields(false);
    }
    setPayment("card");
    setAmountRaw("");
    setTitle(prefill?.title ?? "");
    setPlace(prefill?.place ?? "");
    setRating(null);
    setReview("");
    setFormOpen(true);
    setSubTab("ledger");
  }

  function openEditForm(entry: LedgerEntry) {
    setEditingId(entry.id);
    const nextPreset: FormPreset =
      entry.kind === "income"
        ? "income"
        : entry.category === "lunch"
          ? "lunch"
          : "expense";
    setPreset(nextPreset);
    setEntryDate(entry.entryDate);
    setCategory(entry.category);
    setPayment(entry.payment);
    setAmountRaw(String(entry.amount));
    setTitle(entry.title);
    setPlace(entry.place);
    setRating(entry.rating);
    setReview(entry.review);
    setShowPlaceFields(
      nextPreset === "lunch" ||
        Boolean(entry.place || entry.rating || entry.review),
    );
    setFormOpen(true);
    setSubTab("ledger");
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseAmountInput(amountRaw);
    const trimmedTitle = title.trim();
    if (amount <= 0) {
      setError("금액을 1원 이상 입력해 주세요.");
      return;
    }
    if (!trimmedTitle) {
      setError("항목이나 메뉴 이름을 입력해 주세요.");
      return;
    }
    const kind: LedgerKind = preset === "income" ? "income" : "expense";
    setBusy(true);
    setError(null);
    try {
      const targetMonth = entryDate.slice(0, 7);
      const res = await postLedger({
        action: editingId ? "update" : "add",
        ...(editingId ? { id: editingId } : {}),
        month: monthKey,
        entryDate,
        kind,
        category,
        payment,
        amount,
        title: trimmedTitle,
        place: kind === "expense" ? place.trim() : "",
        rating: kind === "expense" ? rating : null,
        review: review.trim(),
      });
      if (targetMonth !== monthKey) {
        setMonthKey(targetMonth);
      } else {
        setData(res);
      }
      setFormOpen(false);
      setEditingId(null);
      void loadPlaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await postLedger({
        action: "delete",
        id,
        month: monthKey,
      });
      setData(res);
      if (expandedId === id) setExpandedId(null);
      void loadPlaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    const limit = parseAmountInput(budgetInput);
    setBusy(true);
    setError(null);
    try {
      const res = await postLedger({
        action: "set_budget",
        month: monthKey,
        monthlyLimit: limit,
      });
      setData(res);
      setEditingBudget(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "예산 저장에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  function triggerExcelExport(scope: "month" | "all") {
    setExportMenuOpen(false);
    const url =
      scope === "all"
        ? "/api/ledger/export?scope=all"
        : `/api/ledger/export?month=${encodeURIComponent(monthKey)}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = `totd-ledger-${scope === "all" ? "all" : monthKey}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  const filteredEntries = useMemo(() => {
    const entries = data?.entries ?? [];
    if (!filterCat) return entries;
    return entries.filter((e) => e.category === filterCat);
  }, [data, filterCat]);

  const groupedByDate = useMemo(() => {
    const map = new Map<
      string,
      { entries: LedgerEntry[]; expense: number; income: number }
    >();
    for (const entry of filteredEntries) {
      let group = map.get(entry.entryDate);
      if (!group) {
        group = { entries: [], expense: 0, income: 0 };
        map.set(entry.entryDate, group);
      }
      group.entries.push(entry);
      if (entry.kind === "income") group.income += entry.amount;
      else group.expense += entry.amount;
    }
    return Array.from(map.entries());
  }, [filteredEntries]);

  const topCategories = useMemo(() => {
    const byCat = data?.summary.byCategory ?? {};
    return Object.entries(byCat)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [data]);

  const sortedPlaces = useMemo(() => {
    const q = placeSearch.trim().toLowerCase();
    const list = (placesData?.places ?? []).filter((p) => {
      if (!q) return true;
      return (
        p.place.toLowerCase().includes(q) ||
        p.lastMenu.toLowerCase().includes(q) ||
        p.reviews.some(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            r.review.toLowerCase().includes(q),
        )
      );
    });
    return [...list].sort((a, b) => {
      if (placeSort === "rating") {
        return (
          (b.avgRating ?? -1) - (a.avgRating ?? -1) ||
          b.visitCount - a.visitCount
        );
      }
      if (placeSort === "visits") {
        return b.visitCount - a.visitCount || b.lastVisit.localeCompare(a.lastVisit);
      }
      return b.lastVisit.localeCompare(a.lastVisit);
    });
  }, [placesData, placeSearch, placeSort]);

  const summary = data?.summary;
  const budgetRatio =
    summary && summary.monthlyLimit > 0
      ? Math.round((summary.totalExpense / summary.monthlyLimit) * 100)
      : null;

  const placeDatalist = useMemo(
    () => (placesData?.places ?? []).map((p) => p.place),
    [placesData],
  );

  const activeCategories =
    preset === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-2 pb-6">
      {/* 상단 월 선택 + 엑셀 내보내기 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setFilterCat(null);
              setMonthKey((m) => shiftMonthKey(m, -1));
            }}
            aria-label="이전 달"
            className="grid size-8 place-items-center rounded-full text-[#4E5968] hover:bg-[#F2F4F6]"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFilterCat(null);
              setMonthKey(todayKeyKst().slice(0, 7));
            }}
            className="rounded-xl px-2 py-1 text-[17px] font-extrabold tracking-tight text-[#191F28] hover:bg-[#F2F4F6]"
            title="이번 달로 이동"
          >
            {formatMonthTitle(monthKey)}
          </button>
          <button
            type="button"
            onClick={() => {
              setFilterCat(null);
              setMonthKey((m) => shiftMonthKey(m, 1));
            }}
            aria-label="다음 달"
            className="grid size-8 place-items-center rounded-full text-[#4E5968] hover:bg-[#F2F4F6]"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setExportMenuOpen((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#D4E7FF] bg-[#EDF5FF] px-3 text-[11px] font-bold text-[#1B64DA] transition-colors hover:bg-[#E0EEFF]"
          >
            <Download className="size-3.5" />
            엑셀 저장
          </button>
          {exportMenuOpen ? (
            <>
              <button
                type="button"
                className="fixed inset-0 z-20 cursor-default"
                aria-label="메뉴 닫기"
                onClick={() => setExportMenuOpen(false)}
              />
              <div className="absolute right-0 z-30 mt-1.5 w-44 overflow-hidden rounded-2xl bg-white p-1 shadow-[0_12px_32px_rgba(25,31,40,0.16)] ring-1 ring-black/[0.06]">
                <button
                  type="button"
                  onClick={() => triggerExcelExport("month")}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-[#191F28] hover:bg-[#EDF5FF] hover:text-[#1B64DA]"
                >
                  <span>{formatMonthTitle(monthKey)} (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerExcelExport("all")}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-[#191F28] hover:bg-[#EDF5FF] hover:text-[#1B64DA]"
                >
                  <span>전체 기간 (.xlsx)</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* 3개 서브 탭: 가계부 · 맛집 리뷰 · 뭐 먹지? */}
      <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-[#F2F5FA] p-1">
        {(
          [
            { id: "ledger", label: "가계부", icon: Wallet },
            {
              id: "places",
              label: `맛집 리뷰`,
              icon: Utensils,
            },
            { id: "roulette", label: "뭐 먹지?", icon: Dices },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={cn(
                "flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12px] font-bold transition-all",
                active
                  ? "bg-white text-[#3182F6] shadow-[0_1px_4px_rgba(25,31,40,0.08)]"
                  : "text-[#6B7684] hover:text-[#191F28]",
              )}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* === SUBTAB 1: 가계부 === */}
      {subTab === "ledger" ? (
        <div className="mt-3.5 space-y-3.5">
          {/* 월간 요약 카드 */}
          <div className="rounded-3xl bg-[#F7F9FC] p-4 ring-1 ring-[#E8EFF8]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-[#8B95A1]">
                  이번 달 지출
                </p>
                <p className="mt-0.5 text-[24px] leading-tight font-extrabold tracking-tight text-[#191F28] tabular-nums">
                  {formatKrw(summary?.totalExpense ?? 0)}
                </p>
              </div>
              <div className="rounded-2xl bg-white px-3 py-1.5 text-right ring-1 ring-[#E6EEF9]">
                <p className="text-[10px] font-semibold text-[#8B95A1]">
                  오늘 지출
                </p>
                <p className="text-[13px] font-extrabold text-[#3182F6] tabular-nums">
                  {formatKrw(summary?.todayExpense ?? 0)}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
              <span className="text-[#6B7684]">
                수입{" "}
                <strong className="font-bold text-[#1B64DA] tabular-nums">
                  +{formatKrw(summary?.totalIncome ?? 0)}
                </strong>
              </span>
              <span className="text-[#6B7684]">
                순잔액{" "}
                <strong
                  className={cn(
                    "font-bold tabular-nums",
                    (summary?.net ?? 0) >= 0
                      ? "text-[#191F28]"
                      : "text-[#E14957]",
                  )}
                >
                  {(summary?.net ?? 0) >= 0 ? "+" : "-"}
                  {formatKrw(Math.abs(summary?.net ?? 0))}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setBudgetInput(
                    summary && summary.monthlyLimit > 0
                      ? String(summary.monthlyLimit)
                      : "",
                  );
                  setEditingBudget((v) => !v);
                }}
                className="ml-auto text-[11px] font-bold text-[#3182F6] hover:underline"
              >
                {summary && summary.monthlyLimit > 0
                  ? `예산 ${formatKrw(summary.monthlyLimit)}`
                  : "+ 월 예산 설정"}
              </button>
            </div>

            {editingBudget ? (
              <form
                onSubmit={handleSaveBudget}
                className="mt-2.5 flex items-center gap-1.5"
              >
                <Input
                  inputMode="numeric"
                  value={budgetInput}
                  onChange={(e) =>
                    setBudgetInput(e.target.value.replace(/[^\d]/g, ""))
                  }
                  placeholder="월 예산 금액 (예: 800000)"
                  className="h-8 flex-1 rounded-xl border-0 bg-white px-2.5 text-[12px] tabular-nums shadow-none"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={busy}
                  className="h-8 rounded-xl bg-[#3182F6] px-3 text-[11px] font-bold text-white hover:bg-[#1B64DA]"
                >
                  저장
                </Button>
                <button
                  type="button"
                  onClick={() => setEditingBudget(false)}
                  className="grid size-8 place-items-center rounded-xl text-[#8B95A1] hover:bg-white"
                  aria-label="예산 편집 닫기"
                >
                  <X className="size-3.5" />
                </button>
              </form>
            ) : null}

            {summary && summary.monthlyLimit > 0 && budgetRatio !== null ? (
              <div className="mt-2.5">
                <div className="h-1.5 overflow-hidden rounded-full bg-[#E3EAF3]">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-300",
                      budgetRatio > 100
                        ? "bg-[#F04452]"
                        : budgetRatio >= 80
                          ? "bg-[#F59E0B]"
                          : "bg-[#3182F6]",
                    )}
                    style={{ width: `${Math.min(100, budgetRatio)}%` }}
                  />
                </div>
                <p className="mt-1 flex justify-between text-[11px] text-[#6B7684] tabular-nums">
                  <span>{budgetRatio}% 사용</span>
                  <span>
                    {summary.monthlyLimit - summary.totalExpense >= 0
                      ? `남은 예산 ${formatKrw(summary.monthlyLimit - summary.totalExpense)}`
                      : `${formatKrw(summary.totalExpense - summary.monthlyLimit)} 초과`}
                  </span>
                </p>
              </div>
            ) : null}

            {topCategories.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {filterCat ? (
                  <button
                    type="button"
                    onClick={() => setFilterCat(null)}
                    className="inline-flex h-6 items-center gap-1 rounded-full bg-[#191F28] px-2.5 text-[11px] font-bold text-white"
                  >
                    전체 보기
                    <X className="size-2.5" />
                  </button>
                ) : null}
                {topCategories.slice(0, 5).map(([cat, total]) => {
                  const active = filterCat === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFilterCat(active ? null : cat)}
                      className={cn(
                        "inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold tabular-nums transition-colors",
                        active
                          ? "border-[#3182F6] bg-[#3182F6] text-white"
                          : "border-[#DCE8F8] bg-white text-[#4E5968] hover:border-[#3182F6]/40 hover:text-[#3182F6]",
                      )}
                    >
                      <span>
                        {CATEGORY_LABEL[cat as LedgerCategory] ?? cat}
                      </span>
                      <span className={cn(active ? "text-white/90" : "text-[#8B95A1]")}>
                        {formatKrw(total)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* 빠른 기록 버튼 */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openNewForm("lunch")}
              className="flex h-10 items-center justify-center gap-1.5 rounded-2xl bg-[#3182F6] text-[13px] font-bold text-white shadow-[0_2px_8px_rgba(49,130,246,0.24)] transition-transform hover:bg-[#1B64DA] active:scale-[0.98]"
            >
              <Utensils className="size-3.5" />
              점심 · 리뷰 기록
            </button>
            <button
              type="button"
              onClick={() => openNewForm("expense")}
              className="flex h-10 items-center justify-center gap-1.5 rounded-2xl border border-[#D4E7FF] bg-[#EDF5FF] text-[13px] font-bold text-[#1B64DA] transition-transform hover:bg-[#E1EEFF] active:scale-[0.98]"
            >
              <Plus className="size-3.5" />
              지출 · 수입 추가
            </button>
          </div>

          {/* 추가 / 수정 폼 */}
          {formOpen ? (
            <form
              onSubmit={handleSubmitForm}
              className="space-y-3 rounded-3xl bg-white p-4 shadow-[0_8px_28px_rgba(25,31,40,0.08)] ring-1 ring-[#D9E7FA]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: "lunch", label: "점심" },
                      { id: "expense", label: "지출" },
                      { id: "income", label: "수입" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPreset(opt.id);
                        if (opt.id === "lunch") {
                          setCategory("lunch");
                          setShowPlaceFields(true);
                        } else if (opt.id === "income") {
                          setCategory("salary");
                          setShowPlaceFields(false);
                        } else {
                          if (
                            !EXPENSE_CATEGORIES.some((c) => c.id === category)
                          ) {
                            setCategory("food");
                          }
                        }
                      }}
                      className={cn(
                        "rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                        preset === opt.id
                          ? "bg-[#3182F6] text-white"
                          : "bg-[#F2F5FA] text-[#6B7684]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingId(null);
                  }}
                  aria-label="입력 닫기"
                  className="grid size-7 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F2F4F6]"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* 금액 + 빠른 단위 추가 */}
              <div>
                <div className="flex items-center gap-2">
                  <Input
                    inputMode="numeric"
                    value={amountRaw}
                    onChange={(e) =>
                      setAmountRaw(e.target.value.replace(/[^\d]/g, ""))
                    }
                    placeholder="금액 (원)"
                    className="h-10 flex-1 rounded-xl border-0 bg-[#F4F7FC] px-3 text-[15px] font-extrabold text-[#191F28] tabular-nums shadow-none"
                  />
                  <Input
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="h-10 w-[134px] rounded-xl border-0 bg-[#F4F7FC] px-2.5 text-[12px] font-semibold text-[#4E5968] tabular-nums shadow-none"
                  />
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  {[1000, 5000, 10000].map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() =>
                        setAmountRaw(String(parseAmountInput(amountRaw) + step))
                      }
                      className="rounded-full bg-[#EDF5FF] px-2.5 py-0.5 text-[10px] font-bold text-[#3182F6] hover:bg-[#DDEBFF]"
                    >
                      +{step >= 10000 ? `${step / 10000}만` : `${step / 1000}천`}
                    </button>
                  ))}
                  {parseAmountInput(amountRaw) > 0 ? (
                    <span className="ml-auto text-[11px] font-bold text-[#3182F6] tabular-nums">
                      {formatKrw(parseAmountInput(amountRaw))}
                    </span>
                  ) : null}
                </div>
              </div>

              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  preset === "lunch"
                    ? "먹은 메뉴 (예: 김치찌개, 돈까스)"
                    : preset === "income"
                      ? "수입 내역 (예: 월급, 용돈)"
                      : "지출 내역 (예: 아메리카노, 지하철)"
                }
                className="h-10 rounded-xl border-0 bg-[#F4F7FC] px-3 text-[13px] font-medium shadow-none"
              />

              {/* 카테고리 선택 */}
              <div className="flex flex-wrap gap-1">
                {activeCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategory(cat.id);
                      if (cat.id === "lunch") setShowPlaceFields(true);
                    }}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                      category === cat.id
                        ? "border-[#3182F6] bg-[#3182F6] text-white"
                        : "border-[#E5EAF2] bg-white text-[#4E5968] hover:border-[#3182F6]/40",
                    )}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* 결제수단 */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#8B95A1]">
                  결제
                </span>
                {PAYMENT_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPayment(p.id)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                      payment === p.id
                        ? "bg-[#191F28] text-white"
                        : "bg-[#F2F4F6] text-[#6B7684]",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* 식당 & 별점 리뷰 영역 */}
              {preset !== "income" ? (
                showPlaceFields ? (
                  <div className="space-y-2 rounded-2xl bg-[#F7FAFF] p-3 ring-1 ring-[#E2EEFF]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#1B64DA]">
                        식당 · 별점 리뷰
                      </span>
                      {preset !== "lunch" ? (
                        <button
                          type="button"
                          onClick={() => setShowPlaceFields(false)}
                          className="text-[11px] text-[#8B95A1] hover:text-[#4E5968]"
                        >
                          접기
                        </button>
                      ) : null}
                    </div>
                    <Input
                      list="totd-place-suggestions"
                      value={place}
                      onChange={(e) => setPlace(e.target.value)}
                      placeholder="식당 / 카페 이름 (선택)"
                      className="h-9 rounded-xl border-0 bg-white px-3 text-[12px] shadow-none"
                    />
                    <datalist id="totd-place-suggestions">
                      {placeDatalist.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                    <div className="flex items-center gap-1">
                      <span className="mr-1 text-[11px] font-semibold text-[#6B7684]">
                        별점
                      </span>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() =>
                            setRating(rating === star ? null : star)
                          }
                          aria-label={`별점 ${star}점`}
                          className="p-0.5 transition-transform active:scale-90"
                        >
                          <Star
                            className={cn(
                              "size-5",
                              rating !== null && star <= rating
                                ? "fill-[#F59E0B] text-[#F59E0B]"
                                : "text-[#CFD7E3]",
                            )}
                          />
                        </button>
                      ))}
                      {rating !== null ? (
                        <span className="ml-1 text-[11px] font-bold text-[#F59E0B]">
                          {rating}.0
                        </span>
                      ) : null}
                    </div>
                    <Input
                      value={review}
                      onChange={(e) => setReview(e.target.value)}
                      placeholder="한 줄 리뷰 또는 메모 (예: 양 많고 회전 빠름)"
                      className="h-9 rounded-xl border-0 bg-white px-3 text-[12px] shadow-none"
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      value={review}
                      onChange={(e) => setReview(e.target.value)}
                      placeholder="메모 (선택)"
                      className="h-9 flex-1 rounded-xl border-0 bg-[#F4F7FC] px-3 text-[12px] shadow-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPlaceFields(true)}
                      className="shrink-0 rounded-full bg-[#EDF5FF] px-2.5 py-1.5 text-[11px] font-bold text-[#3182F6]"
                    >
                      + 식당·별점
                    </button>
                  </div>
                )
              ) : (
                <Input
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                  placeholder="메모 (선택)"
                  className="h-9 rounded-xl border-0 bg-[#F4F7FC] px-3 text-[12px] shadow-none"
                />
              )}

              <Button
                type="submit"
                disabled={busy}
                className="h-10 w-full rounded-xl bg-[#3182F6] text-[13px] font-bold text-white hover:bg-[#1B64DA]"
              >
                {editingId ? "수정 저장" : "기록 저장"}
              </Button>
            </form>
          ) : null}

          {/* 일별 거래 내역 */}
          {loading && !data ? (
            <div className="space-y-2 pt-2">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-2xl bg-[#F2F4F6]"
                />
              ))}
            </div>
          ) : groupedByDate.length === 0 ? (
            <div className="rounded-3xl bg-[#F7F8FA] px-5 py-10 text-center">
              <Wallet className="mx-auto size-7 text-[#B0B8C1]" />
              <p className="mt-2.5 text-[14px] font-bold text-[#4E5968]">
                {filterCat
                  ? `${CATEGORY_LABEL[filterCat as LedgerCategory] ?? filterCat} 내역이 없어요`
                  : "이번 달 기록이 아직 없어요"}
              </p>
              <p className="mt-1 text-[12px] text-[#8B95A1]">
                점심 메뉴나 오늘 쓴 돈을 가볍게 남겨 보세요.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedByDate.map(([dateKey, group]) => (
                <div key={dateKey}>
                  <div className="mb-1.5 flex items-center justify-between px-1">
                    <span className="text-[12px] font-bold text-[#6B7684]">
                      {formatKoreanDate(dateKey)}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                      {group.income > 0 ? (
                        <span className="text-[#1B64DA]">
                          +{formatKrw(group.income)}
                        </span>
                      ) : null}
                      {group.expense > 0 ? (
                        <span className="text-[#4E5968]">
                          -{formatKrw(group.expense)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <ul className="divide-y divide-[#F2F4F6] overflow-hidden rounded-2xl bg-white ring-1 ring-[#ECEFF4]">
                    {group.entries.map((entry) => {
                      const expanded = expandedId === entry.id;
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(expanded ? null : entry.id)
                            }
                            className="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[#F9FBFF]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                    entry.kind === "income"
                                      ? "bg-[#E7F2FF] text-[#1B64DA]"
                                      : entry.category === "lunch"
                                        ? "bg-[#EDF5FF] text-[#3182F6]"
                                        : "bg-[#F2F4F6] text-[#4E5968]",
                                  )}
                                >
                                  {CATEGORY_LABEL[entry.category]}
                                </span>
                                <span className="truncate text-[13px] font-bold text-[#191F28]">
                                  {entry.title}
                                </span>
                                {entry.rating !== null ? (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-bold text-[#F59E0B]">
                                    <Star className="size-3 fill-current" />
                                    {entry.rating}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-[#8B95A1]">
                                {[
                                  entry.place,
                                  PAYMENT_LABEL[entry.payment],
                                  entry.review,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                            <span
                              className={cn(
                                "shrink-0 text-[13px] font-extrabold tabular-nums",
                                entry.kind === "income"
                                  ? "text-[#3182F6]"
                                  : "text-[#191F28]",
                              )}
                            >
                              {entry.kind === "income" ? "+" : "-"}
                              {formatKrw(entry.amount)}
                            </span>
                          </button>

                          {expanded ? (
                            <div className="border-t border-[#F2F4F6] bg-[#F9FBFF] px-3.5 py-2.5">
                              {entry.review ? (
                                <p className="mb-2 text-[12px] leading-relaxed text-[#4E5968]">
                                  {entry.review}
                                </p>
                              ) : null}
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditForm(entry)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4E5968] ring-1 ring-[#E5E8EB] hover:text-[#3182F6]"
                                >
                                  <Pencil className="size-3" />
                                  수정
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDelete(entry.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#F04452] ring-1 ring-[#FAD4D8] hover:bg-[#FFF5F5]"
                                >
                                  <Trash2 className="size-3" />
                                  삭제
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* === SUBTAB 2: 맛집 리뷰 === */}
      {subTab === "places" ? (
        <div className="mt-3.5 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#8B95A1]" />
              <Input
                value={placeSearch}
                onChange={(e) => setPlaceSearch(e.target.value)}
                placeholder="식당 이름, 메뉴, 리뷰 검색"
                className="h-9 rounded-full border-0 bg-[#F2F5FA] pl-8 text-[12px] shadow-none"
              />
            </div>
            <button
              type="button"
              onClick={() => openNewForm("lunch")}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[#3182F6] px-3.5 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
            >
              <Plus className="size-3.5" />
              리뷰 쓰기
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "rating", label: "별점순" },
                { id: "visits", label: "자주 간 곳" },
                { id: "recent", label: "최근 방문" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPlaceSort(opt.id)}
                className={cn(
                  "rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                  placeSort === opt.id
                    ? "bg-[#3182F6] text-white"
                    : "bg-[#F2F5FA] text-[#6B7684]",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {sortedPlaces.length === 0 ? (
            <div className="rounded-3xl bg-[#F7F8FA] px-5 py-10 text-center">
              <Utensils className="mx-auto size-7 text-[#B0B8C1]" />
              <p className="mt-2.5 text-[14px] font-bold text-[#4E5968]">
                {placeSearch
                  ? "검색 결과가 없어요"
                  : "저장된 식당 리뷰가 아직 없어요"}
              </p>
              <p className="mt-1 text-[12px] text-[#8B95A1]">
                점심 기록할 때 식당 이름과 별점을 넣으면 자동으로 맛집 리스트가
                쌓여요.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {sortedPlaces.map((p) => {
                const open = expandedPlace === p.place;
                const latestReview = p.reviews.find((r) => r.review.trim());
                return (
                  <li
                    key={p.place}
                    className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#E8EEF6]"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedPlace(open ? null : p.place)}
                      className="flex w-full items-start justify-between gap-2 p-3.5 text-left hover:bg-[#F9FBFF]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[14px] font-extrabold text-[#191F28]">
                            {p.place}
                          </span>
                          {p.avgRating !== null ? (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#FFF7E6] px-2 py-0.5 text-[11px] font-bold text-[#D97706]">
                              <Star className="size-3 fill-[#F59E0B] text-[#F59E0B]" />
                              {p.avgRating.toFixed(1)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] text-[#6B7684]">
                          {p.visitCount}회 방문 · 평균 {formatKrw(p.avgPrice)} ·
                          최근 {p.lastMenu} ({p.lastVisit.slice(5)})
                        </p>
                        {latestReview && !open ? (
                          <p className="mt-1 truncate text-[12px] text-[#4E5968]">
                            “{latestReview.review}”
                          </p>
                        ) : null}
                      </div>
                      <span className="shrink-0 rounded-full bg-[#EDF5FF] px-2 py-0.5 text-[10px] font-bold text-[#3182F6]">
                        {open ? "접기" : "리뷰"}
                      </span>
                    </button>

                    {open ? (
                      <div className="border-t border-[#F0F3F8] bg-[#F9FBFF] px-3.5 py-3">
                        <ul className="space-y-2">
                          {p.reviews.map((r) => (
                            <li
                              key={r.id}
                              className="rounded-xl bg-white px-3 py-2 text-[12px] ring-1 ring-[#ECEFF4]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#191F28]">
                                  {r.title}
                                </span>
                                <span className="text-[11px] font-semibold text-[#6B7684] tabular-nums">
                                  {formatKrw(r.amount)} · {r.entryDate}
                                </span>
                              </div>
                              {r.rating !== null || r.review ? (
                                <p className="mt-1 text-[11px] text-[#4E5968]">
                                  {r.rating !== null ? (
                                    <span className="mr-1.5 font-bold text-[#F59E0B]">
                                      {"★".repeat(r.rating)}
                                    </span>
                                  ) : null}
                                  {r.review}
                                </p>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            openNewForm("lunch", {
                              place: p.place,
                              title: p.lastMenu,
                            })
                          }
                          className="mt-2.5 h-8 w-full rounded-xl bg-[#3182F6] text-[12px] font-bold text-white hover:bg-[#1B64DA]"
                        >
                          + {p.place} 오늘 방문 기록하기
                        </Button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {/* === SUBTAB 3: 뭐 먹지? 룰렛 === */}
      {subTab === "roulette" ? (
        <div className="mt-3.5">
          <LunchRoulette
            placesData={placesData}
            onRecordLunch={(pick) => openNewForm("lunch", pick)}
          />
        </div>
      ) : null}
    </div>
  );
}
