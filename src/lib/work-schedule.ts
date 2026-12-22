import { isExamDayNightShift } from "@/lib/exam-day-policy";
import {
  DEFAULT_PLAN_DAY_START,
  hmToMinutes,
} from "@/lib/plan-blocks";
import {
  WORK_FORM_LABEL,
  eventKindToWorkForm,
  isLeaveForm,
  isWeekendKst,
  previousDateKey,
  SCHEDULE_HOURS,
  weekdayKst,
} from "@/lib/schedule";
import type { CalendarEvent, WorkForm } from "@/lib/types";
import { isFullDayLeaveEventKind } from "@/lib/types";

const PLAN_SLOT_MIN = 30;

export type WorkScheduleSegment = {
  id: string;
  title: string;
  startHm: string;
  endHm: string;
};

const WORK_EVENT_KINDS = new Set([
  "work_day",
  "work_night",
  "work_night_out",
  "work_exam",
  "other",
]);

/** 캘린더 근무 칩 → 오늘 탭 근무표 (종일 휴무일은 제외) */
export function workFormFromCalendarDay(
  dateKey: string,
  events: CalendarEvent[],
): WorkForm | null {
  if (events.some((e) => e.date === dateKey && isFullDayLeaveEventKind(e.kind))) {
    return null;
  }
  const onDay = events.filter((e) => e.date === dateKey);
  const work = onDay.find((e) => WORK_EVENT_KINDS.has(e.kind));
  if (!work) return null;
  return eventKindToWorkForm(work.kind, dateKey);
}

/** 출근 기록이 있으면 우선, 없으면 캘린더 근무 칩 */
export function resolveDisplayWorkForm(input: {
  dateKey: string;
  dayWorkForm: WorkForm | null;
  calendarEvents: CalendarEvent[];
}): WorkForm | null {
  const fromCal = workFormFromCalendarDay(input.dateKey, input.calendarEvents);
  const wf = input.dayWorkForm;
  if (wf && wf !== "annual" && wf !== "half" && wf !== "quarter" && !wf.startsWith("sub_")) {
    return wf;
  }
  return fromCal;
}

/**
 * 오늘 탭 실행 타임라인 · 충돌 검사용 근무 구간
 * (교육사업팀 근무시간표와 schedule.ts SCHEDULE_HOURS와 동일)
 */
export function workScheduleSegments(
  form: WorkForm,
  dateKey: string,
): WorkScheduleSegment[] {
  const weekend = isWeekendKst(dateKey);
  const afterSundayNight = weekdayKst(previousDateKey(dateKey)) === 0;

  if (form === "night_out") {
    const hours =
      weekend || afterSundayNight
        ? SCHEDULE_HOURS.weekend.nightOut
        : SCHEDULE_HOURS.weekday.nightOut;
    return [
      {
        id: "work-schedule:night_out",
        title: "야출",
        startHm: hours.start,
        endHm: hours.end,
      },
    ];
  }

  if (form === "night_remote") {
    if (weekend) {
      const h = SCHEDULE_HOURS.weekend.night;
      return [
        {
          id: "work-schedule:night",
          title: "야근 · 재택",
          startHm: h.start,
          endHm: h.end,
        },
      ];
    }
    const o = SCHEDULE_HOURS.weekday.nightOffice;
    const m = SCHEDULE_HOURS.weekday.nightMove;
    const r = SCHEDULE_HOURS.weekday.nightRemote;
    return [
      {
        id: "work-schedule:office",
        title: "회사 출근",
        startHm: o.start,
        endHm: o.end,
      },
      {
        id: "work-schedule:move",
        title: "재택 이동 및 식사",
        startHm: m.start,
        endHm: m.end,
      },
      {
        id: "work-schedule:remote",
        title: "재택 야근",
        startHm: r.start,
        endHm: r.end,
      },
    ];
  }

  if (form === "exam_day" && isExamDayNightShift()) {
    if (weekend) {
      const h = SCHEDULE_HOURS.weekend.night;
      return [
        {
          id: "work-schedule:exam-night",
          title: "시험일 · 야근 재택",
          startHm: h.start,
          endHm: h.end,
        },
      ];
    }
    const o = SCHEDULE_HOURS.weekday.nightOffice;
    const m = SCHEDULE_HOURS.weekday.nightMove;
    const r = SCHEDULE_HOURS.weekday.nightRemote;
    return [
      {
        id: "work-schedule:exam-office",
        title: "시험일 · 회사 출근",
        startHm: o.start,
        endHm: o.end,
      },
      {
        id: "work-schedule:exam-move",
        title: "재택 이동 및 식사",
        startHm: m.start,
        endHm: m.end,
      },
      {
        id: "work-schedule:exam-remote",
        title: "시험일 · 재택 야근",
        startHm: r.start,
        endHm: r.end,
      },
    ];
  }

  if (form === "day_remote" || form === "exam_day") {
    const h = weekend ? SCHEDULE_HOURS.weekend.day : SCHEDULE_HOURS.weekday.day;
    return [
      {
        id: "work-schedule:day",
        title: weekend ? "일근 · 재택" : form === "exam_day" ? "시험일" : "일근",
        startHm: h.start,
        endHm: h.end,
      },
    ];
  }

  if (form === "day_office") {
    const h = SCHEDULE_HOURS.weekday.day;
    return [
      {
        id: "work-schedule:day",
        title: "일근 · 출근",
        startHm: h.start,
        endHm: h.end,
      },
    ];
  }

  return [];
}

