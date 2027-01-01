"use client";

import { useEffect, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import type { Cheer } from "@/lib/cheers";
import {
  CHEER_LIBRARY_EVENT,
  getCachedCheerPool,
  pickFromLibrary,
  refreshCheerPoolCache,
} from "@/lib/cheer-library";
import {
  WONPIL_BIRTHDAY_MESSAGE,
  isWonpilBirthday,
  pickWonpilQuote,
} from "@/lib/wonpil-quotes";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  /** PC /desktop — 한 줄 헤더로 세로 여백 축소 */
  dense?: boolean;
  /** 반차 등 보조 한 줄 (있으면 캡션 위에 작게) */
  note?: string | null;
  meta?: string | null;
  /** 상단 새로고침 버튼이 눌릴 때만 증가 — 증가할 때만 다른 사진으로 변경 */
  refreshKey?: number;
  /** 전달 시 사진 오른쪽 문구 영역을 대체(예: 펼쳐진 스티키 메모) */
  rightSlot?: ReactNode;
};

/** 앱 실행 세션 동안 선택한 사진·멘트 유지 (탭 전환 시 자동 새로고침 방지) */
let sessionCheer: Cheer | null = null;
let sessionQuote: string | null = null;
let lastHandledRefreshKey = 0;

/** 사진을 고르고, 원필 사진일 때만 멘트를 준비한다 (원필이 아니면 멘트 비움) */
function chooseCheer(
  excludeId: string | null | undefined,
  freshQuote: boolean,
): Cheer {
  const next = pickFromLibrary(excludeId);
  sessionCheer = next;
  if (next.isWonpil === true) {
    if (freshQuote) {
      sessionQuote = pickWonpilQuote({ exclude: sessionQuote });
    } else if (!sessionQuote) {
      sessionQuote = pickWonpilQuote();
    }
  } else {
    sessionQuote = null;
  }
  return next;
}

export function CheerCard({
  className,
  dense = false,
  note,
  meta,
  refreshKey = 0,
  rightSlot,
}: Props) {
  const [cheer, setCheer] = useState<Cheer | null>(() => sessionCheer);
  const [quote, setQuote] = useState<string | null>(() => sessionQuote);
  const [ready, setReady] = useState(() => Boolean(sessionCheer));
  const [birthday, setBirthday] = useState(false);
  const isWonpil = cheer?.isWonpil === true;
  const cheerText = isWonpil ? (quote ?? "") : (cheer?.caption ?? "");

  useEffect(() => {
    let cancelled = false;
    const syncQuote = () => {
      if (sessionCheer?.isWonpil === true) {
        if (!sessionQuote) sessionQuote = pickWonpilQuote();
      } else {
        sessionQuote = null;
      }
      setQuote(sessionQuote);
      setBirthday(isWonpilBirthday());
    };
    void refreshCheerPoolCache()
      .then((pool) => {
        if (cancelled) return;
        // 아직 세션 사진이 없거나, 삭제되어 풀에 없을 때만 최초 1회 랜덤 선택
        if (
          !sessionCheer ||
          (pool.length > 0 && !pool.some((item) => item.id === sessionCheer!.id))
        ) {
          sessionCheer = chooseCheer(sessionCheer?.id, false);
        }
        setCheer(sessionCheer);
        syncQuote();
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        if (!sessionCheer) {
          sessionCheer = chooseCheer(null, false);
        }
        setCheer(sessionCheer);
        syncQuote();
        setReady(true);
      });

    function onLib() {
      const pool = getCachedCheerPool();
      // 현재 사진이 삭제되었을 때만 교체 (자동 새로고침 X)
      if (
        sessionCheer &&
        pool &&
        pool.length > 0 &&
        !pool.some((item) => item.id === sessionCheer!.id)
      ) {
        sessionCheer = chooseCheer(sessionCheer.id, true);
        setCheer(sessionCheer);
        setQuote(sessionQuote);
      }
    }
    window.addEventListener(CHEER_LIBRARY_EVENT, onLib);
    return () => {
      cancelled = true;
      window.removeEventListener(CHEER_LIBRARY_EVENT, onLib);
    };
  }, []);

  useEffect(() => {
    if (refreshKey > lastHandledRefreshKey) {
      lastHandledRefreshKey = refreshKey;
      sessionCheer = chooseCheer(sessionCheer?.id, true);
      setCheer(sessionCheer);
      setQuote(sessionQuote);
      setReady(true);
    }
  }, [refreshKey]);

  function reshuffle() {
    sessionCheer = chooseCheer(sessionCheer?.id, true);
    setCheer(sessionCheer);
    setQuote(sessionQuote);
    setReady(true);
  }

  return (
    <div
      className={cn(
        "flex gap-3",
        dense ? "items-center" : "items-start",
        className,
      )}
    >
      {/* 사진 + 바깥 우하단 새로고침 */}
      <div
        className={cn(
          "relative w-[112px] min-w-[112px] shrink-0",
          dense ? "pb-2 pr-2" : "pb-3 pr-3",
        )}
      >
        <div className="overflow-hidden rounded-2xl bg-[var(--totd-soft)] dark:bg-[var(--totd-soft)]">
          <div className="relative aspect-square">
            {cheer?.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cheer.src}
                alt=""
                className={cn(
                  "size-full object-cover transition-opacity",
                  ready ? "opacity-100" : "opacity-0",
                )}
              />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-1 px-2 text-center">
                <div className="size-8 rounded-full bg-white/70 ring-1 ring-black/[0.04] dark:bg-white/10 dark:ring-white/10" />
                <p className="text-[11px] font-medium text-[#B0B8C1] dark:text-[#6B7684]">
                  사진
                </p>
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={reshuffle}
          className="absolute right-0 bottom-0 z-10 grid size-8 min-h-[32px] min-w-[32px] place-items-center rounded-full bg-white text-[#8B95A1] shadow-[0_2px_8px_rgba(25,31,40,0.12)] ring-1 ring-black/[0.06] transition-colors hover:text-[var(--totd-accent)] dark:bg-[var(--totd-hover)] dark:text-[#A3AEB9] dark:ring-white/[0.08] dark:hover:text-[var(--totd-accent-light)]"
          aria-label="다른 사진"
          title="다른 사진 보기"
        >
          <RefreshCw className="size-3.5" />
        </button>
      </div>
      <div className={cn("min-w-0 flex-1", !dense && "pt-0.5")}>
        {rightSlot ? (
          rightSlot
        ) : (
          <>
            {note ? (
              <p
                className={cn(
                  "font-semibold text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]",
                  dense
                    ? "mb-0 text-[11px] leading-tight"
                    : "mb-0.5 text-[11px]",
                )}
              >
                {note}
              </p>
            ) : null}
            {isWonpil && birthday ? (
              <p
                className={cn(
                  "mb-1 font-medium text-[var(--totd-accent)] dark:text-[var(--totd-accent-light)]",
                  "text-[11px] leading-tight",
                )}
              >
                {WONPIL_BIRTHDAY_MESSAGE}
              </p>
            ) : null}
            <p
              className={cn(
                "font-bold tracking-tight whitespace-pre-line break-keep text-[#191F28] dark:text-[#F2F4F6]",
                dense
                  ? "text-[14px] leading-snug line-clamp-3"
                  : "text-[15px] leading-5",
              )}
            >
              {cheerText}
            </p>
            {meta ? (
              <p
                className={cn(
                  "text-[#8B95A1] dark:text-[#8B95A1]",
                  dense
                    ? "mt-0.5 truncate text-[11px] leading-tight"
                    : "mt-1 text-[12px] leading-4",
                )}
              >
                {meta}
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
