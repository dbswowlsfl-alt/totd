import { isExamDayNightShift } from "@/lib/exam-day-policy";
import {
  SCHEDULE_HOURS,
  eventKindToWorkForm,
  isFullDayLeave,
  isLeaveForm,
  isWeekendKst,
  nextDateKey,
  previousDateKey,
  weekdayKst,
  workChoicesForDay,
} from "@/lib/schedule";
import type { CalendarEvent, WorkForm } from "@/lib/types";
import { formatKoreanTimeLabel } from "@/lib/work-reminders";

export type NextDayNoticeTone = "work" | "rest" | "partial" | "unknown";

export type NextDayNotice = {
  tone: NextDayNoticeTone;
  /** 퇴근 후 크게 보여줄 한 줄 */
  headline: string;
  /** 보조 설명 (선택) */
  detail?: string;
  tomorrowKey: string;
  form: WorkForm | null;
};

const SHORT_WORK_LABEL: Partial<Record<WorkForm, string>> = {
  day_office: "일근",
  day_remote: "일근",
  night_remote: "야근",
  night_out: "야출",
  exam_day: "시험일",
  other: "기타",
};

const REST_LABEL: Partial<Record<WorkForm, string>> = {
  annual: "연차",
  sub_full: "대체휴무",
};

function shortLabel(form: WorkForm): string {
  return (
    SHORT_WORK_LABEL[form] ??
    REST_LABEL[form] ??
    (isLeaveForm(form) ? "휴무" : "근무")
  );
}

/** HH:mm → "몇시부터 몇시까지" 문장용 */
function rangeKorean(start: string, end: string): string {
  return `${formatKoreanTimeLabel(start)}부터 ${formatKoreanTimeLabel(end)}까지`;
}

/**
 * 해당 날짜·근무형태의 표시용 시작/종료.
 * 야출은 전날(일요일) 야근 여부를 schedule.ts 규칙과 동일하게 반영.
 */
export function workHoursForForm(
  form: WorkForm,
  dateKey: string,
): { start: string; end: string } | null {
  const weekend = isWeekendKst(dateKey);

  if (form === "night_out") {
    const afterSundayNight = weekdayKst(previousDateKey(dateKey)) === 0;
    const hours =
      weekend || afterSundayNight
        ? SCHEDULE_HOURS.weekend.nightOut
        : SCHEDULE_HOURS.weekday.nightOut;
    return { start: hours.start, end: hours.end };
  }

  if (form === "night_remote") {
    if (weekend) {
      return {
        start: SCHEDULE_HOURS.weekend.night.start,
        end: SCHEDULE_HOURS.weekend.night.end,
      };
    }
    return {
      start: SCHEDULE_HOURS.weekday.nightOffice.start,
      end: SCHEDULE_HOURS.weekday.nightRemote.end,
    };
  }

  if (form === "exam_day" && isExamDayNightShift()) {
    if (weekend) {
      return {
        start: SCHEDULE_HOURS.weekend.night.start,
        end: SCHEDULE_HOURS.weekend.night.end,
      };
    }
    return {
      start: SCHEDULE_HOURS.weekday.nightOffice.start,
      end: SCHEDULE_HOURS.weekday.nightRemote.end,
    };
  }

  if (form === "day_remote" || form === "exam_day") {
    const hours = weekend
      ? SCHEDULE_HOURS.weekend.day
      : SCHEDULE_HOURS.weekday.day;
    return { start: hours.start, end: hours.end };
  }

  if (form === "day_office") {
    return {
      start: SCHEDULE_HOURS.weekday.day.start,
      end: SCHEDULE_HOURS.weekday.day.end,
    };
  }

  return null;
}

function restNotice(label: string, tomorrowKey: string): NextDayNotice {
  return {
    tone: "rest",
    headline: `내일은 ${label}예요, 푹 쉬세요`,
    tomorrowKey,
    form: null,
  };
}

