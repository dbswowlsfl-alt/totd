"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dices, Plus, RotateCw, Sparkles, Star, Utensils, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_ROULETTE_MENUS,
  formatKrw,
  type PlacesResponse,
  type RestaurantSummary,
} from "@/lib/ledger-types";
import { cn } from "@/lib/utils";

const CUSTOM_KEY = "totd-roulette-custom-v1";

type Candidate = {
  id: string;
  label: string;
  place?: string;
  menu?: string;
  source: "place" | "default" | "custom";
  summary?: RestaurantSummary;
};

type SourceMode = "all" | "places" | "default";

const SLICE_PALETTE = [
  "#3182F6",
  "#64A4FA",
  "#96C2FC",
  "#4A93F7",
  "#7BB3FB",
  "#B5D4FD",
  "#2672E4",
  "#579BF9",
];

function loadCustomMenus(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 30))
      .slice(0, 30);
  } catch {
    return [];
  }
}

function saveCustomMenus(items: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function slicePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

type Props = {
  placesData: PlacesResponse | null;
  onRecordLunch: (pick: { place: string; title: string }) => void;
};

export function LunchRoulette({ placesData, onRecordLunch }: Props) {
  const [sourceMode, setSourceMode] = useState<SourceMode>("all");
  const [excludeRecent, setExcludeRecent] = useState(true);
  const [minGoodRating, setMinGoodRating] = useState(false);
  const [customMenus, setCustomMenus] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<Candidate | null>(null);
  const [wheelItems, setWheelItems] = useState<Candidate[]>([]);
  const spinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setCustomMenus(loadCustomMenus());
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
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

    for (const cm of customMenus) {
      if (excludeRecent && recentTitles.has(cm.toLowerCase())) continue;
      pushUnique({
        id: `custom:${cm}`,
        label: cm,
        menu: cm,
        source: "custom",
      });
    }

    if (sourceMode === "all" || sourceMode === "default") {
      for (const m of DEFAULT_ROULETTE_MENUS) {
        if (excludeRecent && recentTitles.has(m.toLowerCase())) continue;
        pushUnique({
          id: `default:${m}`,
          label: m,
          menu: m,
          source: "default",
        });
      }
    }

    return list;
  }, [placesData, sourceMode, excludeRecent, minGoodRating, customMenus]);

  const activeWheel = useMemo<Candidate[]>(() => {
    if (wheelItems.length > 0 && spinning) return wheelItems;
    if (candidates.length <= 10) return candidates;
    return candidates.slice(0, 10);
  }, [candidates, wheelItems, spinning]);

  function handleSpin() {
    if (spinning || candidates.length === 0) return;

    // 후보가 많으면 랜덤으로 최대 10개를 뽑아 휠 구성
    let pool = [...candidates];
    if (pool.length > 10) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j]!, pool[i]!];
      }
      pool = pool.slice(0, 10);
    }

    const pickIdx = Math.floor(Math.random() * pool.length);
    const picked = pool[pickIdx]!;
    setWheelItems(pool);
    setWinner(null);
    setSpinning(true);

    const sliceAngle = 360 / pool.length;
    const centerOfPick = pickIdx * sliceAngle + sliceAngle / 2;
    const targetMod = (360 - centerOfPick + 360) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    const extraSpins = 5 * 360;
    const jitter = (Math.random() - 0.5) * Math.min(12, sliceAngle * 0.45);
    const nextRotation = rotation + extraSpins + delta + jitter;

    setRotation(nextRotation);
    if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    spinTimerRef.current = window.setTimeout(() => {
      setSpinning(false);
      setWinner(picked);
    }, 2250);
  }

  function handleAddCustom(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = customInput.trim().slice(0, 30);
    if (!trimmed) return;
    if (!customMenus.includes(trimmed)) {
      const next = [trimmed, ...customMenus].slice(0, 30);
      setCustomMenus(next);
      saveCustomMenus(next);
    }
    setCustomInput("");
  }

  function handleRemoveCustom(name: string) {
    const next = customMenus.filter((x) => x !== name);
    setCustomMenus(next);
    saveCustomMenus(next);
  }

  const sliceCount = activeWheel.length;
  const sliceAngle = sliceCount > 0 ? 360 / sliceCount : 360;

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-[#F7F9FC] p-4 ring-1 ring-[#E8EFF8]">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "전체 추천" },
              {
                id: "places",
                label: `내 맛집 (${placesData?.places.length ?? 0})`,
              },
              { id: "default", label: "기본 메뉴" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setSourceMode(opt.id);
                setWinner(null);
              }}
              className={cn(
                "rounded-full px-3 py-1 text-[11px] font-bold transition-colors",
                sourceMode === opt.id
                  ? "bg-[#3182F6] text-white"
                  : "bg-white text-[#4E5968] ring-1 ring-[#E5E8EB] hover:bg-[#EDF5FF]",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[12px] text-[#4E5968]">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
            <input
              type="checkbox"
              checked={excludeRecent}
              onChange={(e) => setExcludeRecent(e.target.checked)}
              className="size-3.5 accent-[#3182F6]"
            />
            최근 5일 먹은 곳 제외
          </label>
          {sourceMode !== "default" ? (
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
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

        <div className="mt-4 flex flex-col items-center">
          {sliceCount === 0 ? (
            <div className="flex h-48 w-full flex-col items-center justify-center rounded-2xl bg-white px-4 text-center">
              <Utensils className="size-7 text-[#B0B8C1]" />
              <p className="mt-2 text-[13px] font-semibold text-[#4E5968]">
                돌릴 후보가 없어요
              </p>
              <p className="mt-0.5 text-[11px] text-[#8B95A1]">
                식당 리뷰를 남기거나 아래에서 메뉴를 추가해 보세요.
              </p>
            </div>
          ) : (
            <div className="relative flex flex-col items-center">
              {/* 상단 포인터 */}
              <div
                className="z-10 -mb-2.5 h-0 w-0 border-x-[9px] border-t-[14px] border-x-transparent border-t-[#191F28] drop-shadow-sm"
                aria-hidden
              />
              <div className="relative size-[224px] overflow-hidden rounded-full bg-white p-1.5 shadow-[0_8px_24px_rgba(49,130,246,0.16)] ring-2 ring-[#DCEBFF]">
                <svg
                  viewBox="0 0 220 220"
                  className="size-full"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transition: spinning
                      ? "transform 2.2s cubic-bezier(0.15, 0.85, 0.25, 1)"
                      : "none",
                  }}
                >
                  {sliceCount === 1 ? (
                    <circle cx="110" cy="110" r="106" fill="#3182F6" />
                  ) : (
                    activeWheel.map((item, idx) => {
                      const start = idx * sliceAngle;
                      const end = start + sliceAngle;
                      const mid = start + sliceAngle / 2;
                      const fill = SLICE_PALETTE[idx % SLICE_PALETTE.length]!;
                      const textPos = polarToCartesian(110, 110, 68, mid);
                      const shortLabel =
                        item.label.length > 6
                          ? `${item.label.slice(0, 5)}…`
                          : item.label;
                      return (
                        <g key={item.id}>
                          <path
                            d={slicePath(110, 110, 106, start, end)}
                            fill={fill}
                            stroke="#FFFFFF"
                            strokeWidth="1.5"
                          />
                          <text
                            x={textPos.x}
                            y={textPos.y}
                            fill="#FFFFFF"
                            fontSize={sliceCount > 8 ? "9.5" : "10.5"}
                            fontWeight="700"
                            textAnchor="middle"
                            dominantBaseline="central"
                            transform={`rotate(${mid}, ${textPos.x}, ${textPos.y})`}
                          >
                            {shortLabel}
                          </text>
                        </g>
                      );
                    })
                  )}
                  <circle
                    cx="110"
                    cy="110"
                    r="20"
                    fill="#FFFFFF"
                    stroke="#DCEBFF"
                    strokeWidth="2"
                  />
                </svg>
                <button
                  type="button"
                  disabled={spinning}
                  onClick={handleSpin}
                  aria-label="룰렛 돌리기"
                  className="absolute top-1/2 left-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[#3182F6] shadow-sm transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
                >
                  <Dices className="size-4" />
                </button>
              </div>

              <Button
                type="button"
                disabled={spinning}
                onClick={handleSpin}
                className="mt-4 h-10 gap-1.5 rounded-full bg-[#3182F6] px-6 text-[13px] font-bold text-white shadow-[0_4px_12px_rgba(49,130,246,0.28)] hover:bg-[#1B64DA]"
              >
                <RotateCw
                  className={cn("size-3.5", spinning && "animate-spin")}
                />
                {spinning
                  ? "고르는 중..."
                  : winner
                    ? "다시 돌리기"
                    : `오늘 뭐 먹지 돌리기 (${candidates.length})`}
              </Button>
            </div>
          )}
        </div>

        {winner && !spinning ? (
          <div className="mt-4 rounded-2xl bg-white p-3.5 shadow-[0_4px_16px_rgba(49,130,246,0.12)] ring-1 ring-[#D4E7FF]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3182F6]">
                  <Sparkles className="size-3" />
                  오늘의 추천 메뉴
                </p>
                <p className="mt-0.5 text-[18px] font-extrabold tracking-tight text-[#191F28]">
                  {winner.label}
                </p>
                {winner.summary ? (
                  <p className="mt-1 flex items-center gap-2 text-[12px] text-[#6B7684]">
                    {winner.summary.avgRating !== null ? (
                      <span className="inline-flex items-center gap-0.5 font-bold text-[#F59E0B]">
                        <Star className="size-3 fill-current" />
                        {winner.summary.avgRating.toFixed(1)}
                      </span>
                    ) : null}
                    <span>{winner.summary.visitCount}회 방문</span>
                    <span>평균 {formatKrw(winner.summary.avgPrice)}</span>
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  onRecordLunch({
                    place: winner.place ?? "",
                    title: winner.menu ?? winner.label,
                  })
                }
                className="h-9 shrink-0 rounded-xl bg-[#3182F6] px-3 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
              >
                점심 기록하기
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* 나만의 룰렛 후보 추가 */}
      <div className="rounded-2xl bg-[#F7F8FA] p-3.5">
        <p className="text-[12px] font-bold text-[#4E5968]">
          내 룰렛 후보 직접 추가
        </p>
        <form className="mt-2 flex gap-1.5" onSubmit={handleAddCustom}>
          <Input
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder="식당 이름이나 메뉴 (예: 을지로 칼국수)"
            className="h-9 flex-1 rounded-xl border-0 bg-white px-3 text-[12px] shadow-none"
          />
          <Button
            type="submit"
            size="sm"
            className="h-9 gap-1 rounded-xl bg-[#3182F6] px-3 text-[12px] font-bold text-white hover:bg-[#1B64DA]"
          >
            <Plus className="size-3.5" />
            추가
          </Button>
        </form>
        {customMenus.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {customMenus.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1 rounded-full border border-[#D4E7FF] bg-[#EDF5FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B64DA]"
              >
                {name}
                <button
                  type="button"
                  onClick={() => handleRemoveCustom(name)}
                  aria-label={`${name} 삭제`}
                  className="text-[#3182F6]/70 hover:text-[#F04452]"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
