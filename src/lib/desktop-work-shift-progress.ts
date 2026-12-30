import { hmToMinutes, minutesToHm } from "@/lib/plan-blocks";
import { workPlanLayoutHints, workScheduleSegments } from "@/lib/work-schedule";
import type { WorkForm } from "@/lib/types";
import { formatKstClock } from "@/lib/time";

export type DesktopShiftProgress = {
  statusLabel: string;
  statusEmoji: string;
  detail: string;
  /** 지금 시각이 근무 창 안에서 차지하는 비율 0–100 */
  nowPct: number | null;
  mealStartPct: number | null;
  mealEndPct: number | null;
  inMealNow: boolean;
};

function shiftWindow(
  form: WorkForm,
  dateKey: string,
): { start: number; end: number } | null {
  const segs = workScheduleSegments(form, dateKey);
  if (segs.length === 0) return null;
  let start = hmToMinutes(segs[0]!.startHm);
  let end = hmToMinutes(segs[segs.length - 1]!.endHm);
  for (const s of segs) {
    start = Math.min(start, hmToMinutes(s.startHm));
    end = Math.max(end, hmToMinutes(s.endHm));
  }
  if (end <= start) return null;
  return { start, end };
}

export function desktopShiftProgress(input: {
  nowHm: string;
  dateKey: string;
  workForm: WorkForm | null;
  clockInAt: string | null;
  clockOutAt: string | null;
  hasMealInPool: boolean;
}): DesktopShiftProgress | null {
  const { nowHm, dateKey, workForm, clockInAt, clockOutAt, hasMealInPool } =
    input;
  if (!workForm) return null;

  const win = shiftWindow(workForm, dateKey);
  if (!win) return null;

  const nowMin = hmToMinutes(nowHm);
  const hints = workPlanLayoutHints(workForm, dateKey);
  let mealStart: number | null = null;
  let mealEnd: number | null = null;
  if (hints.mealStartHm && hints.mealBlocks) {
    mealStart = hmToMinutes(hints.mealStartHm);
    mealEnd = mealStart + hints.mealBlocks * 30;
  }

  const span = win.end - win.start;
  const clampNow = Math.max(win.start, Math.min(win.end, nowMin));
  const nowPct = Math.round(((clampNow - win.start) / span) * 100);

  const mealStartPct =
    mealStart != null
      ? Math.round(((mealStart - win.start) / span) * 100)
      : null;
  const mealEndPct =
    mealEnd != null ? Math.round(((mealEnd - win.start) / span) * 100) : null;
  const inMealNow =
    mealStart != null &&
    mealEnd != null &&
    nowMin >= mealStart &&
    nowMin < mealEnd;

  if (clockOutAt) {
    return {
      statusLabel: "퇴근 완료",
      statusEmoji: "🏁",
      detail: formatKstClock(clockOutAt),
      nowPct: 100,
      mealStartPct,
      mealEndPct,
      inMealNow: false,
    };
  }

  if (!clockInAt) {
    const until = win.start - nowMin;
    const mins = Math.max(0, until);
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return {
      statusLabel: "출근 전",
      statusEmoji: "⏳",
      detail: mins > 0 ? `${h > 0 ? `${h}시간 ` : ""}${m}분 후 시작` : "곧 시작",
      nowPct: Math.max(0, Math.min(100, nowPct)),
      mealStartPct,
      mealEndPct,
      inMealNow: false,
    };
  }

  const left = Math.max(0, win.end - nowMin);
  const lh = Math.floor(left / 60);
  const lm = left % 60;
  const leftText =
    left > 0 ? `${lh > 0 ? `${lh}h ` : ""}${lm}m 남음` : "마무리 시간";

  if (inMealNow && hasMealInPool) {
    return {
      statusLabel: "식사",
      statusEmoji: "🍙",
      detail: leftText,
      nowPct,
      mealStartPct,
      mealEndPct,
      inMealNow: true,
    };
  }

  return {
    statusLabel: "근무 중",
    statusEmoji: "💼",
    detail: `${leftText} · ${minutesToHm(win.start)}~${minutesToHm(win.end)}`,
    nowPct,
    mealStartPct,
    mealEndPct,
    inMealNow: false,
  };
}