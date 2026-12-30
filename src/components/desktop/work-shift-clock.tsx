"use client";

import { useMemo } from "react";
import { hmToMinutes } from "@/lib/plan-blocks";
import type { WorkScheduleSegment } from "@/lib/work-schedule";
import { cn } from "@/lib/utils";

type Props = {
  /** KST 기준 현재 시각 [시, 분] */
  nowHm: string;
  segments: WorkScheduleSegment[];
  clockInAt: string | null;
  clockOutAt: string | null;
  className?: string;
};

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** 0:00=위, 시계 방향 (24시간 링) */
function minuteToAngle(totalMin: number): number {
  return (totalMin / 1440) * 360 - 90;
}

function arcPath(
  cx: number,
  cy: number,
  r: number,
  startMin: number,
  endMin: number,
): string {
  let start = startMin;
  let end = endMin;
  if (end <= start) end += 1440;
  const sweep = end - start;
  if (sweep <= 0) return "";
  const large = sweep > 720 ? 1 : 0;
  const a0 = minuteToAngle(start);
  const a1 = minuteToAngle(start + sweep);
  const p0 = polar(cx, cy, r, a0);
  const p1 = polar(cx, cy, r, a1);
  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}

function shiftBounds(segments: WorkScheduleSegment[]): {
  start: number;
  end: number;
} | null {
  if (segments.length === 0) return null;
  let start = Infinity;
  let end = -Infinity;
  for (const s of segments) {
    const a = hmToMinutes(s.startHm);
    let b = hmToMinutes(s.endHm);
    if (b <= a) b += 24 * 60;
    start = Math.min(start, a);
    end = Math.max(end, b);
  }
  if (!Number.isFinite(start)) return null;
  return { start, end };
}

export function WorkShiftClock({
  nowHm,
  segments,
  clockInAt,
  clockOutAt,
  className,
}: Props) {
  const nowMin = hmToMinutes(nowHm);
  const bounds = useMemo(() => shiftBounds(segments), [segments]);
  const shiftArc = bounds
    ? arcPath(24, 24, 18, bounds.start, bounds.end)
    : "";
  const elapsedEnd = useMemo(() => {
    if (!bounds || !clockInAt) return null;
    const inMin = isoToKstMinutes(clockInAt);
    if (inMin == null) return null;
    const from = Math.max(bounds.start, inMin);
    let to = Math.min(nowMin, bounds.end);
    if (clockOutAt) {
      const outMin = isoToKstMinutes(clockOutAt);
      if (outMin != null) to = Math.min(outMin, bounds.end);
    }
    if (to <= from) return null;
    return { from, to };
  }, [bounds, clockInAt, clockOutAt, nowMin]);
  const elapsedArc =
    elapsedEnd != null
      ? arcPath(24, 24, 18, elapsedEnd.from, elapsedEnd.to)
      : "";

  const nowAngle = minuteToAngle(nowMin);
  const hand = polar(24, 24, 12, nowAngle);

  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("size-11 shrink-0", className)}
      aria-hidden
    >
      <circle
        cx={24}
        cy={24}
        r={18}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        className="text-[#E5E8EB] dark:text-white/10"
      />
      {shiftArc ? (
        <path
          d={shiftArc}
          fill="none"
          stroke="#3182F6"
          strokeWidth={3.5}
          strokeLinecap="round"
        />
      ) : null}
      {elapsedArc ? (
        <path
          d={elapsedArc}
          fill="none"
          stroke="#F4849E"
          strokeWidth={3.5}
          strokeLinecap="round"
          opacity={0.95}
        />
      ) : null}
      <line
        x1={24}
        y1={24}
        x2={hand.x}
        y2={hand.y}
        stroke="#191F28"
        strokeWidth={1.75}
        strokeLinecap="round"
        className="dark:stroke-[#E8ECF2]"
      />
      <circle cx={24} cy={24} r={2} fill="#191F28" className="dark:fill-[#E8ECF2]" />
    </svg>
  );
}

function isoToKstMinutes(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")?.value);
  const m = Number(parts.find((p) => p.type === "minute")?.value);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function minutesUntilShiftEnd(
  nowHm: string,
  segments: WorkScheduleSegment[],
): number | null {
  const bounds = shiftBounds(segments);
  if (!bounds) return null;
  const now = hmToMinutes(nowHm);
  let end = bounds.end;
  if (end <= bounds.start) end += 1440;
  let nowAdj = now;
  if (nowAdj < bounds.start) nowAdj += 1440;
  const left = end - nowAdj;
  return left > 0 ? left : 0;
}