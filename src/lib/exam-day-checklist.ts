export type ExamDayChecklistItem = {
  id: string;
  label: string;
};

export function normalizeExamDayChecklist(raw: unknown): ExamDayChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ExamDayChecklistItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const label = String((row as { label?: string }).label ?? "").trim();
    if (!label) continue;
    const id =
      typeof (row as { id?: string }).id === "string" &&
      (row as { id: string }).id
        ? (row as { id: string }).id
        : crypto.randomUUID();
    out.push({ id, label: label.slice(0, 500) });
  }
  return out.slice(0, 200);
}

/** xlsx/txt에서 한 줄당 한 항목 추출 (표의 긴 셀은 줄바꿈으로 분리) */
export function parseChecklistText(text: string): ExamDayChecklistItem[] {
  const lines = text
    .split(/\r?\n/)
    .flatMap((line) => line.split(/\u2028/))
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^월|화|수|목|금|시험일/.test(s));
  return lines.map((label) => ({ id: crypto.randomUUID(), label }));
}

/** G-TELP 등 .xlsx 체크리스트 — 시트의 비어 있지 않은 셀을 한 줄씩 항목으로 */
export async function parseChecklistXlsx(
  buffer: ArrayBuffer,
): Promise<ExamDayChecklistItem[]> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buffer, { type: "array" });
  const chunks: string[] = [];
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
    }) as unknown[][];
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        const s = String(cell ?? "").trim();
        if (s) chunks.push(s);
      }
    }
  }
  return parseChecklistText(chunks.join("\n"));
}