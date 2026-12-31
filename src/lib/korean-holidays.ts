/**
 * 대한민국 공휴일 조회 — 우주항공청 2027년 월력요항 기준.
 * 2027년 공휴일 24일(대체공휴일 7일 포함) + 연말 경계용 2026-12-25 성탄절.
 * DB 마이그레이션 없이 날짜 문자열(YYYY-MM-DD)로만 조회한다.
 */

export type KoreanHoliday = {
  /** YYYY-MM-DD */
  date: string;
  name: string;
};

export const KOREAN_HOLIDAYS: readonly KoreanHoliday[] = [
  { date: "2026-12-25", name: "성탄절" },
  // 2027 — 24일
  { date: "2027-01-01", name: "신정" },
  { date: "2027-02-06", name: "설날 연휴" },
  { date: "2027-02-07", name: "설날" },
  { date: "2027-02-08", name: "설날 연휴" },
  { date: "2027-02-09", name: "대체공휴일(설날)" },
  { date: "2027-03-01", name: "3·1절" },
  { date: "2027-05-01", name: "노동절" },
  { date: "2027-05-03", name: "대체공휴일(노동절)" },
  { date: "2027-05-05", name: "어린이날" },
  { date: "2027-05-13", name: "부처님오신날" },
  { date: "2027-06-06", name: "현충일" },
  { date: "2027-07-17", name: "제헌절" },
  { date: "2027-07-19", name: "대체공휴일(제헌절)" },
  { date: "2027-08-15", name: "광복절" },
  { date: "2027-08-16", name: "대체공휴일(광복절)" },
  { date: "2027-09-14", name: "추석 연휴" },
  { date: "2027-09-15", name: "추석" },
  { date: "2027-09-16", name: "추석 연휴" },
  { date: "2027-10-03", name: "개천절" },
  { date: "2027-10-04", name: "대체공휴일(개천절)" },
  { date: "2027-10-09", name: "한글날" },
  { date: "2027-10-11", name: "대체공휴일(한글날)" },
  { date: "2027-12-25", name: "성탄절" },
  { date: "2027-12-27", name: "대체공휴일(성탄절)" },
];

const HOLIDAY_BY_DATE: ReadonlyMap<string, KoreanHoliday> = new Map(
  KOREAN_HOLIDAYS.map((holiday) => [holiday.date, holiday]),
);

/** YYYY-MM-DD 날짜의 공휴일 정보 (없으면 null) */
export function getKoreanHoliday(date: string): KoreanHoliday | null {
  return HOLIDAY_BY_DATE.get(date) ?? null;
}

/** YYYY-MM-DD 날짜가 대한민국 공휴일인지 */
export function isKoreanHoliday(date: string): boolean {
  return HOLIDAY_BY_DATE.has(date);
}

/** 해당 연도의 공휴일 목록 (날짜 오름차순) */
export function listKoreanHolidays(year: number): KoreanHoliday[] {
  const prefix = `${year}-`;
  return KOREAN_HOLIDAYS.filter((holiday) => holiday.date.startsWith(prefix));
}

/**
 * 공휴일 날짜 집합 — 사용자가 달력에 직접 넣은 `holiday` 이벤트와
 * 공식 대한민국 공휴일을 합친다 (수동 공휴일 입력 없이도 규정 판정 가능).
 */
export function collectPublicHolidayDates(
  events: readonly { date: string; kind: string }[],
): Set<string> {
  const dates = new Set<string>();
  for (const event of events) {
    if (event.kind === "holiday") dates.add(event.date);
  }
  for (const holiday of KOREAN_HOLIDAYS) dates.add(holiday.date);
  return dates;
}
