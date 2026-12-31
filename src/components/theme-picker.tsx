"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_PALETTE,
  getPalette,
  setThemePalette,
  THEME_CHANGE_EVENT,
  THEME_PALETTES,
  type ThemePalette,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

function subscribe(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readPalette(): ThemePalette {
  return getPalette();
}

function readServerPalette(): ThemePalette {
  return DEFAULT_PALETTE;
}

type Props = {
  className?: string;
};

/**
 * 5색 테마 팔레트 고르기 — 기본 · 핑크 · 주황 · 연한 말차라떼 · 종이노트.
 * 라이트/다크 모드 토글은 각 화면에 이미 있는 버튼이 담당하고,
 * 이 컴포넌트는 색 점만 고른다.
 */
export function ThemePicker({ className }: Props) {
  const palette = useSyncExternalStore(subscribe, readPalette, readServerPalette);

  return (
    <div
      role="group"
      aria-label="테마 색상"
      className={cn("flex flex-wrap items-center justify-center gap-1", className)}
    >
      {THEME_PALETTES.map((item) => {
        const active = palette === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            aria-label={`${item.label} 테마`}
            title={item.label}
            onClick={() => setThemePalette(item.id)}
            className={cn(
              "grid min-h-8 min-w-8 place-items-center rounded-full transition-transform outline-offset-2 active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--totd-accent)]",
              active && "outline-2 outline-[var(--totd-accent)]",
            )}
          >
            <span
              aria-hidden
              className="size-6 rounded-full"
              style={{ backgroundColor: item.swatch }}
            />
          </button>
        );
      })}
    </div>
  );
}
