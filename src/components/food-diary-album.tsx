"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pencil,
  Plus,
  Star,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CATEGORY_LABEL,
  formatKrw,
  type LedgerEntry,
} from "@/lib/ledger-types";
import { formatKoreanDate } from "@/lib/time";
import { cn } from "@/lib/utils";

type Props = {
  photos: LedgerEntry[];
  monthKey: string;
  initialPhotoId?: string | null;
  onClose: () => void;
  onAddPhotoEntry: () => void;
  onEditEntry: (entry: LedgerEntry) => void;
};

type AlbumFilter = "all" | "month" | "top";

export function FoodDiaryAlbum({
  photos,
  monthKey,
  initialPhotoId = null,
  onClose,
  onAddPhotoEntry,
  onEditEntry,
}: Props) {
  const [filter, setFilter] = useState<AlbumFilter>("all");
  const [activeId, setActiveId] = useState<string | null>(initialPhotoId);

  const filtered = useMemo(() => {
    if (filter === "month") {
      return photos.filter((p) => p.entryDate.startsWith(monthKey));
    }
    if (filter === "top") {
      return photos.filter((p) => p.rating !== null && p.rating >= 4);
    }
    return photos;
  }, [photos, filter, monthKey]);

  const activeIndex = useMemo(
    () => (activeId ? filtered.findIndex((p) => p.id === activeId) : -1),
    [filtered, activeId],
  );
  const activePhoto =
    activeIndex >= 0
      ? filtered[activeIndex]
      : activeId
        ? photos.find((p) => p.id === activeId) ?? null
        : null;

  function stepPhoto(delta: number) {
    if (filtered.length <= 1 || activeIndex < 0) return;
    const next = (activeIndex + delta + filtered.length) % filtered.length;
    setActiveId(filtered[next]!.id);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (activePhoto) setActiveId(null);
        else onClose();
      } else if (activePhoto && e.key === "ArrowLeft") {
        if (filtered.length > 1 && activeIndex >= 0) {
          const next = (activeIndex - 1 + filtered.length) % filtered.length;
          setActiveId(filtered[next]!.id);
        }
      } else if (activePhoto && e.key === "ArrowRight") {
        if (filtered.length > 1 && activeIndex >= 0) {
          const next = (activeIndex + 1) % filtered.length;
          setActiveId(filtered[next]!.id);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activePhoto, activeIndex, filtered, onClose]);

  return (
    <div className="totd-fade-in absolute inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="먹짱일기 닫기"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="먹짱일기 앨범"
        className="totd-modal-in relative z-[1] flex max-h-[86vh] w-full max-w-[392px] flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_20px_54px_rgba(0,0,0,0.28)] ring-1 ring-black/[0.06] dark:bg-[#171A21] dark:ring-white/[0.08]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#F0F2F5] px-4 py-3 dark:border-[#252B37]">
          <div className="flex items-center gap-2">
            {activePhoto ? (
              <button
                type="button"
                onClick={() => setActiveId(null)}
                aria-label="앨범 목록으로"
                className="grid size-7 place-items-center rounded-full bg-[#F4F5F7] text-[#4E5968] hover:bg-[#E5E8EB] dark:bg-[#1C212B] dark:text-[#C9CDD2]"
              >
                <ChevronLeft className="size-4" />
              </button>
            ) : (
              <span className="grid size-7 place-items-center rounded-full bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#60A5FA]">
                <Camera className="size-4" />
              </span>
            )}
            <div className="flex items-center gap-1.5">
              <h2 className="text-[15px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                먹짱일기
              </h2>
              <span className="rounded-full bg-[#EBF4FF] px-2 py-0.5 text-[10px] font-bold text-[#3182F6] tabular-nums dark:bg-[#1A2740] dark:text-[#7BB0FF]">
                {photos.length}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {!activePhoto ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddPhotoEntry();
                }}
                aria-label="사진 기록 추가"
                title="사진 기록 추가"
                className="grid size-8 place-items-center rounded-full bg-[#EBF4FF] text-[#3182F6] transition-colors hover:bg-[#DCEBFF] dark:bg-[#1A2740] dark:text-[#60A5FA]"
              >
                <Plus className="size-4" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="grid size-8 place-items-center rounded-full text-[#8B95A1] hover:bg-[#F4F5F7] dark:hover:bg-[#1C212B]"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {activePhoto ? (
          <div className="flex-1 overflow-y-auto p-4">
            <div className="relative overflow-hidden rounded-[22px] bg-[#0F1115]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePhoto.photoUrl}
                alt={activePhoto.place || activePhoto.title}
                className="max-h-[44vh] w-full object-cover"
              />
              {filtered.length > 1 && activeIndex >= 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => stepPhoto(-1)}
                    aria-label="이전 사진"
                    className="absolute top-1/2 left-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur-xs transition hover:bg-black/70"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepPhoto(1)}
                    aria-label="다음 사진"
                    className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur-xs transition hover:bg-black/70"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                  <span className="absolute right-2.5 bottom-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums backdrop-blur-xs">
                    {activeIndex + 1} / {filtered.length}
                  </span>
                </>
              ) : null}
            </div>

            <div className="mt-3.5 rounded-2xl bg-[#F7F8FA] p-3.5 dark:bg-[#1C212B]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#EBF4FF] px-2 py-0.5 text-[10px] font-bold text-[#3182F6] dark:bg-[#1A2740] dark:text-[#7BB0FF]">
                      {CATEGORY_LABEL[activePhoto.category]}
                    </span>
                    <span className="text-[11px] font-semibold text-[#8B95A1]">
                      {formatKoreanDate(activePhoto.entryDate)}
                    </span>
                  </div>
                  <p className="mt-1 text-[16px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                    {activePhoto.title}
                  </p>
                  {activePhoto.place ? (
                    <p className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-[#4E5968] dark:text-[#C9CDD2]">
                      <MapPin className="size-3.5 text-[#3182F6] dark:text-[#60A5FA]" />
                      {activePhoto.place}
                    </p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[14px] font-extrabold text-[#191F28] tabular-nums dark:text-[#F2F4F6]">
                    {formatKrw(activePhoto.amount)}
                  </p>
                  {activePhoto.rating !== null ? (
                    <p className="mt-0.5 inline-flex items-center gap-0.5 text-[12px] font-bold text-[#F59E0B]">
                      <Star className="size-3.5 fill-current" />
                      {activePhoto.rating}.0
                    </p>
                  ) : null}
                </div>
              </div>

              {activePhoto.review ? (
                <p className="mt-2.5 rounded-xl bg-white px-3 py-2 text-[12px] leading-relaxed text-[#4E5968] dark:bg-[#151820] dark:text-[#C9CDD2]">
                  {activePhoto.review}
                </p>
              ) : null}

              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditEntry(activePhoto);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-[11px] font-bold text-[#4E5968] ring-1 ring-black/[0.06] hover:text-[#3182F6] dark:bg-[#151820] dark:text-[#C9CDD2] dark:ring-white/[0.08]"
                >
                  <Pencil className="size-3" />
                  수정
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-3.5">
            {photos.length > 0 ? (
              <div className="mb-3 flex items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `전체 ${photos.length}` },
                    { id: "month", label: "이번 달" },
                    { id: "top", label: "★4 이상" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                      filter === tab.id
                        ? "bg-[#3182F6] text-white"
                        : "bg-[#F4F5F7] text-[#6B7684] hover:bg-[#EAECEF] dark:bg-[#1C212B] dark:text-[#8B95A1]",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : null}

            {filtered.length === 0 ? (
              <div className="rounded-[22px] bg-[#F7F8FA] px-5 py-10 text-center dark:bg-[#1C212B]">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#EBF4FF] text-[#3182F6] dark:bg-[#1A2740] dark:text-[#60A5FA]">
                  <Camera className="size-6" />
                </span>
                <p className="mt-3 text-[14px] font-extrabold text-[#191F28] dark:text-[#F2F4F6]">
                  {photos.length === 0
                    ? "아직 먹짱일기 사진이 없어요"
                    : "조건에 맞는 사진이 없어요"}
                </p>
                <p className="mt-1 text-[12px] text-[#8B95A1]">
                  점심·맛집 기록에 사진을 올리면 앨범처럼 모여요.
                </p>
                <Button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAddPhotoEntry();
                  }}
                  className="mt-4 h-9 rounded-full bg-[#3182F6] px-4 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
                >
                  <Camera className="mr-1.5 size-3.5" />
                  사진 남기기
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {filtered.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    className="group relative aspect-square overflow-hidden rounded-2xl bg-[#F4F5F7] text-left ring-1 ring-black/[0.04] focus:outline-none focus:ring-2 focus:ring-[#3182F6] dark:bg-[#1C212B] dark:ring-white/[0.06]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.photoUrl}
                      alt={item.place || item.title}
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    {item.rating !== null ? (
                      <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-bold text-[#FBBF24] backdrop-blur-xs">
                        <Star className="size-2.5 fill-current" />
                        {item.rating}
                      </span>
                    ) : null}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-2 pt-5 pb-1.5">
                      <p className="truncate text-[11px] leading-tight font-bold text-white">
                        {item.place || item.title}
                      </p>
                      <p className="truncate text-[9px] text-white/80 tabular-nums">
                        {item.entryDate.slice(5).replace("-", ".")}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
