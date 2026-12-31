"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Clock,
  GraduationCap,
  Moon,
  Sparkles,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchEvents } from "@/lib/client-api";
import {
  countsAsNightShiftForm,
  isExamDayNightShift,
} from "@/lib/exam-day-policy";
import {
  isFridayKst,
  isWeekendKst,
  previousDateKey,
  SCHEDULE_HOURS,
  weekdayKst,
} from "@/lib/schedule";
import { formatKoreanDate } from "@/lib/time";
import {
  EVENT_KIND_LABEL,
  type CalendarEvent,
  type WorkForm,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type Step = "choose" | "shift" | "other";

type ShiftOption = {
  id: WorkForm;
  title: string;
  badge: string;
  hoursLabel: string;
  detailNote: string;
  defaultStart: string;
  tone: "day" | "night" | "night_out" | "exam";
  calendarMatch?: boolean;
};

type Props = {
  date: string;
  prevWorkForm: WorkForm | null;
  busy: boolean;
  onClockIn: (payload: {
    workForm: WorkForm;
    workNote?: string;
    clockInTime?: string;
  }) => void;
};

const QUICK_OTHER_PRESETS = ["외근", "교육", "재택", "반차 출근", "단축근무"];

function currentKstHm(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const h = parts.find((p) => p.type === "hour")?.value ?? "09";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h}:${m}`;
}

export function ClockInFlow({ date, prevWorkForm, busy, onClockIn }: Props) {
  const [step, setStep] = useState<Step>("choose");
  const [selectedShift, setSelectedShift] = useState<ShiftOption | null>(null);
  const [timeMode, setTimeMode] = useState<"standard" | "now">("standard");
  const [clockInTime, setClockInTime] = useState<string>("08:30");
  const [otherNote, setOtherNote] = useState("");
  const [otherTime, setOtherTime] = useState<string>(() => currentKstHm());
  const [todayEvents, setTodayEvents] = useState<CalendarEvent[]>([]);
  const [nowHm] = useState<string>(() => currentKstHm());

  useEffect(() => {
    setStep("choose");
    setSelectedShift(null);
    setOtherNote("");
    setOtherTime(currentKstHm());
    let cancelled = false;
    fetchEvents(date, date)
      .then((rows) => {
        if (!cancelled) setTodayEvents(rows);
      })
      .catch(() => {
        if (!cancelled) setTodayEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [date]);

  const isWeekend = useMemo(() => isWeekendKst(date), [date]);
  const isFriday = useMemo(() => isFridayKst(date), [date]);
  const isHolidayEvent = useMemo(
    () => todayEvents.some((e) => e.kind === "holiday"),
    [todayEvents],
  );
  const holidaySchedule = isWeekend || isHolidayEvent;

  const leaveCalendarEvent = useMemo(
    () =>
      todayEvents.find(
        (e) =>
          e.kind === "holiday" ||
          e.kind === "annual_leave" ||
          e.kind === "substitute_holiday" ||
          e.kind === "half_day" ||
          e.kind === "quarter_day" ||
          e.kind === "substitute_half" ||
          e.kind === "substitute_quarter",
      ) ?? null,
    [todayEvents],
  );

  const scheduledWorkEvent = useMemo(
    () =>
      todayEvents.find(
        (e) =>
          e.kind === "work_day" ||
          e.kind === "work_night" ||
          e.kind === "work_night_out" ||
          e.kind === "work_exam",
      ) ?? null,
    [todayEvents],
  );

  const shiftOptions = useMemo<ShiftOption[]>(() => {
    const prevKey = previousDateKey(date);
    const prevWasSunday = weekdayKst(prevKey) === 0;
    const prevWasNight = prevWorkForm === "night_remote";
    const prevWasNightShift = countsAsNightShiftForm(prevWorkForm);
    const suggestNightOut =
      !isWeekend &&
      (prevWasNightShift ||
        prevWasNight ||
        scheduledWorkEvent?.kind === "work_night_out");

    const dayOption: ShiftOption = holidaySchedule
      ? {
          id: "day_remote",
          title: "일근",
          badge: isHolidayEvent && !isWeekend ? "공휴일 재택" : "주말 재택",
          hoursLabel: `${SCHEDULE_HOURS.weekend.day.start} – ${SCHEDULE_HOURS.weekend.day.end} (8H)`,
          detailNote: "주말·공휴일 일근 · 대체휴무 1건 발생",
          defaultStart: SCHEDULE_HOURS.weekend.day.start,
          tone: "day",
          calendarMatch: scheduledWorkEvent?.kind === "work_day",
        }
      : {
          id: "day_office",
          title: "일근",
          badge: "평일 출근",
          hoursLabel: `${SCHEDULE_HOURS.weekday.day.start} – ${SCHEDULE_HOURS.weekday.day.end} (8H)`,
          detailNote: "평일 정규 일근 근무시간이 자동 반영돼요",
          defaultStart: SCHEDULE_HOURS.weekday.day.start,
          tone: "day",
          calendarMatch: scheduledWorkEvent?.kind === "work_day",
        };

    const nightOption: ShiftOption = holidaySchedule
      ? {
          id: "night_remote",
          title: "야근",
          badge: isHolidayEvent && !isWeekend ? "공휴일 재택" : "주말 재택",
          hoursLabel: `${SCHEDULE_HOURS.weekend.night.start} – ${SCHEDULE_HOURS.weekend.night.end} (8H)`,
          detailNote: "주말·공휴일 야근 · 대체휴무 1건 발생",
          defaultStart: SCHEDULE_HOURS.weekend.night.start,
          tone: "night",
          calendarMatch: scheduledWorkEvent?.kind === "work_night",
        }
      : {
          id: "night_remote",
          title: "야근",
          badge: isFriday ? "금요일 야근" : "평일 야근",
          hoursLabel: `${SCHEDULE_HOURS.weekday.nightOffice.start}–${SCHEDULE_HOURS.weekday.nightOffice.end} 회사 · ${SCHEDULE_HOURS.weekday.nightRemote.start}–${SCHEDULE_HOURS.weekday.nightRemote.end} 재택`,
          detailNote: isFriday
            ? "금요일 야근 · 대체반차 1건(4H) 발생"
            : "09–15 회사 · 15–18 이동/식사 · 18–25 재택",
          defaultStart: SCHEDULE_HOURS.weekday.nightOffice.start,
          tone: "night",
          calendarMatch: scheduledWorkEvent?.kind === "work_night",
        };

    const examNight = isExamDayNightShift();
    const examHours = examNight
      ? holidaySchedule
        ? SCHEDULE_HOURS.weekend.night
        : SCHEDULE_HOURS.weekday.nightOffice
      : holidaySchedule
        ? SCHEDULE_HOURS.weekend.day
        : SCHEDULE_HOURS.weekday.day;
    const examOption: ShiftOption = {
      id: "exam_day",
      title: "시험일",
      badge: examNight ? "시험일 야근" : "시험일 근무",
      hoursLabel: examNight
        ? holidaySchedule
          ? `${SCHEDULE_HOURS.weekend.night.start} – ${SCHEDULE_HOURS.weekend.night.end} (8H)`
          : `${SCHEDULE_HOURS.weekday.nightOffice.start}–${SCHEDULE_HOURS.weekday.nightOffice.end} 회사 · ${SCHEDULE_HOURS.weekday.nightRemote.start}–${SCHEDULE_HOURS.weekday.nightRemote.end} 재택`
        : `${examHours.start} – ${examHours.end} (8H)`,
      detailNote: examNight
        ? holidaySchedule
          ? "주말·공휴일 시험일 야근 · 8H → 대체휴무 1건"
          : isFriday
            ? "시험일 야근 · 금요일은 대체반차 1건(4H)"
            : "09–15 회사 · 15–18 이동/식사 · 18–25 재택 · 다음날 야출"
        : holidaySchedule
          ? "주말·공휴일 시험일 · 8H → 대체휴무 1건"
          : "시험일 근무 · 일근과 같은 시간",
      defaultStart: examHours.start,
      tone: "exam",
      calendarMatch: scheduledWorkEvent?.kind === "work_exam",
    };

    const list: ShiftOption[] = [];
    if (suggestNightOut) {
      const start = prevWasSunday
        ? SCHEDULE_HOURS.weekend.nightOut.start
        : SCHEDULE_HOURS.weekday.nightOut.start;
      const end = prevWasSunday
        ? SCHEDULE_HOURS.weekend.nightOut.end
        : SCHEDULE_HOURS.weekday.nightOut.end;
      list.push({
        id: "night_out",
        title: "야출",
        badge: prevWasSunday ? "일요일 야근 후" : "전날 야근",
        hoursLabel: `${start} – ${end}`,
        detailNote: prevWasSunday
          ? "일요일 야근 다음날 야출 시간이 반영돼요"
          : "전날 평일 야근 다음날 야출 시간이 반영돼요",
        defaultStart: start,
        tone: "night_out",
        calendarMatch: scheduledWorkEvent?.kind === "work_night_out",
      });
    }
    list.push(dayOption, nightOption, examOption);
    return list;
  }, [
    date,
    prevWorkForm,
    isWeekend,
    isHolidayEvent,
    holidaySchedule,
    isFriday,
    scheduledWorkEvent,
  ]);

  function handlePickShift(option: ShiftOption) {
    setSelectedShift(option);
    setTimeMode("standard");
    setClockInTime(option.defaultStart);
    setStep("shift");
  }

  function handleOpenOther() {
    setSelectedShift(null);
    setOtherTime(currentKstHm());
    setStep("other");
  }

  const dayKindLabel = isHolidayEvent && !isWeekend
    ? "공휴일"
    : isWeekend
      ? "주말"
      : "평일";

  return (
    <div className="flex flex-1 flex-col overflow-hidden px-5 py-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[#8B95A1]">
            {formatKoreanDate(date)}
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-bold",
              holidaySchedule
                ? "bg-[#FFF1F1] text-[#F04452]"
                : "bg-[var(--totd-soft)] text-[var(--totd-accent)]",
            )}
          >
            {dayKindLabel}
          </span>
        </div>
      </div>

      {leaveCalendarEvent ? (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-xl bg-[var(--totd-gray-50)] px-3 py-2 text-[11px] font-medium text-[#6B7684]">
          <Sparkles className="size-3.5 shrink-0 text-[var(--totd-accent)]" />
          <span className="truncate">
            캘린더에{" "}
            <strong className="font-bold text-[#191F28]">
              {EVENT_KIND_LABEL[leaveCalendarEvent.kind]}
            </strong>
            이(가) 자동 반영돼 있어요 · 근무 시 아래에서 선택
          </span>
        </div>
      ) : null}

      {/* 토스 스타일 단계별 슬라이딩 컨테이너 */}
      <div className="relative mt-5 max-h-[560px] flex-1 overflow-hidden">
        {/* STEP 1: 일근 / 야근 / 기타 근무 등록 */}
        <div
          className={cn(
            "flex h-full flex-col transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            step === "choose"
              ? "translate-x-0 opacity-100"
              : "pointer-events-none absolute inset-0 -translate-x-6 opacity-0",
          )}
          aria-hidden={step !== "choose"}
        >
          <h2 className="text-[22px] leading-snug font-extrabold tracking-tight text-[#191F28]">
            오늘 어떤 근무인가요?
          </h2>
          <p className="mt-1 text-[13px] text-[#8B95A1]">
            {holidaySchedule
              ? "주말·공휴일 근무시간이 자동으로 반영돼요"
              : "평일 근무시간이 자동으로 반영돼요 · 늦게 켜도 괜찮아요"}
          </p>

          <div className="mt-5 space-y-2.5">
            {shiftOptions.map((opt) => {
              const Icon =
                opt.tone === "day"
                  ? Sun
                  : opt.tone === "night"
                    ? Moon
                    : opt.tone === "exam"
                      ? GraduationCap
                      : Clock;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePickShift(opt)}
                  className={cn(
                    "group flex w-full items-center gap-3.5 rounded-[20px] p-4 text-left transition-all duration-150 active:scale-[0.985]",
                    opt.calendarMatch
                      ? "bg-[var(--totd-soft)] ring-1 ring-[var(--totd-accent)]/30 hover:bg-[var(--totd-soft)]"
                      : "bg-[var(--totd-gray-50)] hover:bg-[var(--totd-gray-100)]",
                  )}
                >
                  <div
                    className={cn(
                      "grid size-11 shrink-0 place-items-center rounded-2xl transition-colors",
                      opt.tone === "day"
                        ? "bg-[var(--totd-soft)] text-[var(--totd-accent)]"
                        : opt.tone === "night"
                          ? "bg-[var(--totd-accent-soft)] text-[var(--totd-accent-ink)]"
                          : opt.tone === "exam"
                            ? "bg-[var(--totd-warm-soft)] text-[#F15A22]"
                            : "bg-[var(--totd-warm-soft-2)] text-[var(--totd-warm-ink)]",
                    )}
                  >
                    <Icon className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[16px] font-bold text-[#191F28]">
                        {opt.title}
                      </span>
                      <span className="rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-[#6B7684]">
                        {opt.badge}
                      </span>
                      {opt.calendarMatch ? (
                        <span className="rounded-md bg-[var(--totd-accent)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          캘린더
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[12px] font-semibold tabular-nums text-[#4E5968]">
                      {opt.hoursLabel}
                    </p>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-[#B0B8C1] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--totd-accent)]" />
                </button>
              );
            })}
          </div>

          <div className="mt-4 border-t border-[var(--totd-border)] pt-3">
            <button
              type="button"
              onClick={handleOpenOther}
              className="group flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-[var(--totd-gray-50)] active:scale-[0.99]"
            >
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-[#333D4B]">
                  기타 근무 등록
                </p>
                <p className="mt-0.5 text-[12px] text-[#8B95A1]">
                  외근 · 교육 · 근무형태 직접 적기
                </p>
              </div>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--totd-gray-100)] text-[#4E5968] transition-all group-hover:translate-x-0.5 group-hover:bg-[var(--totd-soft)] group-hover:text-[var(--totd-accent)]">
                <ArrowRight className="size-4" />
              </span>
            </button>
          </div>
        </div>

        {/* STEP 2A: 일근 / 야근 / 야출 선택 후 스르르 나타나는 출근 시각 확인 */}
        <div
          className={cn(
            "flex h-full flex-col transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            step === "shift"
              ? "translate-x-0 opacity-100"
              : "pointer-events-none absolute inset-0 translate-x-6 opacity-0",
          )}
          aria-hidden={step !== "shift"}
        >
          <button
            type="button"
            onClick={() => setStep("choose")}
            className="inline-flex w-fit items-center gap-1 rounded-lg py-1 text-[12px] font-semibold text-[#8B95A1] transition-colors hover:text-[#191F28]"
          >
            <ArrowLeft className="size-3.5" />
            근무 다시 고르기
          </button>

          {selectedShift ? (
            <>
              <h2 className="mt-3 text-[21px] leading-snug font-extrabold tracking-tight text-[#191F28]">
                {selectedShift.badge} {selectedShift.title}으로
                <br />
                시작할까요?
              </h2>

              <div className="mt-4 rounded-2xl bg-[var(--totd-gray-50)] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#8B95A1]">
                    반영되는 근무시간
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[var(--totd-accent)]">
                    {dayKindLabel} 기준
                  </span>
                </div>
                <p className="mt-1.5 text-[16px] font-bold tabular-nums text-[#191F28]">
                  {selectedShift.hoursLabel}
                </p>
                <p className="mt-1 text-[12px] text-[#6B7684]">
                  {selectedShift.detailNote}
                </p>
              </div>

              <div className="mt-4 space-y-2">
                <p className="text-[12px] font-bold text-[#4E5968]">
                  출근 시작 시각
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTimeMode("standard");
                      setClockInTime(selectedShift.defaultStart);
                    }}
                    className={cn(
                      "rounded-xl py-2.5 text-[12px] font-bold tabular-nums transition-colors",
                      timeMode === "standard"
                        ? "bg-[#191F28] text-white"
                        : "bg-[var(--totd-gray-100)] text-[#6B7684] hover:bg-[var(--totd-border)]",
                    )}
                  >
                    정규 시작 ({selectedShift.defaultStart})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const current = currentKstHm();
                      setTimeMode("now");
                      setClockInTime(current);
                    }}
                    className={cn(
                      "rounded-xl py-2.5 text-[12px] font-bold tabular-nums transition-colors",
                      timeMode === "now"
                        ? "bg-[#191F28] text-white"
                        : "bg-[var(--totd-gray-100)] text-[#6B7684] hover:bg-[var(--totd-border)]",
                    )}
                  >
                    지금 ({nowHm})
                  </button>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[var(--totd-gray-50)] px-3 py-2">
                  <span className="text-[12px] font-medium text-[#6B7684]">
                    직접 조정
                  </span>
                  <Input
                    type="time"
                    value={clockInTime}
                    onChange={(e) => {
                      setClockInTime(e.target.value);
                      setTimeMode(
                        e.target.value === selectedShift.defaultStart
                          ? "standard"
                          : "now",
                      );
                    }}
                    step={60}
                    className="h-8 w-[6.75rem] rounded-lg border-0 bg-white px-2 text-right text-[13px] font-bold tabular-nums text-[#191F28] shadow-none"
                    aria-label="출근 시작 시각"
                  />
                </div>
              </div>

              <Button
                type="button"
                disabled={busy}
                className="mt-auto h-12 w-full rounded-2xl bg-[var(--totd-accent)] text-[15px] font-bold text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
                onClick={() =>
                  onClockIn({
                    workForm: selectedShift.id,
                    clockInTime: clockInTime || selectedShift.defaultStart,
                  })
                }
              >
                숨참고러브다이브하기
              </Button>
            </>
          ) : null}
        </div>

        {/* STEP 2B: 기타 근무 등록 (직접 적기) */}
        <form
          className={cn(
            "flex h-full flex-col transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            step === "other"
              ? "translate-x-0 opacity-100"
              : "pointer-events-none absolute inset-0 translate-x-6 opacity-0",
          )}
          aria-hidden={step !== "other"}
          onSubmit={(e) => {
            e.preventDefault();
            onClockIn({
              workForm: "other",
              workNote: otherNote.trim() || "기타 근무",
              clockInTime: otherTime || currentKstHm(),
            });
          }}
        >
          <button
            type="button"
            onClick={() => setStep("choose")}
            className="inline-flex w-fit items-center gap-1 rounded-lg py-1 text-[12px] font-semibold text-[#8B95A1] transition-colors hover:text-[#191F28]"
          >
            <ArrowLeft className="size-3.5" />
            근무 다시 고르기
          </button>

          <h2 className="mt-3 text-[21px] leading-snug font-extrabold tracking-tight text-[#191F28]">
            기타 근무 형태를
            <br />
            직접 적어 주세요
          </h2>

          <div className="mt-4 space-y-3">
            <Input
              value={otherNote}
              onChange={(e) => setOtherNote(e.target.value)}
              placeholder="예: 외근, 본사 교육, 반차 후 출근"
              maxLength={80}
              className="h-12 rounded-2xl border-0 bg-[var(--totd-gray-100)] px-4 text-[15px] font-medium text-[#191F28] shadow-none placeholder:text-[#B0B8C1] focus-visible:ring-[var(--totd-accent)]/30"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_OTHER_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setOtherNote(preset)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                    otherNote === preset
                      ? "bg-[#191F28] text-white"
                      : "bg-[var(--totd-gray-100)] text-[#4E5968] hover:bg-[var(--totd-border)]",
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-[var(--totd-gray-50)] px-3.5 py-2.5">
              <span className="text-[12px] font-semibold text-[#6B7684]">
                출근 시작 시각
              </span>
              <Input
                type="time"
                value={otherTime}
                onChange={(e) => setOtherTime(e.target.value)}
                step={60}
                className="h-8 w-[6.75rem] rounded-lg border-0 bg-white px-2 text-right text-[13px] font-bold tabular-nums text-[#191F28] shadow-none"
                aria-label="기타 근무 시작 시각"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={busy}
            className="mt-auto h-12 w-full rounded-2xl bg-[var(--totd-accent)] text-[15px] font-bold text-white hover:bg-[var(--totd-blue-press)] disabled:opacity-40"
          >
            숨참고러브다이브하기
          </Button>
        </form>
      </div>
    </div>
  );
}