export type WorkPlanLayoutHints = {
  /** 블록 탭 🍙 자동 배치 */
  mealStartHm: string | null;
  mealBlocks: number | null;
  /** 주말 야근·시험 야근 등 17시 이후만 근무일 때 */
  eveningTimelineDefault: boolean;
  /** 낮 타임라인 시작 (평일 야근은 09:00부터) */
  dayTimelineStartHm: string;
};

function blocksForRange(startHm: string, endHm: string): number {
  const span = hmToMinutes(endHm) - hmToMinutes(startHm);
  return Math.max(1, Math.round(span / PLAN_SLOT_MIN));
}

/** 실행 블록 탭 자동 세팅 힌트 */
export function workPlanLayoutHints(
  form: WorkForm,
  dateKey: string,
): WorkPlanLayoutHints {
  const weekend = isWeekendKst(dateKey);
  const segments = workScheduleSegments(form, dateKey);
  let dayTimelineStartHm = DEFAULT_PLAN_DAY_START;
  let mealStartHm: string | null = null;
  let mealBlocks: number | null = null;
  let eveningTimelineDefault = false;

  const earliest = segments[0]?.startHm;
  if (earliest && hmToMinutes(earliest) < hmToMinutes(dayTimelineStartHm)) {
    dayTimelineStartHm = earliest;
  }

  const nightLike =
    form === "night_remote" ||
    (form === "exam_day" && isExamDayNightShift());

  if (nightLike && !weekend) {
    const m = SCHEDULE_HOURS.weekday.nightMove;
    mealStartHm = m.start;
    mealBlocks = blocksForRange(m.start, m.end);
  }

  if (nightLike && weekend) {
    eveningTimelineDefault = true;
    dayTimelineStartHm = SCHEDULE_HOURS.weekend.night.start;
  }

  if (form === "day_office" || form === "day_remote") {
    const day = weekend
      ? SCHEDULE_HOURS.weekend.day
      : SCHEDULE_HOURS.weekday.day;
    mealStartHm = weekend ? "12:00" : "12:00";
    mealBlocks = blocksForRange(mealStartHm, weekend ? "13:00" : "13:00");
    if (!weekend && hmToMinutes(day.start) < hmToMinutes(dayTimelineStartHm)) {
      dayTimelineStartHm = day.start;
    }
  }

  return {
    mealStartHm,
    mealBlocks,
    eveningTimelineDefault,
    dayTimelineStartHm,
  };
}

export function workFormScheduleLabel(form: WorkForm): string {
  return WORK_FORM_LABEL[form] ?? "근무";
}

export function isSchedulableWorkForm(form: WorkForm | null): form is WorkForm {
  if (!form || isLeaveForm(form)) return false;
  return form !== "other";
}