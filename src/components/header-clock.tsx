"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { formatNowKstHms } from "@/lib/time";
import { cn } from "@/lib/utils";

const OPEN_KEY = "totd-clock-open";

export function HeaderClock() {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => formatNowKstHms());

  useEffect(() => {
    setOpen(localStorage.getItem(OPEN_KEY) === "1");
    setReady(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setNow(formatNowKstHms());
    const id = window.setInterval(() => setNow(formatNowKstHms()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  function toggle() {
    setOpen((prev) => {
      const next = !prev;
      localStorage.setItem(OPEN_KEY, next ? "1" : "0");
      return next;
    });
  }

  if (!ready) {
    return (
      <button
        type="button"
        className="grid size-8 place-items-center rounded-full text-[#B0B8C1]"
        aria-label="시계"
        disabled
      >
        <Clock className="size-3.5" />
      </button>
    );
  }

  return (
    <div className="flex items-center">
      {open ? (
        <button
          type="button"
          onClick={toggle}
          className={cn(
            "mr-0.5 flex h-8 items-center gap-1.5 rounded-full bg-[#F2F4F6] px-2.5 text-[#191F28] transition-colors hover:bg-[#E5E8EB]",
          )}
          aria-label="시계 접기"
          title="시계 접기"
        >
          <Clock className="size-3.5 shrink-0 text-[#8B95A1]" />
          <span className="font-mono text-[12px] font-semibold tabular-nums tracking-tight">
            {now}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={toggle}
          className="grid size-8 place-items-center rounded-full text-[#B0B8C1] transition-colors hover:bg-[#F2F4F6] hover:text-[#191F28]"
          aria-label="시계 열기"
          title="지금 시각"
        >
          <Clock className="size-3.5" />
        </button>
      )}
    </div>
  );
}