function workNotice(
  form: WorkForm,
  tomorrowKey: string,
  detail?: string,
): NextDayNotice {
  const label = SHORT_WORK_LABEL[form] ?? "근무";
  const hours = workHoursForForm(form, tomorrowKey);
  if (!hours) {
    return {
      tone: "work",
      headline: `내일은 ${label}입니다`,
      detail,
      tomorrowKey,
      form,
    };
  }
  return {
    tone: "work",
    headline: `내일은 ${label}, ${rangeKorean(hours.start, hours.end)} 근무입니다`,
    detail,
    tomorrowKey,
    form,
  };
}

function pickTomorrowEvent(
  tomorrowKey: string,
  events: CalendarEvent[],
): CalendarEvent | null {
  const onDay = events.filter((e) => e.date === tomorrowKey);
  const leave = onDay.find(
    (e) =>
      e.kind === "holiday" ||
      e.kind === "annual_leave" ||
      e.kind === "substitute_holiday" ||
      e.kind === "half_day" ||
      e.kind === "quarter_day" ||
      e.kind === "substitute_half" ||
      e.kind === "substitute_quarter",
  );
  if (leave) return leave;

  const work = onDay.find(
    (e) =>
      e.kind === "work_day" ||
      e.kind === "work_night" ||
      e.kind === "work_night_out" ||
      e.kind === "work_exam" ||
      e.kind === "other",
  );
  return work ?? null;
}

/**
 * 퇴근 직후 "내일은 ○○" 안내.
 * - 캘린더에 휴무·연차·대체휴무가 있으면 휴식 메시지
 * - 평일(또는 일요일) 야근 다음날 → 야출 (기존 workChoicesForDay 규칙)
 * - 그 외는 캘린더 근무 / 기본 근무형태 / 주말 휴무 순
 */
export function buildNextDayNotice(input: {
  todayKey: string;
  todayWorkForm: WorkForm;
  tomorrowEvents: CalendarEvent[];
}): NextDayNotice {
  const tomorrowKey = nextDateKey(input.todayKey);
  const event = pickTomorrowEvent(tomorrowKey, input.tomorrowEvents);

  // 1) 캘린더 휴무·연차·대체 (종일)
  if (event) {
    if (
      event.kind === "holiday" ||
      event.kind === "annual_leave" ||
      event.kind === "substitute_holiday"
    ) {
      const label =
        event.kind === "holiday"
          ? "휴무"
          : event.kind === "annual_leave"
            ? "연차"
            : "대체휴무";
      return restNotice(label, tomorrowKey);
    }

    // 반차·반반차 등 — 휴식 톤이되 종일은 아님
    if (
      event.kind === "half_day" ||
      event.kind === "quarter_day" ||
      event.kind === "substitute_half" ||
      event.kind === "substitute_quarter"
    ) {
      const form = eventKindToWorkForm(event.kind, tomorrowKey);
      const label = form
        ? form === "half" || form === "sub_half"
          ? "반차"
          : "반반차"
        : "휴무";
      const slot =
        event.leaveSlot === "am"
          ? "오전"
          : event.leaveSlot === "pm"
            ? "오후"
            : null;
      return {
        tone: "partial",
        headline: slot
          ? `내일은 ${slot} ${label}예요, 무리하지 마세요`
          : `내일은 ${label}예요, 무리하지 마세요`,
        tomorrowKey,
        form,
      };
    }
  }

  // 2) 야출 강제 (평일 야근 → 다음날 / 일요일 야근 → 월요일)
  //    단, 내일이 주말이면 workChoicesForDay가 잠그지 않음 (토·일 야근 다음날 야출 없음)
  const choices = workChoicesForDay(tomorrowKey, input.todayWorkForm);
  if (choices.locked && choices.defaultForm === "night_out") {
    const afterSunday = weekdayKst(input.todayKey) === 0;
    return workNotice(
      "night_out",
      tomorrowKey,
      afterSunday
        ? "일요일 야근 다음날 야출이에요"
        : "전날 평일 야근 → 내일은 야출이에요",
    );
  }

  // 3) 캘린더에 잡혀 있는 근무
  if (event) {
    const form = eventKindToWorkForm(event.kind, tomorrowKey);
    if (form && !isLeaveForm(form)) {
      if (form === "other") {
        return {
          tone: "work",
          headline: event.title?.trim()
            ? `내일은 ${event.title.trim()}입니다`
            : "내일은 기타 근무입니다",
          detail: "시간은 일정·메모를 확인해 주세요",
          tomorrowKey,
          form,
        };
      }
      return workNotice(form, tomorrowKey);
    }
  }

  // 4) 주말·공휴일(이벤트만 holiday로 잡힌 경우 위 1에서 처리) — 일정 없으면 쉼
  if (isWeekendKst(tomorrowKey)) {
    return restNotice("주말", tomorrowKey);
  }

  // 5) 평일 일정 없음 → 기본 일근 안내
  if (choices.defaultForm && !isFullDayLeave(choices.defaultForm)) {
    return workNotice(
      choices.defaultForm,
      tomorrowKey,
      "캘린더에 내일 일정이 없어 기본 근무로 안내해요",
    );
  }

  return {
    tone: "unknown",
    headline: "내일 근무 일정이 아직 없어요",
    detail: "캘린더에서 일정을 확인해 주세요",
    tomorrowKey,
    form: null,
  };
}

