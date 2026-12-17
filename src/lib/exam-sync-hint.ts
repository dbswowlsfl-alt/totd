const PREFIX = "totd.examSync.";

export function markExamOccurrenceSynced(
  programId: string,
  occurrence: string,
): void {
  if (typeof localStorage === "undefined") return;
  const key = `${PREFIX}${programId}.${occurrence}`;
  localStorage.setItem(key, new Date().toISOString());
}

export function examSyncHintLabel(
  programId: string,
  occurrence: string,
): string {
  if (typeof localStorage === "undefined") return "마지막 반영: 없음";
  const raw = localStorage.getItem(`${PREFIX}${programId}.${occurrence}`);
  if (!raw) return "마지막 반영: 없음";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "마지막 반영: 없음";
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  if (sameDay) return "마지막 반영: 오늘";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `마지막 반영: ${mm}/${dd}`;
}