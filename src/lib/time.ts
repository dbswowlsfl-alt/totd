const KST = "Asia/Seoul";

export function todayKeyKst(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: KST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatKoreanDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!, 12));
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(utc);
}

/** 좁은 헤더용: 12.14 (월) */
export function formatKoreanDateShort(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d!, 12));
  const weekday = new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    weekday: "short",
  }).format(utc);
  return `${m}.${String(d).padStart(2, "0")} (${weekday})`;
}

export function formatKstDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZoneName: "short",
  }).format(new Date(iso));
}

export function formatKstClock(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

/** 지금 시각 KST HH:mm:ss */
export function formatNowKstHms(date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KST,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

/** HH:mm 문자열만 포맷 (타임존 변환 없음) */
export function formatHm(hm: string | null | undefined): string {
  if (!hm) return "";
  const match = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!match) return hm;
  const h = Number(match[1]);
  const m = match[2];
  if (!Number.isFinite(h) || h < 0 || h > 23) return hm;
  return `${String(h).padStart(2, "0")}:${m}`;
}

export function monthRangeKeys(year: number, monthIndex: number): string[] {
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => {
    const d = String(i + 1).padStart(2, "0");
    const m = String(monthIndex + 1).padStart(2, "0");
    return `${year}-${m}-${d}`;
  });
}

export function buildClockOutSummary(
  tasks: { title: string; status: string }[],
): string {
  const done = tasks.filter((t) => t.status === "done").map((t) => t.title);
  const doing = tasks.filter((t) => t.status === "doing").map((t) => t.title);
  const todo = tasks.filter((t) => t.status === "todo").map((t) => t.title);

  const parts: string[] = [];
  if (done.length > 0) {
    parts.push(`오늘은 ${done.join(", ")}을(를) 했어요.`);
  } else {
    parts.push("오늘은 완료한 일이 아직 없어요.");
  }
  if (doing.length > 0) {
    parts.push(`진행 중: ${doing.join(", ")}`);
  }
  if (todo.length > 0) {
    parts.push(`남겨둔 일: ${todo.join(", ")}`);
  }
  return parts.join(" ");
}
