"use client";

import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, "0"),
);
const HALF_MINUTES = ["00", "30"] as const;

export function normalizeHalfHourTime(value: string): string {
  if (!value) return "";
  const [h, m] = value.split(":");
  if (!h || !/^\d{1,2}$/.test(h)) return "";
  const hour = String(Number(h)).padStart(2, "0");
  const minNum = Number(m ?? 0);
  const minute = minNum >= 15 && minNum < 45 ? "30" : "00";
  return `${hour}:${minute}`;
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
};

/** 시·분 선택 — 분은 00 / 30 만 */
export function HalfHourTimeInput({
  value,
  onChange,
  disabled,
  className,
  "aria-label": ariaLabel,
}: Props) {
  const normalized = value ? normalizeHalfHourTime(value) : "";
  const [hour, minute] = normalized
    ? (normalized.split(":") as [string, string])
    : ["", "00"];

  const selectClass =
    "h-7 min-w-0 rounded-lg border-0 bg-white px-1 text-[11px] font-semibold tabular-nums text-[#191F28] outline-none ring-0 disabled:opacity-40 dark:bg-[var(--totd-hover)] dark:text-[#F2F4F6]";

  return (
    <div
      className={cn("flex items-center gap-0.5", className)}
      role="group"
      aria-label={ariaLabel}
    >
      <select
        disabled={disabled}
        value={hour}
        aria-label={ariaLabel ? `${ariaLabel} 시` : "시"}
        onChange={(e) => {
          const h = e.target.value;
          if (!h) {
            onChange("");
            return;
          }
          onChange(`${h}:${minute || "00"}`);
        }}
        className={cn(selectClass, "w-[2.65rem]")}
      >
        <option value="">--</option>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="text-[10px] font-bold text-[#8B95A1]">:</span>
      <select
        disabled={disabled || !hour}
        value={hour ? minute : "00"}
        aria-label={ariaLabel ? `${ariaLabel} 분` : "분"}
        onChange={(e) => {
          if (!hour) return;
          onChange(`${hour}:${e.target.value}`);
        }}
        className={cn(selectClass, "w-[2.65rem]")}
      >
        {HALF_MINUTES.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );
}