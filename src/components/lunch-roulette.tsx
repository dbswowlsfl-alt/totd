"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Utensils,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_ROULETTE_MENUS,
  formatKrw,
  type PlacesResponse,
  type RestaurantSummary,
} from "@/lib/ledger-types";
import { cn } from "@/lib/utils";

const POOL_STORAGE_KEY = "totd-draw-pool-v2";

type Candidate = {
  id: string;
  label: string;
  place?: string;
  menu?: string;
  source: "place" | "custom";
  summary?: RestaurantSummary;
};

type SourceMode = "all" | "places" | "custom";

// 깔끔하고 세련된 파란·하늘·화이트 펄 오브 팔레트 (글자 없이 매끈하게)
const ORB_GRADIENTS = [
  "radial-gradient(circle at 30% 25%, #B8D8FF 0%, #3182F6 62%, #1B64DA 100%)",
  "radial-gradient(circle at 30% 25%, #FFFFFF 0%, #CFE5FF 58%, #7DB6FC 100%)",
  "radial-gradient(circle at 30% 25%, #E0F5FF 0%, #56B8F5 62%, #2088D8 100%)",
  "radial-gradient(circle at 30% 25%, #D9EBFF 0%, #6FA8FA 62%, #3182F6 100%)",
  "radial-gradient(circle at 30% 25%, #F5FAFF 0%, #BBD9FE 62%, #74AEFB 100%)",
  "radial-gradient(circle at 30% 25%, #A5DBFF 0%, #3E97F8 64%, #1B64DA 100%)",
  "radial-gradient(circle at 30% 25%, #EBF6FF 0%, #8AC3FD 64%, #458FF7 100%)",
];

const FLOATING_ORBS = [
  { left: 22, top: 68, size: 34, anim: "totd-ball-mix-a", delay: "0ms" },
  { left: 41, top: 73, size: 38, anim: "totd-ball-mix-b", delay: "60ms" },
  { left: 61, top: 70, size: 35, anim: "totd-ball-mix-c", delay: "120ms" },
  { left: 77, top: 62, size: 32, anim: "totd-ball-mix-a", delay: "40ms" },
  { left: 31, top: 53, size: 36, anim: "totd-ball-mix-c", delay: "100ms" },
  { left: 52, top: 55, size: 33, anim: "totd-ball-mix-a", delay: "150ms" },
  { left: 69, top: 48, size: 34, anim: "totd-ball-mix-b", delay: "80ms" },
];

function loadEditablePool(): string[] {
  if (typeof window === "undefined") return DEFAULT_ROULETTE_MENUS;
  try {
    const raw = localStorage.getItem(POOL_STORAGE_KEY);
    if (!raw) return DEFAULT_ROULETTE_MENUS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_ROULETTE_MENUS;
    return parsed
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 30));
  } catch {
    return DEFAULT_ROULETTE_MENUS;
  }
}

function saveEditablePool(items: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}

type Props = {
  placesData: PlacesResponse | null;
  onRecordLunch: (pick: { place: string; title: string }) => void;
};

