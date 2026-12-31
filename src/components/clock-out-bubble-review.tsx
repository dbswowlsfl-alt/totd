"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ClockOutBubbleItem = {
  id: string;
  title: string;
};

type BubbleLayout = {
  id: string;
  title: string;
  left: number;
  top: number;
  floatDelay: number;
};

type Props = {
  open: boolean;
  items: ClockOutBubbleItem[];
  onComplete: () => void;
};

function hashUnit(input: string, salt: number): number {
  let h = salt;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return (Math.abs(h) % 1000) / 1000;
}

function layoutBubbles(items: ClockOutBubbleItem[]): BubbleLayout[] {
  return items.map((item, index) => {
    const left = 6 + hashUnit(item.id, 11 + index) * 62;
    const top = 8 + hashUnit(item.id, 29 + index) * 58;
    const floatDelay = hashUnit(item.id, 47) * 2.2;
    return { id: item.id, title: item.title, left, top, floatDelay };
  });
}

export function ClockOutBubbleReview({ open, items, onComplete }: Props) {
  const bubbles = useMemo(() => {
    const source =
      items.length > 0
        ? items
        : [{ id: "__empty", title: "오늘도 여기까지!" }];
    return layoutBubbles(source);
  }, [items]);

  const [activeIds, setActiveIds] = useState<Set<string>>(() => new Set());
  const [burstingIds, setBurstingIds] = useState<Set<string>>(() => new Set());
  const [visible, setVisible] = useState(false);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!open) {
      setVisible(false);
      setActiveIds(new Set());
      setBurstingIds(new Set());
      setArmed(false);
      return;
    }
    setActiveIds(new Set(bubbles.map((b) => b.id)));
    setBurstingIds(new Set());
    setArmed(false);
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, [open, bubbles]);

  useEffect(() => {
    if (!open || armed) return;
    if (activeIds.size > 0) setArmed(true);
  }, [activeIds.size, armed, open]);

  const remaining = useMemo(
    () => bubbles.filter((b) => activeIds.has(b.id) && !burstingIds.has(b.id)),
    [activeIds, burstingIds, bubbles],
  );

  const popBubble = useCallback((id: string) => {
    if (burstingIds.has(id) || !activeIds.has(id)) return;
    setBurstingIds((prev) => new Set(prev).add(id));
    window.setTimeout(() => {
      setActiveIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setBurstingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 260);
  }, [activeIds, burstingIds]);

  useEffect(() => {
    if (!open || !visible || !armed) return;
    if (activeIds.size === 0 && burstingIds.size === 0) {
      const t = window.setTimeout(onComplete, 180);
      return () => window.clearTimeout(t);
    }
  }, [activeIds.size, armed, burstingIds.size, onComplete, open, visible]);

  const popAll = useCallback(() => {
    const ids = [...activeIds].filter((id) => !burstingIds.has(id));
    if (ids.length === 0) return;
    ids.forEach((id, i) => {
      window.setTimeout(() => popBubble(id), i * 45);
    });
  }, [activeIds, burstingIds, popBubble]);

  if (!open) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[78] flex flex-col transition-opacity duration-200",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <div className="absolute inset-0 bg-[#191F28]/55 backdrop-blur-[5px]" />

      <div className="relative z-[1] flex min-h-0 flex-1 flex-col px-4 pb-6 pt-5">
        <div className="text-center">
          <p className="text-[13px] font-semibold text-[#B0B8C1]">퇴근 복기</p>
          <h2 className="mt-1 text-[20px] font-extrabold tracking-tight text-white">
            오늘 한 일 터트리기
          </h2>
          <p className="mt-1.5 text-[13px] font-medium text-[#D1D6DB]">
            버블을 눌러 하나씩 복기해요 · 남은 {remaining.length}개
          </p>
        </div>

        <div className="relative mx-auto mt-4 min-h-[min(52vh,420px)] w-full max-w-[420px] flex-1">
          {bubbles.map((bubble) => {
            const live = activeIds.has(bubble.id) || burstingIds.has(bubble.id);
            if (!live) return null;
            const bursting = burstingIds.has(bubble.id);
            return (
              <button
                key={bubble.id}
                type="button"
                onClick={() => popBubble(bubble.id)}
                className={cn(
                  "totd-ball-pop absolute max-w-[min(46vw,168px)] rounded-[22px] px-3.5 py-2.5 text-left shadow-[0_10px_28px_rgba(49,130,246,0.22)]",
                  "bg-gradient-to-br from-[var(--totd-soft)] via-white to-[#F5FAFF] ring-1 ring-[var(--totd-accent-border-strong)]",
                  "text-[13px] leading-snug font-bold text-[#191F28] transition-transform active:scale-95",
                  bursting ? "totd-bubble-burst" : "totd-float hover:scale-[1.03]",
                  !bursting && "totd-ball-pop",
                )}
                style={{
                  left: `${bubble.left}%`,
                  top: `${bubble.top}%`,
                  animationDelay: bursting ? undefined : `${bubble.floatDelay}s`,
                }}
              >
                <span className="line-clamp-3 break-keep">{bubble.title}</span>
              </button>
            );
          })}
        </div>

        <div className="relative z-[1] mx-auto mt-3 w-full max-w-[420px] space-y-2">
          <Button
            type="button"
            disabled={remaining.length === 0}
            onClick={popAll}
            className="h-12 w-full rounded-2xl bg-[var(--totd-accent)] text-[15px] font-bold text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-35"
          >
            <Sparkles className="mr-1.5 size-4 stroke-[2.25]" />
            한번에 터트리기
          </Button>
          <p className="text-center text-[11px] font-medium text-[#B0B8C1]">
            다 터지면 원필이 칭찬이 나와요
          </p>
        </div>
      </div>
    </div>
  );
}