/** 테스트·디버그용 shortLabel 노출 */
export function nextDayWorkLabel(form: WorkForm): string {
  return shortLabel(form);
}

export type WonpilNextDayCopy = {
  intro: string;
  shiftLabel: string | null;
  clockInTime: string | null;
  clockOutTime: string | null;
  middleLine: string | null;
  closing: string;
  closingEmoji: string;
};

function formatClockHm(hhmm: string): string {
  const [hs, ms = "00"] = hhmm.split(":");
  return `${Number(hs)}:${ms.padStart(2, "0")}`;
}

function labelFromRestHeadline(headline: string): string {
  const match = headline.match(/^내일은 (.+?)예요/);
  return match?.[1]?.trim() ?? "쉬는 날";
}

/** 원필이가 짤랑이에게 말해 주는 내일 안내 문장 (줄바꿈용) */
export function buildWonpilNextDayCopy(notice: NextDayNotice): WonpilNextDayCopy {
  const closing = "짤랑이 파이팅";

  if (notice.tone === "rest") {
    return {
      intro: "내일은...",
      shiftLabel: labelFromRestHeadline(notice.headline),
      clockInTime: null,
      clockOutTime: null,
      middleLine: "푹 쉬는 날이야!",
      closing,
      closingEmoji: "🌙💤🫶",
    };
  }

  if (notice.tone === "partial") {
    const shiftLabel = labelFromRestHeadline(notice.headline);
    const hours =
      notice.form != null
        ? workHoursForForm(notice.form, notice.tomorrowKey)
        : null;
    if (hours) {
      return {
        intro: "내일은...",
        shiftLabel,
        clockInTime: formatClockHm(hours.start),
        clockOutTime: formatClockHm(hours.end),
        middleLine: null,
        closing,
        closingEmoji: "🫶✨",
      };
    }
    return {
      intro: "내일은...",
      shiftLabel,
      clockInTime: null,
      clockOutTime: null,
      middleLine: "무리하지 마!",
      closing,
      closingEmoji: "🫶💛",
    };
  }

  if (notice.tone === "work" && notice.form) {
    const shiftLabel =
      notice.form === "other"
        ? (notice.headline.replace(/^내일은\s*/, "").replace(/\s*입니다\.?$/, "") ||
          "기타 근무")
        : shortLabel(notice.form);
    const hours = workHoursForForm(notice.form, notice.tomorrowKey);
    if (hours) {
      return {
        intro: "내일은...",
        shiftLabel,
        clockInTime: formatClockHm(hours.start),
        clockOutTime: formatClockHm(hours.end),
        middleLine: null,
        closing,
        closingEmoji: "💪🍓✨",
      };
    }
    return {
      intro: "내일은...",
      shiftLabel,
      clockInTime: null,
      clockOutTime: null,
      middleLine: notice.detail ?? "시간은 캘린더를 봐줘!",
      closing,
      closingEmoji: "✨🫶",
    };
  }

  return {
    intro: "내일은...",
    shiftLabel: null,
    clockInTime: null,
    clockOutTime: null,
    middleLine:
      notice.headline.replace(/^내일\s*/, "").trim() || "일정을 확인해 줘!",
    closing,
    closingEmoji: "🥺💙",
  };
}