export function LunchRoulette({ placesData, onRecordLunch }: Props) {
  const [sourceMode, setSourceMode] = useState<SourceMode>("all");
  const [excludeRecent, setExcludeRecent] = useState(true);
  const [minGoodRating, setMinGoodRating] = useState(false);
  const [poolMenus, setPoolMenus] = useState<string[]>(DEFAULT_ROULETTE_MENUS);
  const [poolEditorOpen, setPoolEditorOpen] = useState(false);
  const [newItemInput, setNewItemInput] = useState("");
  const [phase, setPhase] = useState<"idle" | "mixing" | "revealed">("idle");
  const [winner, setWinner] = useState<Candidate | null>(null);
  const [winnerOrbIdx, setWinnerOrbIdx] = useState(0);
  const [drawCount, setDrawCount] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setPoolMenus(loadEditablePool());
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const candidates = useMemo<Candidate[]>(() => {
    const recentPlaces = new Set(placesData?.recentPlaces ?? []);
    const recentTitles = new Set(placesData?.recentTitles ?? []);
    const list: Candidate[] = [];
    const seen = new Set<string>();

    const pushUnique = (item: Candidate) => {
      const k = item.label.trim().toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k);
      list.push(item);
    };

    if (sourceMode === "all" || sourceMode === "places") {
      for (const p of placesData?.places ?? []) {
        if (minGoodRating && p.avgRating !== null && p.avgRating < 3.5) {
          continue;
        }
        if (excludeRecent && recentPlaces.has(p.place.trim().toLowerCase())) {
          continue;
        }
        pushUnique({
          id: `place:${p.place}`,
          label: p.place,
          place: p.place,
          menu: p.lastMenu,
          source: "place",
          summary: p,
        });
      }
    }

    if (sourceMode === "all" || sourceMode === "custom") {
      for (const m of poolMenus) {
        if (excludeRecent && recentTitles.has(m.toLowerCase())) continue;
        pushUnique({
          id: `custom:${m}`,
          label: m,
          menu: m,
          source: "custom",
        });
      }
    }

    return list;
  }, [placesData, sourceMode, excludeRecent, minGoodRating, poolMenus]);

  function handleDraw() {
    if (phase === "mixing" || candidates.length === 0) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const pickIdx = Math.floor(Math.random() * candidates.length);
    const picked = candidates[pickIdx]!;
    setWinner(null);
    setWinnerOrbIdx(pickIdx % ORB_GRADIENTS.length);
    setDrawCount((c) => c + 1);
    setPhase("mixing");

    timerRef.current = window.setTimeout(() => {
      setWinner(picked);
      setPhase("revealed");
    }, 1350);
  }

  function handleAddMenu(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newItemInput.trim().slice(0, 30);
    if (!trimmed) return;
    if (!poolMenus.includes(trimmed)) {
      const next = [trimmed, ...poolMenus];
      setPoolMenus(next);
      saveEditablePool(next);
    }
    setNewItemInput("");
  }

  function handleRemoveMenu(name: string) {
    const next = poolMenus.filter((x) => x !== name);
    setPoolMenus(next);
    saveEditablePool(next);
  }

  function handleResetPool() {
    setPoolMenus(DEFAULT_ROULETTE_MENUS);
    saveEditablePool(DEFAULT_ROULETTE_MENUS);
  }

  return (
    <div className="space-y-3.5">
      {/* 소스 선택 & 옵션 */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {(
          [
            { id: "all", label: "전체" },
            {
              id: "places",
              label: `내 맛집 (${placesData?.places.length ?? 0})`,
            },
            { id: "custom", label: `메뉴 목록 (${poolMenus.length})` },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              setSourceMode(opt.id);
              setWinner(null);
              setPhase("idle");
            }}
            className={cn(
              "rounded-full px-3 py-1 text-[11px] font-bold transition-all",
              sourceMode === opt.id
                ? "bg-[#3182F6] text-white"
                : "bg-[#F2F5FA] text-[#5B7290] hover:bg-[#E7F0FD]",
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-semibold text-[#6B7684]">
        <label className="inline-flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={excludeRecent}
            onChange={(e) => setExcludeRecent(e.target.checked)}
            className="size-3.5 accent-[#3182F6]"
          />
          최근 5일 제외
        </label>
        {sourceMode !== "custom" ? (
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={minGoodRating}
              onChange={(e) => setMinGoodRating(e.target.checked)}
              className="size-3.5 accent-[#3182F6]"
            />
            ★3.5 이상만
          </label>
        ) : null}
      </div>

      {/* 미니멀하고 깔끔한 추첨 공 스테이지 */}
      <div className="flex flex-col items-center rounded-[28px] bg-gradient-to-b from-[#F4F9FF] to-[#EBF3FF]/70 px-4 py-5 ring-1 ring-[#DFECFF]">
        {candidates.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center text-center">
            <Utensils className="size-7 text-[#9BB8DF]" />
            <p className="mt-2 text-[13px] font-bold text-[#4E5968]">
              뽑을 후보가 비어 있어요
            </p>
            <p className="mt-0.5 text-[11px] text-[#8B95A1]">
              아래 후보 편집에서 메뉴를 추가해 주세요.
            </p>
          </div>
        ) : phase === "revealed" && winner ? (
          <div
            key={`${winner.id}-${drawCount}`}
            className="totd-ball-pop flex w-full flex-col items-center py-1 text-center"
          >
            {/* 뿅 뽑힌 매끈한 단일 글로시 오브 */}
            <div
              className="relative grid size-[88px] place-items-center rounded-full shadow-[0_14px_28px_rgba(49,130,246,0.28)]"
              style={{ background: ORB_GRADIENTS[winnerOrbIdx] }}
            >
              <span
                className="pointer-events-none absolute top-2.5 left-4 h-4 w-7 -rotate-25 rounded-full bg-white/65 blur-[1px]"
                aria-hidden
              />
              <Sparkles className="relative z-[1] size-7 text-white drop-shadow-sm" />
            </div>

            <p className="mt-3.5 text-[11px] font-bold text-[#3182F6]">
              오늘의 선택
            </p>
            <p className="mt-0.5 text-[22px] font-extrabold tracking-tight text-[#191F28]">
              {winner.label}
            </p>
            {winner.summary ? (
              <p className="mt-1 flex items-center justify-center gap-2 text-[12px] font-semibold text-[#6B7684]">
                {winner.summary.avgRating !== null ? (
                  <span className="inline-flex items-center gap-0.5 text-[#D97706]">
                    <Star className="size-3 fill-[#F59E0B] text-[#F59E0B]" />
                    {winner.summary.avgRating.toFixed(1)}
                  </span>
                ) : null}
                <span>{winner.summary.visitCount}회 방문</span>
                <span>평균 {formatKrw(winner.summary.avgPrice)}</span>
              </p>
            ) : null}

            <div className="mt-4 flex w-full gap-2">
              <Button
                type="button"
                onClick={() =>
                  onRecordLunch({
                    place: winner.place ?? "",
                    title: winner.menu ?? winner.label,
                  })
                }
                className="h-10 flex-1 rounded-full bg-[#3182F6] text-[13px] font-bold text-white hover:bg-[#1B64DA]"
              >
                오늘 점심으로 기록
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={handleDraw}
                className="h-10 rounded-full bg-white px-4 text-[12px] font-bold text-[#4E5968] ring-1 ring-[#DCE7F7] hover:bg-[#F7FAFF]"
              >
                다시 뽑기
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* 깔끔한 반투명 원형 버블 스테이지 (내용물 글자 없이 순수 글로시 공만) */}
            <div
              className={cn(
                "relative size-[176px] overflow-hidden rounded-full bg-white/80 shadow-[inset_0_8px_20px_rgba(49,130,246,0.1),0_10px_24px_rgba(49,130,246,0.12)] ring-1 ring-white",
                phase === "mixing" && "totd-dome-wiggle",
              )}
            >
              <div
                className="pointer-events-none absolute top-3 left-5 z-20 h-9 w-20 -rotate-[24deg] rounded-full bg-white/75 blur-[2px]"
                aria-hidden
              />
              {FLOATING_ORBS.map((orb, idx) => (
                <span
                  key={idx}
                  className={cn(
                    "absolute -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_4px_12px_rgba(49,130,246,0.2)]",
                    phase === "mixing" && orb.anim,
                  )}
                  style={{
                    left: `${orb.left}%`,
                    top: `${orb.top}%`,
                    width: orb.size,
                    height: orb.size,
                    background: ORB_GRADIENTS[idx % ORB_GRADIENTS.length],
                    animationDelay: phase === "mixing" ? orb.delay : "0ms",
                  }}
                >
                  <span className="pointer-events-none absolute top-1.5 left-2 h-2 w-3 -rotate-25 rounded-full bg-white/60" />
                </span>
              ))}
            </div>

            <Button
              type="button"
              disabled={phase === "mixing"}
              onClick={handleDraw}
              className="mt-4 h-10 rounded-full bg-[#3182F6] px-7 text-[13px] font-bold text-white shadow-[0_6px_16px_rgba(49,130,246,0.26)] hover:bg-[#1B64DA] disabled:opacity-75"
            >
              {phase === "mixing"
                ? "추첨 중..."
                : `공 뽑기 (${candidates.length}개 후보)`}
            </Button>
          </>
        )}
      </div>

      {/* 추첨 후보 편집 아코디언 */}
      <div className="rounded-2xl bg-[#F7F9FC] p-3 ring-1 ring-[#E8EFF8]">
        <button
          type="button"
          onClick={() => setPoolEditorOpen((v) => !v)}
          aria-expanded={poolEditorOpen}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <span className="text-[12px] font-bold text-[#4E5968]">
            추첨 후보 편집 ({poolMenus.length})
          </span>
          <ChevronDown
            className={cn(
              "size-4 text-[#8B95A1] transition-transform duration-200",
              poolEditorOpen && "rotate-180",
            )}
          />
        </button>

        {poolEditorOpen ? (
          <div className="mt-2.5 space-y-2.5">
            <form className="flex gap-1.5" onSubmit={handleAddMenu}>
              <Input
                value={newItemInput}
                onChange={(e) => setNewItemInput(e.target.value)}
                placeholder="후보 추가 (예: 마라탕, 칼국수)"
                className="h-9 flex-1 rounded-full border-0 bg-white px-3.5 text-[12px] shadow-none ring-1 ring-[#E3EBF6]"
              />
              <Button
                type="submit"
                size="sm"
                className="h-9 gap-1 rounded-full bg-[#3182F6] px-3.5 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
              >
                <Plus className="size-3.5" />
                추가
              </Button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {poolMenus.map((name) => (
                <span
                  key={name}
                  className="inline-flex h-6 items-center gap-1 rounded-full border border-[#D8E7FA] bg-white px-2.5 text-[11px] font-semibold text-[#191F28]"
                >
                  {name}
                  <button
                    type="button"
                    onClick={() => handleRemoveMenu(name)}
                    aria-label={`${name} 제거`}
                    className="text-[#8B95A1] hover:text-[#F04452]"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleResetPool}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B95A1] hover:text-[#3182F6]"
              >
                <RotateCcw className="size-3" />
                기본 후보 복원
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
