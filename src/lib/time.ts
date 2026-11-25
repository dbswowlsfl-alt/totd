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
