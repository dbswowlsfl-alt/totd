import { isKoreanHoliday } from "@/lib/korean-holidays";
import { nextDateKey } from "@/lib/schedule";

/**
 * 2027 G-TELP Level 2 정기시험 일정 (제598회~제622회, 총 25회).
 * 출처: 한국G-TELP위원회 공식 정기시험 일정표.
 * - 시험일: 일요일 — 근무는 시험일(야근) 17:00–25:00
 * - 점수발표일: 시험일로부터 2주 뒤 금요일 (12일 후)
 * - 시험일 다음날(월요일)은 야출 12:00–17:30 이지만, 월요일이 공휴일이면 야출을 등록하지 않는다.
 */

export type Gtelp2027Round = {
  round: number;
  /** 시험일 (일요일) YYYY-MM-DD */
  examDate: string;
  /** 점수발표일 (금요일) YYYY-MM-DD */
  scoreDate: string;
  /** 참고 메모 (공휴일 겹침 등) */
  note?: string;
};

/** 시험일(일요일) 고정 근무 시간 */
export const GTELP_2027_EXAM_SHIFT = {
  start: "17:00",
  end: "25:00",
  hours: 8,
} as const;

/** 시험일 다음날(월요일) 야출 근무 시간 */
export const GTELP_2027_NIGHT_OUT_SHIFT = {
  start: "12:00",
  end: "17:30",
  hours: 5.5,
} as const;

export const GTELP_2027_ROUNDS: readonly Gtelp2027Round[] = [
  { round: 598, examDate: "2027-01-10", scoreDate: "2027-01-15" },
  { round: 599, examDate: "2027-01-24", scoreDate: "2027-01-29" },
  { round: 600, examDate: "2027-02-14", scoreDate: "2027-02-19" },
  { round: 601, examDate: "2027-02-28", scoreDate: "2027-03-05" },
  { round: 602, examDate: "2027-03-14", scoreDate: "2027-03-19" },
  { round: 603, examDate: "2027-03-28", scoreDate: "2027-04-02" },
  { round: 604, examDate: "2027-04-11", scoreDate: "2027-04-16" },
  { round: 605, examDate: "2027-04-25", scoreDate: "2027-04-30" },
  { round: 606, examDate: "2027-05-09", scoreDate: "2027-05-14" },
  { round: 607, examDate: "2027-05-23", scoreDate: "2027-05-28" },
  {
    round: 608,
    examDate: "2027-06-06",
    scoreDate: "2027-06-11",
    note: "현충일과 겹침",
  },
  { round: 609, examDate: "2027-06-20", scoreDate: "2027-06-25" },
  { round: 610, examDate: "2027-07-04", scoreDate: "2027-07-09" },
  { round: 611, examDate: "2027-07-18", scoreDate: "2027-07-23" },
  { round: 612, examDate: "2027-08-01", scoreDate: "2027-08-06" },
  {
    round: 613,
    examDate: "2027-08-15",
    scoreDate: "2027-08-20",
    note: "광복절과 겹침 · 다음날 2027-08-16 대체공휴일(광복절)",
  },
  { round: 614, examDate: "2027-08-29", scoreDate: "2027-09-03" },
  { round: 615, examDate: "2027-09-12", scoreDate: "2027-09-17" },
  { round: 616, examDate: "2027-09-26", scoreDate: "2027-10-01" },
  { round: 617, examDate: "2027-10-10", scoreDate: "2027-10-15" },
  { round: 618, examDate: "2027-10-24", scoreDate: "2027-10-29" },
  { round: 619, examDate: "2027-11-07", scoreDate: "2027-11-12" },
  { round: 620, examDate: "2027-11-21", scoreDate: "2027-11-26" },
  { round: 621, examDate: "2027-12-05", scoreDate: "2027-12-10" },
  { round: 622, examDate: "2027-12-19", scoreDate: "2027-12-24" },
];

export type Gtelp2027ExamDay = {
  round: number;
  /** 시험일 (일요일) */
  examDate: string;
  /** 시험일 다음날 (월요일) */
  nightOutDate: string;
  /** 월요일이 공휴일이면 야출을 건너뛴다 */
  nightOutSkipped: boolean;
  /** 건너뛴 이유 (공휴일명) */
  nightOutSkipReason?: string;
};

export type Gtelp2027ScoreDay = {
  round: number;
  scoreDate: string;
};

/** 시험일 목록 + 다음날 월요일 야출 자동 등록 여부 */
export function gtelp2027ExamDays(): Gtelp2027ExamDay[] {
  return GTELP_2027_ROUNDS.map((row) => {
    const nightOutDate = nextDateKey(row.examDate);
    const skipped = isKoreanHoliday(nightOutDate);
    return {
      round: row.round,
      examDate: row.examDate,
      nightOutDate,
      nightOutSkipped: skipped,
      nightOutSkipReason: skipped ? "공휴일" : undefined,
    };
  });
}

export function gtelp2027ScoreDays(): Gtelp2027ScoreDay[] {
  return GTELP_2027_ROUNDS.map((row) => ({
    round: row.round,
    scoreDate: row.scoreDate,
  }));
}

/** 시험일 근무(work_exam) 제목 — 예: "제598회 지텔프" */
export function gtelp2027ExamTitle(round: number): string {
  return `제${round}회 지텔프`;
}

/** 점수발표일 공지(other) 제목 — 예: "지텔프 점수발표 (제598회)" */
export function gtelp2027ScoreTitle(round: number): string {
  return `지텔프 점수발표 (제${round}회)`;
}

/** 일괄 등록 결과 요약 */
export type GtelpBulkSummary = {
  examCreated: number;
  examSkipped: number;
  nightOutCreated: number;
  nightOutSkipped: number;
  nightOutHolidaySkipped: number;
  nightOutHolidayDates: string[];
  scoreCreated: number;
  scoreSkipped: number;
  failures: string[];
};
