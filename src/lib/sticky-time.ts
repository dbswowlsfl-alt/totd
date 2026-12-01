/**
 * 메모 한 줄에서 한국어 업무 시간 표현을 추출한다.
 * - "팀장님 1:30 자리로" -> startTime: "13:30" (오전/오후 없는 1~7시는 오후로 보정)
 * - "오전 10시 회의" -> startTime: "10:00"
 * - "오후 2시 반 미팅" -> startTime: "14:30"
 * - "14:00~15:30 채널관리" -> startTime: "14:00", endTime: "15:30"
 */

function toTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizeHour(
  hour: number,
  meridiem?: string | null,
  fallbackMeridiem?: string | null,
): number | null {
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  const mer = (meridiem || fallbackMeridiem || "").trim().toLowerCase();
  if (mer === "오후" || mer === "pm" || mer === "저녁" || mer === "밤") {
    if (hour >= 1 && hour <= 11) return hour + 12;
    return hour;
  }
  if (mer === "오전" || mer === "am" || mer === "아침") {
    if (hour === 12) return 0;
    return hour;
  }
  // 오전/오후 명시가 없는 1~7시는 업무 시간대 특성상 오후(13~19시)로 보정
  if (hour >= 1 && hour <= 7) return hour + 12;
  return hour;
}

function parseSingleTime(
  hourRaw: string,
  minRaw: string | undefined,
  halfRaw: string | undefined,
  meridiem?: string | null,
  fallbackMeridiem?: string | null,
): string {
  const h = Number(hourRaw);
  const m = halfRaw ? 30 : minRaw ? Number(minRaw) : 0;
  if (!Number.isFinite(m) || m < 0 || m > 59) return "";
  const hh = normalizeHour(h, meridiem, fallbackMeridiem);
  if (hh === null) return "";
  return `${toTwo(hh)}:${toTwo(m)}`;
}

export type ParsedMemoTask = {
  title: string;
  startTime: string;
  endTime: string;
};

export function parseMemoLineForTask(rawLine: string): ParsedMemoTask {
  const title = rawLine.trim();
  if (!title) return { title: "", startTime: "", endTime: "" };

  // 1) 시간 범위: 예) "14:00~15:30", "1:30-2:30", "오후 2시~3시 반"
  const rangeColon = title.match(
    /(오전|오후|am|pm)?\s*(\d{1,2}):(\d{2})\s*[~\-–]\s*(오전|오후|am|pm)?\s*(\d{1,2}):(\d{2})/i,
  );
  if (rangeColon) {
    const startTime = parseSingleTime(
      rangeColon[2],
      rangeColon[3],
      undefined,
      rangeColon[1],
    );
    const endTime = parseSingleTime(
      rangeColon[5],
      rangeColon[6],
      undefined,
      rangeColon[4],
      rangeColon[1],
    );
    return { title, startTime, endTime };
  }

  const rangeKorean = title.match(
    /(오전|오후)?\s*(\d{1,2})시(?:\s*(\d{1,2})분|\s*(반))?\s*[~\-–]\s*(오전|오후)?\s*(\d{1,2})시(?:\s*(\d{1,2})분|\s*(반))?/,
  );
  if (rangeKorean) {
    const startTime = parseSingleTime(
      rangeKorean[2],
      rangeKorean[3],
      rangeKorean[4],
      rangeKorean[1],
    );
    const endTime = parseSingleTime(
      rangeKorean[6],
      rangeKorean[7],
      rangeKorean[8],
      rangeKorean[5],
      rangeKorean[1],
    );
    return { title, startTime, endTime };
  }

  // 2) 단일 시각: "1:30", "13:30", "오후 1:30"
  const singleColon = title.match(/(오전|오후|am|pm)?\s*(\d{1,2}):(\d{2})/i);
  if (singleColon) {
    const startTime = parseSingleTime(
      singleColon[2],
      singleColon[3],
      undefined,
      singleColon[1],
    );
    return { title, startTime, endTime: "" };
  }

  // 3) 단일 한글 시각: "오전 10시", "2시 30분", "1시 반"
  const singleKorean = title.match(
    /(오전|오후)?\s*(\d{1,2})시(?:\s*(\d{1,2})분|\s*(반))?/,
  );
  if (singleKorean) {
    const startTime = parseSingleTime(
      singleKorean[2],
      singleKorean[3],
      singleKorean[4],
      singleKorean[1],
    );
    return { title, startTime, endTime: "" };
  }

  return { title, startTime: "", endTime: "" };
}
