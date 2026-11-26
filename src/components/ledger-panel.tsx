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
  Plus,
  Search,
  Star,
  Trash2,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { AnimatedModal } from "@/components/animated-modal";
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

function formatCompactMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const currentYear = Number(todayKeyKst().slice(0, 4));
  return y === currentYear ? `${m}월` : `${String(y).slice(2)}.${m}월`;
}

function formatFullMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return `${y}년 ${m}월`;
}

function parseAmountInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

function formatAmountInput(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "").slice(0, 10);
  if (!digits) return "";
  return Number(digits).toLocaleString("ko-KR");
}

function formatWeekLabel(weekIndex: number): string {
  const startDay = weekIndex * 7 + 1;
  const endDay = Math.min(31, (weekIndex + 1) * 7);
  return `${weekIndex + 1}주차 (${startDay}~${endDay}일)`;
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

  // 미니 캘린더 & 필터 & 검색
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState<string | null>(null);
  const [filterWeek, setFilterWeek] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // 모달 / 바텀시트 상태
  const [drawModalOpen, setDrawModalOpen] = useState(false);
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumInitialId, setAlbumInitialId] = useState<string | null>(null);
  const [placesModalOpen, setPlacesModalOpen] = useState(false);
  const [placeSearch, setPlaceSearch] = useState("");
  const [placeSort, setPlaceSort] = useState<PlaceSort>("rating");
  const [expandedPlace, setExpandedPlace] = useState<string | null>(null);

  // 예산 편집 & 엑셀 메뉴
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // 추가 / 수정 중앙 모달 폼 (신규: 2단계 스텝 / 수정: 한 페이지)
  const [formOpen, setFormOpen] = useState(false);
  const [formStep, setFormStep] = useState<1 | 2>(1);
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
  const amountInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  // PC 사용성: ESC로 열려 있는 모달·메뉴·검색 닫기 (앨범은 자체 ESC 처리)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (albumOpen) return;
      if (formOpen) {
        setFormOpen(false);
      } else if (drawModalOpen) {
        setDrawModalOpen(false);
      } else if (placesModalOpen) {
        setPlacesModalOpen(false);
      } else if (exportMenuOpen) {
        setExportMenuOpen(false);
      } else if (searchOpen) {
        setSearchQuery("");
        setSearchOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [albumOpen, formOpen, drawModalOpen, placesModalOpen, exportMenuOpen, searchOpen]);

  function openAlbum(initialId: string | null = null) {
    setAlbumInitialId(initialId);
    setAlbumOpen(true);
  }

  useEffect(() => {
    if (formOpen && !editingId && formStep === 1) {
      const id = window.setTimeout(() => amountInputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [formOpen, editingId, formStep]);

  function openNewForm(
    nextPreset: FormPreset,
    prefill?: { place?: string; title?: string; date?: string },
  ) {
    setEditingId(null);
    setFormStep(1);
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
    setAmountRaw(formatAmountInput(String(entry.amount)));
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

  function advanceToStep2() {
    const amount = parseAmountInput(amountRaw);
    const trimmedTitle = title.trim();
    if (amount <= 0) {
      setError("금액을 1원 이상 입력해 주세요.");
      amountInputRef.current?.focus();
      return;
    }
    if (!trimmedTitle) {
      setError("항목이나 메뉴 이름을 입력해 주세요.");
      titleInputRef.current?.focus();
      return;
    }
    amountInputRef.current?.blur();
    titleInputRef.current?.blur();
    setError(null);
    setFormStep(2);
  }

  async function submitForm() {
    if (busy) return;
    if (!editingId && formStep === 1) {
      advanceToStep2();
      return;
    }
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
      if (confirmDeleteId === id) setConfirmDeleteId(null);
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
    if (filterWeek !== null) {
      const minDay = filterWeek * 7 + 1;
      const maxDay = (filterWeek + 1) * 7;
      entries = entries.filter((e) => {
        const d = Number(e.entryDate.slice(8, 10));
        return d >= minDay && d <= maxDay;
      });
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      entries = entries.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.place.toLowerCase().includes(q) ||
          e.review.toLowerCase().includes(q) ||
          (CATEGORY_LABEL[e.category] ?? "").toLowerCase().includes(q),
      );
    }
    return entries;
  }, [data, selectedDate, filterCat, filterWeek, searchQuery]);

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
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-6">
        {/* 통합 1줄 헤더: 월 이동 + 가계부|통계 스위치 + 검색 + 다운로드 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => {
                setFilterCat(null);
                setFilterWeek(null);
                setSelectedDate(null);
                setMonthKey((m) => shiftMonthKey(m, -1));
              }}
              aria-label="이전 달"
              className="grid size-7 place-items-center rounded-full text-[#4E5968] hover:bg-[#F4F5F7] dark:text-[#C9CDD2] dark:hover:bg-[#1C212B]"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterCat(null);
                setFilterWeek(null);
                setSelectedDate(null);
                setMonthKey(todayKeyKst().slice(0, 7));
              }}
              className="rounded-xl px-1.5 py-1 text-[16px] font-extrabold tracking-tight text-[#191F28] hover:bg-[#F4F5F7] dark:text-[#F2F4F6] dark:hover:bg-[#1C212B]"
              title={formatFullMonth(monthKey)}
            >
              {formatCompactMonth(monthKey)}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterCat(null);
                setFilterWeek(null);
                setSelectedDate(null);
                setMonthKey((m) => shiftMonthKey(m, 1));
              }}
              aria-label="다음 달"
              className="grid size-7 place-items-center rounded-full text-[#4E5968] hover:bg-[#F4F5F7] dark:text-[#C9CDD2] dark:hover:bg-[#1C212B]"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="grid grid-cols-2 rounded-full bg-[#F4F5F7] p-0.5 dark:bg-[#1C212B]">
              {(
                [
                  { id: "home", label: "가계부" },
                  { id: "stats", label: "통계" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={cn(
                    "h-7 rounded-full px-3 text-[11px] font-bold transition-all",
                    view === tab.id
                      ? "bg-white text-[#3182F6] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-[#171A21] dark:text-[#60A5FA]"
                      : "text-[#8B95A1] hover:text-[#4E5968] dark:hover:text-[#C9CDD2]",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {view === "home" ? (
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => {
                    if (v) setSearchQuery("");
                    return !v;
                  });
                }}
                aria-label="내역 검색"
                title="내역 검색"
                className={cn(
                  "grid size-8 place-items-center rounded-full transition-colors",
                  searchOpen || searchQuery
                    ? "bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#60A5FA]"
                    : "bg-[#F4F5F7] text-[#4E5968] hover:bg-[#EBF4FF] hover:text-[#3182F6] dark:bg-[#1C212B] dark:text-[#C9CDD2] dark:hover:bg-[#1A2740] dark:hover:text-[#60A5FA]",
                )}
              >
                <Search className="size-3.5" />
              </button>
            ) : null}

            <div className="relative">
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                aria-label="엑셀 내보내기"
                title="엑셀(.xlsx) 내보내기"
                className="grid size-8 place-items-center rounded-full bg-[#F4F5F7] text-[#4E5968] transition-colors hover:bg-[#EBF4FF] hover:text-[#3182F6] dark:bg-[#1C212B] dark:text-[#C9CDD2] dark:hover:bg-[#1A2740] dark:hover:text-[#60A5FA]"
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
                  <div className="absolute right-0 z-30 mt-1.5 w-44 overflow-hidden rounded-2xl bg-white p-1 shadow-[0_12px_32px_rgba(0,0,0,0.16)] ring-1 ring-black/[0.06] dark:bg-[#171A21] dark:ring-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => triggerExcelExport("month")}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-[#191F28] hover:bg-[#EBF4FF] hover:text-[#3182F6] dark:text-[#F2F4F6] dark:hover:bg-[#1A2740] dark:hover:text-[#60A5FA]"
                    >
                      <span>{formatFullMonth(monthKey)} (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerExcelExport("all")}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12px] font-semibold text-[#191F28] hover:bg-[#EBF4FF] hover:text-[#3182F6] dark:text-[#F2F4F6] dark:hover:bg-[#1A2740] dark:hover:text-[#60A5FA]"
                    >
                      <span>전체 기간 (.xlsx)</span>
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {/* === VIEW 1: 가계부 홈 === */}
        {view === "home" ? (
          <div key="home" className="mt-3.5">
            <div
              className={cn(
                "grid transition-[grid-template-rows,opacity,margin] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                searchOpen
                  ? "mb-2.5 grid-rows-[1fr] opacity-100"
                  : "pointer-events-none mb-0 grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="overflow-hidden">
                <div className="relative py-0.5">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#8B95A1]" />
                  <Input
                    ref={searchInputRef}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="항목, 식당, 리뷰 검색"
                    tabIndex={searchOpen ? 0 : -1}
                    className="h-9 rounded-2xl border-0 bg-white pr-8 pl-9 text-[12px] shadow-none ring-1 ring-black/[0.06] dark:bg-[#171A21] dark:ring-white/[0.08]"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="검색어 지우기"
                      className="absolute top-1/2 right-2.5 grid size-5 -translate-y-1/2 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
                    >
                      <X className="size-3" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {/* 슬림 월간 요약 카드 + 4개 컴팩트 아이콘 바 */}
              <div className="rounded-[20px] bg-white px-3.5 py-2.5 ring-1 ring-black/[0.05] dark:bg-[#171A21] dark:ring-white/[0.07]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="shrink-0 text-[11px] font-semibold text-[#8B95A1]">
                      이번 달 지출
                    </span>
                    <span className="truncate text-[17px] leading-tight font-extrabold tracking-tight text-[#191F28] tabular-nums dark:text-[#F2F4F6]">
                      {formatKrw(summary?.totalExpense ?? 0)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetInput(
                        summary && summary.monthlyLimit > 0
                          ? formatAmountInput(String(summary.monthlyLimit))
                          : "",
                      );
                      setEditingBudget((v) => !v);
                    }}
                    className="shrink-0 rounded-full bg-[#F4F5F7] px-2 py-0.5 text-[10px] font-bold text-[#4E5968] transition-colors hover:bg-[#EBF4FF] hover:text-[#3182F6] dark:bg-[#1C212B] dark:text-[#C9CDD2] dark:hover:bg-[#1A2740] dark:hover:text-[#60A5FA]"
                  >
                    {summary && summary.monthlyLimit > 0
                      ? `예산 ${budgetRatio}%`
                      : "+ 예산"}
                  </button>
                </div>

                <div className="mt-1 flex items-center gap-2.5 text-[11px] text-[#8B95A1]">
                  <span>
                    오늘{" "}
                    <strong className="font-bold text-[#4E5968] tabular-nums dark:text-[#C9CDD2]">
                      {formatKrw(summary?.todayExpense ?? 0)}
                    </strong>
                  </span>
                  {(summary?.totalIncome ?? 0) > 0 ? (
                    <span>
                      수입{" "}
                      <strong className="font-bold text-[#3182F6] tabular-nums dark:text-[#60A5FA]">
                        +{formatKrw(summary?.totalIncome ?? 0)}
                      </strong>
                    </span>
                  ) : null}
                </div>

                <div
                  className={cn(
                    "grid transition-[grid-template-rows,opacity,margin] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                    editingBudget
                      ? "mt-2 grid-rows-[1fr] opacity-100"
                      : "pointer-events-none mt-0 grid-rows-[0fr] opacity-0",
                  )}
                >
                  <div className="overflow-hidden">
                    <form
                      onSubmit={handleSaveBudget}
                      className="flex items-center gap-1.5"
                    >
                      <Input
                        inputMode="numeric"
                        value={budgetInput}
                        onChange={(e) =>
                          setBudgetInput(formatAmountInput(e.target.value))
                        }
                        placeholder="월 예산 금액 (예: 800,000)"
                        tabIndex={editingBudget ? 0 : -1}
                        className="h-8 flex-1 rounded-xl border-0 bg-[#F4F5F7] px-2.5 text-[12px] tabular-nums shadow-none dark:bg-[#1C212B]"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={busy}
                        tabIndex={editingBudget ? 0 : -1}
                        className="h-8 rounded-xl bg-[#3182F6] px-3 text-[11px] font-bold text-white hover:bg-[#1B64DA]"
                      >
                        저장
                      </Button>
                      <button
                        type="button"
                        tabIndex={editingBudget ? 0 : -1}
                        onClick={() => setEditingBudget(false)}
                        className="grid size-8 place-items-center rounded-xl text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
                        aria-label="예산 편집 닫기"
                      >
                        <X className="size-3.5" />
                      </button>
                    </form>
                  </div>
                </div>

                {summary && summary.monthlyLimit > 0 && budgetRatio !== null ? (
                  <div className="mt-2">
                    <div className="h-1 overflow-hidden rounded-full bg-[#F0F2F5] dark:bg-[#232936]">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          budgetRatio > 100
                            ? "bg-[#F04452]"
                            : budgetRatio >= 80
                              ? "bg-[#F59E0B]"
                              : "bg-[#3182F6] dark:bg-[#4B8FFF]",
                        )}
                        style={{ width: `${Math.min(100, budgetRatio)}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {/* 역할이 명확한 4개 컴팩트 아이콘 퀵 액션 */}
                <div className="mt-2.5 grid grid-cols-4 gap-1.5 border-t border-[#F2F4F6] pt-2.5 dark:border-[#232936]">
                  {[
                    {
                      label: "기록 추가",
                      icon: Plus,
                      primary: true,
                      onClick: () => openNewForm("lunch"),
                    },
                    {
                      label: "오늘 뭐 먹지",
                      icon: Dices,
                      onClick: () => setDrawModalOpen(true),
                    },
                    {
                      label: "먹짱일기 앨범",
                      icon: Images,
                      badge: photos.length > 0 ? photos.length : undefined,
                      onClick: () => openAlbum(null),
                    },
                    {
                      label: "내 맛집 리뷰",
                      icon: Star,
                      badge:
                        (placesData?.places.length ?? 0) > 0
                          ? placesData?.places.length
                          : undefined,
                      onClick: () => setPlacesModalOpen(true),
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
                        className={cn(
                          "relative grid h-9 place-items-center rounded-xl transition-all active:scale-95",
                          item.primary
                            ? "bg-[#3182F6] text-white hover:bg-[#1B64DA] dark:bg-[#4B8FFF]"
                            : "bg-[#F4F5F7] text-[#333D4B] hover:bg-[#EBF4FF] hover:text-[#3182F6] dark:bg-[#1C212B] dark:text-[#C9CDD2] dark:hover:bg-[#1A2740] dark:hover:text-[#60A5FA]",
                        )}
                      >
                        <Icon className="size-4" />
                        {item.badge ? (
                          <span className="absolute top-1 right-1.5 rounded-full bg-[#3182F6] px-1 text-[8.5px] leading-[13px] font-bold text-white tabular-nums dark:bg-[#4B8FFF]">
                            {item.badge > 99 ? "99+" : item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

            {/* 일별 지출 미니 캘린더 */}
            <LedgerMiniCalendar
              monthKey={monthKey}
              entries={data?.entries ?? []}
              selectedDate={selectedDate}
              open={calendarOpen}
              onToggleOpen={() => setCalendarOpen((v) => !v)}
              onSelectDate={setSelectedDate}
            />

            {/* 활성 필터 바 */}
            {selectedDate || filterCat || filterWeek !== null ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedDate ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-[#3182F6] px-3 text-[11px] font-bold text-white dark:bg-[#4B8FFF]">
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
                {filterWeek !== null ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-[#3182F6] px-3 text-[11px] font-bold text-white dark:bg-[#4B8FFF]">
                    {formatWeekLabel(filterWeek)}
                    <button
                      type="button"
                      onClick={() => setFilterWeek(null)}
                      aria-label="주차 필터 해제"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ) : null}
                {filterCat ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-[#191F28] px-3 text-[11px] font-bold text-white dark:bg-[#2A303C]">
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
                      openNewForm("lunch", { date: selectedDate })
                    }
                    className="ml-auto inline-flex h-7 items-center gap-1 rounded-full bg-[#EBF4FF] px-2.5 text-[11px] font-bold text-[#3182F6] hover:bg-[#DCEBFF] dark:bg-[#1A2740] dark:text-[#7BB0FF]"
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
                    className="h-14 animate-pulse rounded-2xl bg-[#EAECEF] dark:bg-[#1C212B]"
                  />
                ))}
              </div>
            ) : groupedByDate.length === 0 ? (
              <div className="rounded-[22px] bg-white px-5 py-8 text-center ring-1 ring-black/[0.05] dark:bg-[#171A21] dark:ring-white/[0.07]">
                <Wallet className="mx-auto size-6 text-[#8B95A1]" />
                <p className="mt-2 text-[13px] font-bold text-[#4E5968] dark:text-[#C9CDD2]">
                  {searchQuery.trim()
                    ? `“${searchQuery.trim()}” 검색 결과가 없어요`
                    : selectedDate
                      ? "선택한 날의 기록이 없어요"
                      : filterWeek !== null
                        ? `${formatWeekLabel(filterWeek)} 기록이 없어요`
                        : filterCat
                          ? `${CATEGORY_LABEL[filterCat as LedgerCategory] ?? filterCat} 내역이 없어요`
                          : "이번 달 기록이 아직 없어요"}
                </p>
                <p className="mt-0.5 text-[11px] text-[#8B95A1]">
                  {searchQuery.trim()
                    ? "다른 검색어로 찾아보세요."
                    : "위의 + 버튼을 눌러 가볍게 기록해 보세요."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {groupedByDate.map(([dateKey, group]) => (
                  <div key={dateKey}>
                    <div className="mb-1 flex items-center justify-between px-1">
                      <span className="text-[11.5px] font-bold text-[#8B95A1]">
                        {formatKoreanDate(dateKey)}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                        {group.income > 0 ? (
                          <span className="text-[#3182F6] dark:text-[#60A5FA]">
                            +{formatKrw(group.income)}
                          </span>
                        ) : null}
                        {group.expense > 0 ? (
                          <span className="text-[#4E5968] dark:text-[#C9CDD2]">
                            {formatKrw(group.expense)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <ul className="divide-y divide-[#F2F4F6] overflow-hidden rounded-[22px] bg-white ring-1 ring-black/[0.05] dark:divide-[#232936] dark:bg-[#171A21] dark:ring-white/[0.07]">
                      {group.entries.map((entry) => {
                        const expanded = expandedId === entry.id;
                        return (
                          <li key={entry.id}>
                            <div className="flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[#F7F8FA] dark:hover:bg-[#1C212B]/60">
                              {entry.photoUrl ? (
                                <button
                                  type="button"
                                  onClick={() => openAlbum(entry.id)}
                                  aria-label={`${entry.title} 사진 크게 보기`}
                                  className="size-10 shrink-0 overflow-hidden rounded-xl bg-[#F4F5F7] ring-1 ring-black/[0.05] transition-transform hover:scale-105 dark:bg-[#1C212B] dark:ring-white/[0.08]"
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
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  setExpandedId(expanded ? null : entry.id);
                                }}
                                className="flex min-w-0 flex-1 items-center justify-between gap-2.5 text-left"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={cn(
                                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                        entry.kind === "income"
                                          ? "bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#7BB0FF]"
                                          : entry.category === "lunch"
                                            ? "bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#7BB0FF]"
                                            : "bg-[#F4F5F7] text-[#4E5968] dark:bg-[#1C212B] dark:text-[#C9CDD2]",
                                      )}
                                    >
                                      {CATEGORY_LABEL[entry.category]}
                                    </span>
                                    <span className="truncate text-[13px] font-bold text-[#191F28] dark:text-[#F2F4F6]">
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
                                      ? "text-[#3182F6] dark:text-[#60A5FA]"
                                      : "text-[#191F28] dark:text-[#F2F4F6]",
                                  )}
                                >
                                  {entry.kind === "income" ? "+" : "-"}
                                  {formatKrw(entry.amount)}
                                </span>
                              </button>
                            </div>

                            <div
                              className={cn(
                                "grid transition-all duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                                expanded
                                  ? "grid-rows-[1fr] opacity-100"
                                  : "pointer-events-none grid-rows-[0fr] opacity-0",
                              )}
                            >
                              <div className="overflow-hidden">
                                <div className="border-t border-[#F2F4F6] bg-[#F7F8FA] px-3.5 py-2.5 dark:border-[#232936] dark:bg-[#151820]">
                                  {entry.photoUrl ? (
                                    <button
                                      type="button"
                                      onClick={() => openAlbum(entry.id)}
                                      className="mb-2 block w-full overflow-hidden rounded-2xl bg-[#F4F5F7] ring-1 ring-black/[0.05] dark:bg-[#1C212B] dark:ring-white/[0.08]"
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
                                    <p className="mb-2 text-[12px] leading-relaxed text-[#4E5968] dark:text-[#C9CDD2]">
                                      {entry.review}
                                    </p>
                                  ) : null}
                                  <div className="flex items-center justify-end gap-1.5">
                                    {confirmDeleteId === entry.id ? (
                                      <>
                                        <span className="mr-auto text-[11px] font-semibold text-[#F04452]">
                                          정말 삭제할까요?
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setConfirmDeleteId(null)
                                          }
                                          className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B7684] ring-1 ring-black/[0.06] hover:text-[#191F28] dark:bg-[#1C212B] dark:text-[#C9CDD2] dark:ring-white/[0.08]"
                                        >
                                          취소
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void handleDelete(entry.id)
                                          }
                                          className="rounded-lg bg-[#F04452] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#D93644]"
                                        >
                                          삭제 확인
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => openEditForm(entry)}
                                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4E5968] ring-1 ring-black/[0.06] hover:text-[#3182F6] dark:bg-[#1C212B] dark:text-[#C9CDD2] dark:ring-white/[0.08]"
                                        >
                                          <Pencil className="size-3" />
                                          수정
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            setConfirmDeleteId(entry.id)
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#F04452] ring-1 ring-[#F04452]/25 hover:bg-[#FFF5F5] dark:bg-[#1C212B]"
                                        >
                                          <Trash2 className="size-3" />
                                          삭제
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        ) : (
          /* === VIEW 2: 통계 탭 === */
          <div key="stats" className="totd-fade-in mt-3.5">
            <LedgerStats
              monthKey={monthKey}
              entries={data?.entries ?? []}
              totalExpense={summary?.totalExpense ?? 0}
              totalIncome={summary?.totalIncome ?? 0}
              prevMonthExpense={summary?.prevMonthExpense ?? 0}
              onSelectCategory={(cat) => {
                setFilterCat(cat);
                setFilterWeek(null);
                setSelectedDate(null);
                setView("home");
              }}
              onSelectWeek={(weekIdx) => {
                setFilterWeek(weekIdx);
                setSelectedDate(null);
                setView("home");
              }}
            />
          </div>
        )}
      </div>

      {/* === 중앙 모달 1: 기록 추가 (부드러운 2단계 슬라이드) / 수정 (1페이지) === */}
      <AnimatedModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        ariaLabel={editingId ? "내역 수정" : "기록 추가"}
        maxWidthClass="max-w-[388px]"
      >
        <form
          onSubmit={(e) => e.preventDefault()}
          className="flex max-h-[84vh] flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#F0F2F5] px-4 py-3 dark:border-[#232936]">
            <div className="flex items-center gap-1 rounded-full bg-[#F4F5F7] p-0.5 dark:bg-[#1C212B]">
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
                      ? "bg-white text-[#3182F6] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#171A21] dark:text-[#60A5FA]"
                      : "text-[#8B95A1]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="입력 닫기"
              className="grid size-8 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3.5">
            {!editingId ? (
              <>
                {/* 2단계 전환 시 위로 쏙 올라와 고정되는 금액·메뉴 요약 카드 */}
                <div
                  className={cn(
                    "grid transition-all duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                    formStep === 2
                      ? "mb-3 translate-y-0 grid-rows-[1fr] opacity-100"
                      : "pointer-events-none translate-y-3 grid-rows-[0fr] opacity-0",
                  )}
                >
                  <div className="overflow-hidden">
                    <button
                      type="button"
                      tabIndex={formStep === 2 ? 0 : -1}
                      onClick={() => setFormStep(1)}
                      className="flex w-full items-center justify-between gap-2 rounded-2xl bg-[#EBF4FF] px-3.5 py-2.5 text-left transition-colors hover:bg-[#DCEBFF] dark:bg-[#1A2740] dark:hover:bg-[#223456]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[16px] font-extrabold text-[#191F28] tabular-nums dark:text-[#F2F4F6]">
                          {formatKrw(parseAmountInput(amountRaw))}
                        </p>
                        <p className="truncate text-[12px] font-semibold text-[#3182F6] dark:text-[#7BB0FF]">
                          {title.trim() || "항목"} ·{" "}
                          {entryDate.slice(5).replace("-", ".")}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[10.5px] font-bold text-[#4E5968] dark:bg-[#151820] dark:text-[#C9CDD2]">
                        <Pencil className="size-2.5" />
                        수정
                      </span>
                    </button>
                  </div>
                </div>

                {/* 1단계 금액·메뉴·날짜 (2단계로 넘어가면 위로 부드럽게 접힘) */}
                <div
                  className={cn(
                    "grid transition-all duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                    formStep === 1
                      ? "translate-y-0 grid-rows-[1fr] opacity-100"
                      : "pointer-events-none -translate-y-4 grid-rows-[0fr] opacity-0",
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="space-y-3.5 px-1 py-2.5">
                      <div>
                        <label className="text-[11px] font-bold text-[#8B95A1]">
                          얼마였나요?
                        </label>
                        <div className="relative mt-1.5">
                          <Input
                            ref={amountInputRef}
                            inputMode="numeric"
                            value={amountRaw}
                            tabIndex={formStep === 1 ? 0 : -1}
                            onChange={(e) =>
                              setAmountRaw(formatAmountInput(e.target.value))
                            }
                            onKeyDown={(e) => {
                              if (
                                e.key === "Enter" &&
                                !e.nativeEvent.isComposing
                              ) {
                                e.preventDefault();
                                if (!title.trim()) {
                                  titleInputRef.current?.focus();
                                } else {
                                  advanceToStep2();
                                }
                              }
                            }}
                            placeholder="0"
                            className="h-14 rounded-2xl border-0 bg-[#F4F5F7] pr-9 pl-4 text-[24px] font-extrabold tracking-tight text-[#191F28] tabular-nums shadow-none dark:bg-[#1C212B] dark:text-[#F2F4F6]"
                          />
                          <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[14px] font-bold text-[#8B95A1]">
                            원
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-[#8B95A1]">
                          {preset === "lunch"
                            ? "무엇을 먹었나요?"
                            : preset === "income"
                              ? "어떤 수입인가요?"
                              : "어디에 썼나요?"}
                        </label>
                        <Input
                          ref={titleInputRef}
                          value={title}
                          tabIndex={formStep === 1 ? 0 : -1}
                          onChange={(e) => setTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (
                              e.key === "Enter" &&
                              !e.nativeEvent.isComposing
                            ) {
                              e.preventDefault();
                              advanceToStep2();
                            }
                          }}
                          placeholder={
                            preset === "lunch"
                              ? "예: 김치찌개, 돈까스"
                              : preset === "income"
                                ? "예: 월급, 용돈"
                                : "예: 아메리카노, 지하철"
                          }
                          className="mt-1.5 h-11 rounded-2xl border-0 bg-[#F4F5F7] px-4 text-[14px] font-semibold shadow-none dark:bg-[#1C212B]"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] font-semibold text-[#8B95A1]">
                          날짜
                        </span>
                        <Input
                          type="date"
                          value={entryDate}
                          tabIndex={formStep === 1 ? 0 : -1}
                          onChange={(e) => setEntryDate(e.target.value)}
                          className="h-8 w-[134px] rounded-xl border-0 bg-[#F4F5F7] px-2.5 text-[11.5px] font-semibold text-[#4E5968] tabular-nums shadow-none dark:bg-[#1C212B] dark:text-[#C9CDD2]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* 수정 모드: 금액 + 날짜 + 메뉴를 한 페이지 상단에 그대로 배치 */
              <div className="mb-3 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Input
                      inputMode="numeric"
                      value={amountRaw}
                      onChange={(e) =>
                        setAmountRaw(formatAmountInput(e.target.value))
                      }
                      placeholder="금액"
                      className="h-11 rounded-2xl border-0 bg-[#F4F5F7] pr-7 pl-3.5 text-[17px] font-extrabold text-[#191F28] tabular-nums shadow-none dark:bg-[#1C212B] dark:text-[#F2F4F6]"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[12px] font-bold text-[#8B95A1]">
                      원
                    </span>
                  </div>
                  <Input
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="h-11 w-[132px] rounded-2xl border-0 bg-[#F4F5F7] px-2.5 text-[12px] font-semibold text-[#4E5968] tabular-nums shadow-none dark:bg-[#1C212B] dark:text-[#C9CDD2]"
                  />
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
                  className="h-10 rounded-2xl border-0 bg-[#F4F5F7] px-3.5 text-[13px] font-medium shadow-none dark:bg-[#1C212B]"
                />
              </div>
            )}

            {/* 2단계 세부 항목 (신규 2단계에서 아래에서 부드럽게 올라옴 / 수정 모드에서는 항상 표시) */}
            <div
              className={cn(
                "grid transition-all duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                editingId || formStep === 2
                  ? "translate-y-0 grid-rows-[1fr] opacity-100"
                  : "pointer-events-none translate-y-4 grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="space-y-3 overflow-hidden">
                {/* 1줄 가로 스크롤 카테고리 */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {activeCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategory(cat.id);
                        if (cat.id === "lunch") setShowPlaceFields(true);
                      }}
                      className={cn(
                        "shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                        category === cat.id
                          ? "bg-[#3182F6] text-white dark:bg-[#4B8FFF]"
                          : "bg-[#F4F5F7] text-[#4E5968] hover:bg-[#EAECEF] dark:bg-[#1C212B] dark:text-[#C9CDD2]",
                      )}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {/* 결제수단 */}
                <div className="flex items-center gap-1.5">
                  {PAYMENT_OPTIONS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPayment(p.id)}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        payment === p.id
                          ? "bg-[#191F28] text-white dark:bg-[#F2F4F6] dark:text-[#0F1115]"
                          : "bg-[#F4F5F7] text-[#8B95A1] dark:bg-[#1C212B]",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                {/* 식당 · 별점 · 사진 */}
                {preset !== "income" ? (
                  showPlaceFields ? (
                    <div className="space-y-2.5 rounded-2xl bg-[#F7F8FA] p-3 dark:bg-[#1C212B]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[#4E5968] dark:text-[#C9CDD2]">
                          식당 · 별점 · 먹짱사진
                        </span>
                        {preset !== "lunch" ? (
                          <button
                            type="button"
                            onClick={() => setShowPlaceFields(false)}
                            className="text-[11px] text-[#8B95A1]"
                          >
                            접기
                          </button>
                        ) : null}
                      </div>
                      <Input
                        list="totd-place-suggestions"
                        value={place}
                        onChange={(e) => setPlace(e.target.value)}
                        placeholder="식당 / 카페 이름"
                        className="h-9 rounded-xl border-0 bg-white px-3 text-[12px] shadow-none dark:bg-[#151820]"
                      />
                      <datalist id="totd-place-suggestions">
                        {placeDatalist.map((p) => (
                          <option key={p} value={p} />
                        ))}
                      </datalist>
                      <div className="flex items-center gap-1">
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
                                  : "text-[#CFD7E3] dark:text-[#3A4252]",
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
                        placeholder="한 줄 리뷰 또는 메모"
                        className="h-9 rounded-xl border-0 bg-white px-3 text-[12px] shadow-none dark:bg-[#151820]"
                      />

                      <div>
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoFileChange}
                          className="hidden"
                        />
                        {photoUrl ? (
                          <div className="flex items-center gap-2.5 rounded-xl bg-white p-2 dark:bg-[#151820]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photoUrl}
                              alt="첨부한 음식 사진"
                              className="size-12 shrink-0 rounded-lg object-cover"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={photoBusy}
                                onClick={() => photoInputRef.current?.click()}
                                className="rounded-full bg-[#EBF4FF] px-2.5 py-1 text-[11px] font-bold text-[#3182F6] dark:bg-[#1A2740] dark:text-[#7BB0FF]"
                              >
                                변경
                              </button>
                              <button
                                type="button"
                                onClick={() => setPhotoUrl("")}
                                className="rounded-full bg-[#F4F5F7] px-2.5 py-1 text-[11px] font-semibold text-[#6B7684] dark:bg-[#1C212B] dark:text-[#8B95A1]"
                              >
                                삭제
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={photoBusy}
                            onClick={() => photoInputRef.current?.click()}
                            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#CBD5E1] bg-white text-[12px] font-bold text-[#3182F6] transition-colors hover:bg-[#EBF4FF]/60 disabled:opacity-60 dark:border-[#323B4B] dark:bg-[#151820] dark:text-[#60A5FA]"
                          >
                            <Camera className="size-3.5" />
                            {photoBusy ? "사진 정리 중…" : "음식 사진 첨부"}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Input
                        value={review}
                        onChange={(e) => setReview(e.target.value)}
                        placeholder="메모 (선택)"
                        className="h-9 flex-1 rounded-xl border-0 bg-[#F4F5F7] px-3 text-[12px] shadow-none dark:bg-[#1C212B]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPlaceFields(true)}
                        className="shrink-0 rounded-full bg-[#EBF4FF] px-2.5 py-1.5 text-[11px] font-bold text-[#3182F6] dark:bg-[#1A2740] dark:text-[#7BB0FF]"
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
                    className="h-9 rounded-xl border-0 bg-[#F4F5F7] px-3 text-[12px] shadow-none dark:bg-[#1C212B]"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-[#F0F2F5] px-4 py-3 dark:border-[#232936]">
            {!editingId && formStep === 1 ? (
              <Button
                key="ledger-step-next"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  advanceToStep2();
                }}
                disabled={parseAmountInput(amountRaw) <= 0 || !title.trim()}
                className="h-11 w-full rounded-2xl bg-[#3182F6] text-[13.5px] font-bold text-white hover:bg-[#1B64DA] disabled:opacity-45"
              >
                다음
              </Button>
            ) : (
              <Button
                key="ledger-step-submit"
                type="button"
                disabled={busy}
                onClick={() => void submitForm()}
                className="h-11 w-full rounded-2xl bg-[#3182F6] text-[13.5px] font-bold text-white hover:bg-[#1B64DA]"
              >
                {editingId ? "수정 저장" : "저장"}
              </Button>
            )}
          </div>
        </form>
      </AnimatedModal>

      {/* === 중앙 모달 2: 내 맛집 리뷰 === */}
      <AnimatedModal
        open={placesModalOpen}
        onClose={() => setPlacesModalOpen(false)}
        ariaLabel="내 맛집 리뷰"
        maxWidthClass="max-w-[392px]"
      >
            <div className="flex items-center justify-between gap-2 border-b border-[#F0F2F5] px-4 py-3 dark:border-[#232936]">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-full bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#60A5FA]">
                  <Utensils className="size-3.5" />
                </span>
                <h2 className="text-[15px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                  내 맛집
                </h2>
                <span className="rounded-full bg-[#EBF4FF] px-2 py-0.5 text-[10px] font-bold text-[#3182F6] tabular-nums dark:bg-[#1A2740] dark:text-[#7BB0FF]">
                  {placesData?.places.length ?? 0}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPlacesModalOpen(false);
                    openAlbum(null);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-[#EBF4FF] px-2.5 text-[11px] font-bold text-[#3182F6] hover:bg-[#DCEBFF] dark:bg-[#1A2740] dark:text-[#7BB0FF]"
                >
                  <Images className="size-3" />
                  먹짱일기 보기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlacesModalOpen(false);
                    openNewForm("lunch");
                  }}
                  aria-label="맛집 리뷰 추가"
                  className="grid size-7 place-items-center rounded-full bg-[#F4F5F7] text-[#4E5968] hover:bg-[#EBF4FF] hover:text-[#3182F6] dark:bg-[#1C212B] dark:text-[#C9CDD2]"
                >
                  <Plus className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPlacesModalOpen(false)}
                  aria-label="닫기"
                  className="grid size-7 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5">
              {(placesData?.places.length ?? 0) > 0 ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#8B95A1]" />
                      <Input
                        value={placeSearch}
                        onChange={(e) => setPlaceSearch(e.target.value)}
                        placeholder="식당·메뉴 검색"
                        className="h-8 rounded-full border-0 bg-[#F4F5F7] pl-8 text-[11.5px] shadow-none dark:bg-[#1C212B]"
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
                            : "bg-[#F4F5F7] text-[#6B7684] dark:bg-[#1C212B] dark:text-[#8B95A1]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <ul className="mt-3 space-y-2">
                    {sortedPlaces.map((p) => {
                      const open = expandedPlace === p.place;
                      const latestReview = p.reviews.find((r) =>
                        r.review.trim(),
                      );
                      return (
                        <li
                          key={p.place}
                          className="overflow-hidden rounded-2xl bg-[#F7F8FA] ring-1 ring-black/[0.04] dark:bg-[#1C212B] dark:ring-white/[0.06]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPlace(open ? null : p.place)
                            }
                            className="flex w-full items-center justify-between gap-2.5 px-3 py-2.5 text-left"
                          >
                            {p.latestPhoto ? (
                              <span className="size-11 shrink-0 overflow-hidden rounded-xl bg-[#EAECEF] dark:bg-[#151820]">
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
                                <span className="truncate text-[13px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                                  {p.place}
                                </span>
                                {p.avgRating !== null ? (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#F59E0B] dark:bg-[#151820]">
                                    <Star className="size-2.5 fill-current" />
                                    {p.avgRating.toFixed(1)}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#8B95A1]">
                                {p.visitCount}회 · 평균 {formatKrw(p.avgPrice)}{" "}
                                · {p.lastMenu}
                              </p>
                              {latestReview && !open ? (
                                <p className="mt-0.5 truncate text-[11px] text-[#4E5968] dark:text-[#C9CDD2]">
                                  “{latestReview.review}”
                                </p>
                              ) : null}
                            </div>
                          </button>

                          <div
                            className={cn(
                              "grid transition-all duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                              open
                                ? "grid-rows-[1fr] opacity-100"
                                : "pointer-events-none grid-rows-[0fr] opacity-0",
                            )}
                          >
                            <div className="overflow-hidden">
                              <div className="border-t border-[#EAECEF] bg-white px-3 py-2.5 dark:border-[#262D3B] dark:bg-[#151820]">
                                <ul className="space-y-1.5">
                                  {p.reviews.map((r) => (
                                    <li
                                      key={r.id}
                                      className="flex items-start gap-2 rounded-xl bg-[#F7F8FA] px-2.5 py-1.5 text-[11px] dark:bg-[#1C212B]"
                                    >
                                      {r.photoUrl ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPlacesModalOpen(false);
                                            openAlbum(r.id);
                                          }}
                                          aria-label={`${r.title} 사진 보기`}
                                          className="size-10 shrink-0 overflow-hidden rounded-lg bg-[#EAECEF] dark:bg-[#151820]"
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
                                          <span className="truncate font-bold text-[#191F28] dark:text-[#F2F4F6]">
                                            {r.title}
                                          </span>
                                          <span className="shrink-0 text-[#8B95A1] tabular-nums">
                                            {formatKrw(r.amount)} · {r.entryDate}
                                          </span>
                                        </div>
                                        {r.rating !== null || r.review ? (
                                          <p className="mt-0.5 text-[#4E5968] dark:text-[#C9CDD2]">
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
                                  onClick={() => {
                                    setPlacesModalOpen(false);
                                    openNewForm("lunch", {
                                      place: p.place,
                                      title: p.lastMenu,
                                    });
                                  }}
                                  className="mt-2 h-8 w-full rounded-xl bg-[#3182F6] text-[11px] font-bold text-white hover:bg-[#1B64DA]"
                                >
                                  + {p.place} 오늘 방문 기록
                                </Button>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <div className="rounded-[22px] bg-[#F7F8FA] px-5 py-10 text-center dark:bg-[#1C212B]">
                  <Utensils className="mx-auto size-7 text-[#8B95A1]" />
                  <p className="mt-2.5 text-[14px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                    아직 기록된 맛집이 없어요
                  </p>
                  <p className="mt-1 text-[12px] text-[#8B95A1]">
                    점심 기록에 식당 이름과 별점을 넣으면 여기에 자동으로 모여요.
                  </p>
                  <Button
                    type="button"
                    onClick={() => {
                      setPlacesModalOpen(false);
                      openNewForm("lunch");
                    }}
                    className="mt-4 h-9 rounded-full bg-[#3182F6] px-4 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
                  >
                    첫 맛집 기록하기
                  </Button>
                </div>
              )}
            </div>
      </AnimatedModal>

      {/* === 중앙 모달 3: 오늘 뭐 먹지 추첨 === */}
      <AnimatedModal
        open={drawModalOpen}
        onClose={() => setDrawModalOpen(false)}
        ariaLabel="오늘 뭐 먹지 추첨"
        maxWidthClass="max-w-[380px]"
        panelClassName="overflow-y-auto p-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="grid size-7 place-items-center rounded-full bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#60A5FA]">
              <Dices className="size-4" />
            </span>
            <h2 className="text-[15px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
              오늘 뭐 먹지?
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setDrawModalOpen(false)}
            aria-label="닫기"
            className="grid size-7 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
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
      </AnimatedModal>

      {/* === 모달 4: 먹짱일기 앨범 === */}
      <FoodDiaryAlbum
        open={albumOpen}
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
    </div>
  );
}
