"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Dices,
  Download,
  Images,
  Pencil,
  PieChart,
  Plus,
  Search,
  Star,
  Trash2,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { FoodDiaryAlbum } from "@/components/food-diary-album";
import { LedgerMiniCalendar } from "@/components/ledger-mini-calendar";
import { LedgerStats } from "@/components/ledger-stats";
import { LunchRoulette } from "@/components/lunch-roulette";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  fetchLedgerMonth,
  fetchLedgerPhotos,
  fetchLedgerPlaces,
  postLedger,
} from "@/lib/client-api";
import { compressFoodPhoto } from "@/lib/image-compress";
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

type MainView = "home" | "stats";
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
  const [view, setView] = useState<MainView>("home");
  const [data, setData] = useState<LedgerMonthResponse | null>(null);
  const [placesData, setPlacesData] = useState<PlacesResponse | null>(null);
  const [photos, setPhotos] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // 미니 캘린더 & 필터
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // 맛집 리뷰 섹션 상태
  const [placeSearch, setPlaceSearch] = useState("");
  const [placeSort, setPlaceSort] = useState<PlaceSort>("rating");
  const [expandedPlace, setExpandedPlace] = useState<string | null>(null);
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  const placesSectionRef = useRef<HTMLDivElement>(null);

  // 오늘 뭐 먹지 추첨 모달 & 먹짱일기 앨범 모달
  const [drawModalOpen, setDrawModalOpen] = useState(false);
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumInitialId, setAlbumInitialId] = useState<string | null>(null);

  // 예산 편집 & 엑셀 메뉴
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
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
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [showPlaceFields, setShowPlaceFields] = useState(true);
  const photoInputRef = useRef<HTMLInputElement>(null);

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

  const loadPhotos = useCallback(async () => {
    try {
      const res = await fetchLedgerPhotos();
      setPhotos(res.photos);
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
    void loadPhotos();
  }, [refreshKey, loadPlaces, loadPhotos]);

  function openAlbum(initialId: string | null = null) {
    setAlbumInitialId(initialId);
    setAlbumOpen(true);
  }

  function openNewForm(
    nextPreset: FormPreset,
    prefill?: { place?: string; title?: string; date?: string },
  ) {
    setEditingId(null);
    setPreset(nextPreset);
    setEntryDate(prefill?.date ?? selectedDate ?? todayKeyKst());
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
    setPhotoUrl("");
    setFormOpen(true);
    setView("home");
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
    setPhotoUrl(entry.photoUrl ?? "");
    setShowPlaceFields(
      nextPreset === "lunch" ||
        Boolean(entry.place || entry.rating || entry.review || entry.photoUrl),
    );
    setFormOpen(true);
    setView("home");
  }

  async function handlePhotoFileChange(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    setError(null);
    try {
      const compressed = await compressFoodPhoto(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "사진을 처리하지 못했어요.",
      );
    } finally {
      setPhotoBusy(false);
    }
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
        photoUrl: kind === "expense" ? photoUrl : "",
      });
      if (targetMonth !== monthKey) {
        setMonthKey(targetMonth);
      } else {
        setData(res);
      }
      setFormOpen(false);
      setEditingId(null);
      setPhotoUrl("");
      void loadPlaces();
      void loadPhotos();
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
      void loadPhotos();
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
    let entries = data?.entries ?? [];
    if (selectedDate) {
      entries = entries.filter((e) => e.entryDate === selectedDate);
    }
    if (filterCat) {
      entries = entries.filter((e) => e.category === filterCat);
    }
    return entries;
  }, [data, selectedDate, filterCat]);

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
        return (
          b.visitCount - a.visitCount || b.lastVisit.localeCompare(a.lastVisit)
        );
      }
      return b.lastVisit.localeCompare(a.lastVisit);
    });
  }, [placesData, placeSearch, placeSort]);

  const visiblePlaces = showAllPlaces ? sortedPlaces : sortedPlaces.slice(0, 4);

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
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-2 pb-6">
        {/* 상단 월 선택 + 엑셀 저장 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                setFilterCat(null);
                setSelectedDate(null);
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
                setSelectedDate(null);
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
                setSelectedDate(null);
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
              aria-label="엑셀 내보내기"
              title="엑셀(.xlsx) 내보내기"
              className="grid size-8 place-items-center rounded-full border border-[#D4E7FF] bg-[#EDF5FF] text-[#1B64DA] transition-colors hover:bg-[#E0EEFF]"
            >
              <Download className="size-4" />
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

        {/* 뱅크샐러드/토스 스타일 2단 뷰 전환: 가계부 | 통계 */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F5FA] p-1">
          <button
            type="button"
            onClick={() => setView("home")}
            className={cn(
              "flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12px] font-bold transition-all",
              view === "home"
                ? "bg-white text-[#3182F6] shadow-[0_1px_4px_rgba(25,31,40,0.08)]"
                : "text-[#6B7684] hover:text-[#191F28]",
            )}
          >
            <Wallet className="size-3.5" />
            가계부
          </button>
          <button
            type="button"
            onClick={() => setView("stats")}
            className={cn(
              "flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12px] font-bold transition-all",
              view === "stats"
                ? "bg-white text-[#3182F6] shadow-[0_1px_4px_rgba(25,31,40,0.08)]"
                : "text-[#6B7684] hover:text-[#191F28]",
            )}
          >
            <PieChart className="size-3.5" />
            통계
          </button>
        </div>

        {/* === VIEW 1: 가계부 홈 (요약 + 픽토그램 바 + 미니 캘린더 + 내역 + 맛집 리뷰) === */}
        {view === "home" ? (
          <div className="mt-3.5 space-y-3.5">
            {/* 월간 요약 카드 */}
            <div className="rounded-[26px] bg-[#F7F9FC] p-4 ring-1 ring-[#E8EFF8]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-[#8B95A1]">
                    이번 달 쓴 돈
                  </p>
                  <p className="mt-0.5 text-[25px] leading-tight font-extrabold tracking-tight text-[#191F28] tabular-nums">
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
                  잔액{" "}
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
                    : "+ 예산 설정"}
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
            </div>

            {/* 아이콘 전용 픽토그램 퀵 액션 바 */}
            <div className="grid grid-cols-5 gap-2">
              {[
                {
                  label: "점심 기록",
                  icon: Utensils,
                  tint: "bg-[#EBF4FF] text-[#3182F6]",
                  onClick: () => openNewForm("lunch"),
                },
                {
                  label: "지출·수입",
                  icon: Plus,
                  tint: "bg-[#E7F2FF] text-[#1B64DA]",
                  onClick: () => openNewForm("expense"),
                },
                {
                  label: "오늘 뭐 먹지",
                  icon: Dices,
                  tint: "bg-[#E6F5FF] text-[#0284C7]",
                  onClick: () => setDrawModalOpen(true),
                },
                {
                  label: "먹짱일기 앨범",
                  icon: Images,
                  tint: "bg-[#EEF4FF] text-[#2563EB]",
                  onClick: () => openAlbum(null),
                  badge: photos.length > 0 ? photos.length : undefined,
                },
                {
                  label: "맛집 리뷰",
                  icon: Star,
                  tint: "bg-[#EFF6FF] text-[#3B7CE8]",
                  onClick: () => {
                    placesSectionRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  },
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    aria-label={item.label}
                    title={item.label}
                    className="relative grid h-12 place-items-center rounded-2xl bg-white ring-1 ring-[#E8EEF6] transition-all hover:bg-[#F7FAFF] active:scale-95"
                  >
                    <span
                      className={cn(
                        "grid size-9 place-items-center rounded-xl",
                        item.tint,
                      )}
                    >
                      <Icon className="size-[18px]" />
                    </span>
                    {item.badge ? (
                      <span className="absolute top-1 right-1.5 rounded-full bg-[#3182F6] px-1.5 py-0.2 text-[9px] font-extrabold text-white tabular-nums">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* 추가 / 수정 폼 */}
            {formOpen ? (
              <form
                onSubmit={handleSubmitForm}
                className="space-y-3 rounded-[26px] bg-white p-4 shadow-[0_8px_28px_rgba(25,31,40,0.08)] ring-1 ring-[#D9E7FA]"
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
                              !EXPENSE_CATEGORIES.some(
                                (c) => c.id === category,
                              )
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
                          setAmountRaw(
                            String(parseAmountInput(amountRaw) + step),
                          )
                        }
                        className="rounded-full bg-[#EDF5FF] px-2.5 py-0.5 text-[10px] font-bold text-[#3182F6] hover:bg-[#DDEBFF]"
                      >
                        +
                        {step >= 10000
                          ? `${step / 10000}만`
                          : `${step / 1000}천`}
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

                      {/* 먹짱일기 사진 첨부 */}
                      <div>
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoFileChange}
                          className="hidden"
                        />
                        {photoUrl ? (
                          <div className="flex items-center gap-2.5 rounded-xl bg-white p-2 ring-1 ring-[#E2EEFF]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photoUrl}
                              alt="첨부한 음식 사진"
                              className="size-14 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-bold text-[#191F28]">
                                먹짱일기 사진 첨부됨
                              </p>
                              <div className="mt-1 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={photoBusy}
                                  onClick={() => photoInputRef.current?.click()}
                                  className="rounded-full bg-[#EDF5FF] px-2.5 py-0.5 text-[10px] font-bold text-[#3182F6] hover:bg-[#DFECFF]"
                                >
                                  사진 변경
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPhotoUrl("")}
                                  className="rounded-full bg-[#F2F4F6] px-2.5 py-0.5 text-[10px] font-semibold text-[#6B7684] hover:bg-[#E5E8EB]"
                                >
                                  삭제
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={photoBusy}
                            onClick={() => photoInputRef.current?.click()}
                            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#BCD6FA] bg-white/80 text-[12px] font-bold text-[#3182F6] transition-colors hover:bg-[#EDF5FF] disabled:opacity-60"
                          >
                            <Camera className="size-4" />
                            {photoBusy ? "사진 정리 중…" : "음식 사진 첨부 (먹짱일기)"}
                          </button>
                        )}
                      </div>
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
                        + 사진·리뷰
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

            {/* 일별 지출 미니 캘린더 */}
            <LedgerMiniCalendar
              monthKey={monthKey}
              entries={data?.entries ?? []}
              selectedDate={selectedDate}
              open={calendarOpen}
              onToggleOpen={() => setCalendarOpen((v) => !v)}
              onSelectDate={setSelectedDate}
            />

            {/* 활성 필터 바 (날짜 또는 카테고리 필터) */}
            {selectedDate || filterCat ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedDate ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-[#3182F6] px-3 text-[11px] font-bold text-white">
                    {formatKoreanDate(selectedDate)}
                    <button
                      type="button"
                      onClick={() => setSelectedDate(null)}
                      aria-label="날짜 필터 해제"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ) : null}
                {filterCat ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-[#191F28] px-3 text-[11px] font-bold text-white">
                    {CATEGORY_LABEL[filterCat as LedgerCategory] ?? filterCat}
                    <button
                      type="button"
                      onClick={() => setFilterCat(null)}
                      aria-label="카테고리 필터 해제"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ) : null}
                {selectedDate ? (
                  <button
                    type="button"
                    onClick={() =>
                      openNewForm("expense", { date: selectedDate })
                    }
                    className="ml-auto inline-flex h-7 items-center gap-1 rounded-full bg-[#EDF5FF] px-2.5 text-[11px] font-bold text-[#3182F6] hover:bg-[#DFECFF]"
                  >
                    <Plus className="size-3" />이 날 기록
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* 일별 거래 내역 */}
            {loading && !data ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-2xl bg-[#F2F4F6]"
                  />
                ))}
              </div>
            ) : groupedByDate.length === 0 ? (
              <div className="rounded-[24px] bg-[#F7F9FC] px-5 py-8 text-center ring-1 ring-[#E8EFF8]">
                <Wallet className="mx-auto size-6 text-[#9BB8DF]" />
                <p className="mt-2 text-[13px] font-bold text-[#4E5968]">
                  {selectedDate
                    ? "선택한 날의 기록이 없어요"
                    : filterCat
                      ? `${CATEGORY_LABEL[filterCat as LedgerCategory] ?? filterCat} 내역이 없어요`
                      : "이번 달 기록이 아직 없어요"}
                </p>
                <p className="mt-0.5 text-[11px] text-[#8B95A1]">
                  위 아이콘에서 점심이나 지출을 가볍게 남겨 보세요.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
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
                    <ul className="divide-y divide-[#F2F4F6] overflow-hidden rounded-[22px] bg-white ring-1 ring-[#E8EEF6]">
                      {group.entries.map((entry) => {
                        const expanded = expandedId === entry.id;
                        return (
                          <li key={entry.id}>
                            <div className="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[#F9FBFF]">
                              {entry.photoUrl ? (
                                <button
                                  type="button"
                                  onClick={() => openAlbum(entry.id)}
                                  aria-label={`${entry.title} 사진 크게 보기`}
                                  className="size-10 shrink-0 overflow-hidden rounded-xl bg-[#EEF2F7] ring-1 ring-black/[0.05] transition-transform hover:scale-105"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={entry.photoUrl}
                                    alt={entry.place || entry.title}
                                    className="size-full object-cover"
                                  />
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedId(expanded ? null : entry.id)
                                }
                                className="flex min-w-0 flex-1 items-center justify-between gap-2.5 text-left"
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
                            </div>

                            {expanded ? (
                              <div className="border-t border-[#F2F4F6] bg-[#F9FBFF] px-3.5 py-2.5">
                                {entry.photoUrl ? (
                                  <button
                                    type="button"
                                    onClick={() => openAlbum(entry.id)}
                                    className="mb-2 block w-full overflow-hidden rounded-2xl bg-[#EEF2F7] ring-1 ring-black/[0.05]"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={entry.photoUrl}
                                      alt={entry.place || entry.title}
                                      className="max-h-44 w-full object-cover"
                                    />
                                  </button>
                                ) : null}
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

            {/* 하단 통합 내 맛집 리뷰 섹션 */}
            <div
              ref={placesSectionRef}
              className="rounded-[26px] bg-white p-4 ring-1 ring-[#E8EEF6]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Utensils className="size-4 text-[#3182F6]" />
                  <h3 className="text-[14px] font-extrabold text-[#191F28]">
                    내 맛집 리뷰
                  </h3>
                  <span className="rounded-full bg-[#EDF5FF] px-2 py-0.5 text-[10px] font-bold text-[#3182F6]">
                    {placesData?.places.length ?? 0}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAlbum(null)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#EDF5FF] px-2.5 py-1 text-[11px] font-bold text-[#1B64DA] transition-colors hover:bg-[#DFECFF]"
                  >
                    <Images className="size-3" />
                    먹짱일기 보기
                    {photos.length > 0 ? (
                      <span className="rounded-full bg-[#3182F6] px-1.5 text-[9px] text-white tabular-nums">
                        {photos.length}
                      </span>
                    ) : null}
                  </button>
                </div>
              </div>

              {(placesData?.places.length ?? 0) > 0 ? (
                <>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#8B95A1]" />
                      <Input
                        value={placeSearch}
                        onChange={(e) => setPlaceSearch(e.target.value)}
                        placeholder="식당·메뉴 검색"
                        className="h-8 rounded-full border-0 bg-[#F2F5FA] pl-8 text-[11px] shadow-none"
                      />
                    </div>
                    {(
                      [
                        { id: "rating", label: "별점" },
                        { id: "visits", label: "방문" },
                        { id: "recent", label: "최근" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPlaceSort(opt.id)}
                        className={cn(
                          "h-8 rounded-full px-2.5 text-[11px] font-bold transition-colors",
                          placeSort === opt.id
                            ? "bg-[#3182F6] text-white"
                            : "bg-[#F2F5FA] text-[#6B7684]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <ul className="mt-3 space-y-2">
                    {visiblePlaces.map((p) => {
                      const open = expandedPlace === p.place;
                      const latestReview = p.reviews.find((r) =>
                        r.review.trim(),
                      );
                      return (
                        <li
                          key={p.place}
                          className="overflow-hidden rounded-2xl bg-[#F7F9FC] ring-1 ring-[#EBF0F7]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPlace(open ? null : p.place)
                            }
                            className="flex w-full items-center justify-between gap-2.5 px-3 py-2.5 text-left hover:bg-[#F0F6FF]"
                          >
                            {p.latestPhoto ? (
                              <span className="size-11 shrink-0 overflow-hidden rounded-xl bg-[#E8EEF6] ring-1 ring-black/[0.04]">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={p.latestPhoto}
                                  alt={p.place}
                                  className="size-full object-cover"
                                />
                              </span>
                            ) : null}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[13px] font-extrabold text-[#191F28]">
                                  {p.place}
                                </span>
                                {p.avgRating !== null ? (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#D97706]">
                                    <Star className="size-2.5 fill-[#F59E0B] text-[#F59E0B]" />
                                    {p.avgRating.toFixed(1)}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#6B7684]">
                                {p.visitCount}회 · 평균 {formatKrw(p.avgPrice)}{" "}
                                · {p.lastMenu}
                              </p>
                              {latestReview && !open ? (
                                <p className="mt-0.5 truncate text-[11px] text-[#4E5968]">
                                  “{latestReview.review}”
                                </p>
                              ) : null}
                            </div>
                          </button>

                          {open ? (
                            <div className="border-t border-[#E8EEF6] bg-white px-3 py-2.5">
                              <ul className="space-y-1.5">
                                {p.reviews.map((r) => (
                                  <li
                                    key={r.id}
                                    className="flex items-start gap-2 rounded-xl bg-[#F7F9FC] px-2.5 py-1.5 text-[11px]"
                                  >
                                    {r.photoUrl ? (
                                      <button
                                        type="button"
                                        onClick={() => openAlbum(r.id)}
                                        aria-label={`${r.title} 사진 보기`}
                                        className="size-10 shrink-0 overflow-hidden rounded-lg bg-[#E8EEF6]"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={r.photoUrl}
                                          alt={r.title}
                                          className="size-full object-cover"
                                        />
                                      </button>
                                    ) : null}
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="truncate font-bold text-[#191F28]">
                                          {r.title}
                                        </span>
                                        <span className="shrink-0 text-[#6B7684] tabular-nums">
                                          {formatKrw(r.amount)} · {r.entryDate}
                                        </span>
                                      </div>
                                      {r.rating !== null || r.review ? (
                                        <p className="mt-0.5 text-[#4E5968]">
                                          {r.rating !== null ? (
                                            <span className="mr-1 font-bold text-[#F59E0B]">
                                              {"★".repeat(r.rating)}
                                            </span>
                                          ) : null}
                                          {r.review}
                                        </p>
                                      ) : null}
                                    </div>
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
                                className="mt-2 h-8 w-full rounded-xl bg-[#3182F6] text-[11px] font-bold text-white hover:bg-[#1B64DA]"
                              >
                                + {p.place} 오늘 방문 기록
                              </Button>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>

                  {sortedPlaces.length > 4 ? (
                    <button
                      type="button"
                      onClick={() => setShowAllPlaces((v) => !v)}
                      className="mt-2.5 w-full rounded-xl bg-[#F2F5FA] py-2 text-[11px] font-bold text-[#4E5968] hover:bg-[#E7EEF8]"
                    >
                      {showAllPlaces
                        ? "접기"
                        : `맛집 ${sortedPlaces.length - 4}곳 더 보기`}
                    </button>
                  ) : null}
                </>
              ) : (
                <p className="mt-2 text-[12px] text-[#8B95A1]">
                  점심·식비 기록에 식당 이름과 별점을 넣으면 여기에 맛집 리스트가
                  자동으로 모여요.
                </p>
              )}
            </div>
          </div>
        ) : (
          /* === VIEW 2: 통계 탭 === */
          <div className="mt-3.5">
            <LedgerStats
              monthKey={monthKey}
              entries={data?.entries ?? []}
              totalExpense={summary?.totalExpense ?? 0}
              totalIncome={summary?.totalIncome ?? 0}
              onSelectCategory={(cat) => {
                setFilterCat(cat);
                setSelectedDate(null);
                setView("home");
              }}
            />
          </div>
        )}
      </div>

      {/* 오늘 뭐 먹지 추첨 공뽑기 모달 */}
      {drawModalOpen ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#191F28]/35 p-4">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            aria-label="닫기"
            onClick={() => setDrawModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="오늘 뭐 먹지 추첨"
            className="relative z-[1] max-h-[86vh] w-full max-w-[380px] overflow-y-auto rounded-[28px] bg-white p-4 shadow-[0_18px_48px_rgba(25,31,40,0.22)] ring-1 ring-black/[0.06]"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="grid size-7 place-items-center rounded-full bg-[#EDF5FF] text-[#3182F6]">
                  <Dices className="size-4" />
                </span>
                <h2 className="text-[15px] font-extrabold text-[#191F28]">
                  오늘 뭐 먹지?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawModalOpen(false)}
                aria-label="닫기"
                className="grid size-7 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F2F4F6]"
              >
                <X className="size-4" />
              </button>
            </div>
            <LunchRoulette
              placesData={placesData}
              onRecordLunch={(pick) => {
                setDrawModalOpen(false);
                openNewForm("lunch", pick);
              }}
            />
          </div>
        </div>
      ) : null}

      {/* 먹짱일기 앨범 모달 */}
      {albumOpen ? (
        <FoodDiaryAlbum
          photos={photos}
          monthKey={monthKey}
          initialPhotoId={albumInitialId}
          onClose={() => {
            setAlbumOpen(false);
            setAlbumInitialId(null);
          }}
          onAddPhotoEntry={() => openNewForm("lunch")}
          onEditEntry={(entry) => openEditForm(entry)}
        />
      ) : null}
    </div>
  );
}
