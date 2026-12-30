import {
  examPrepDateRange,
  isDateInExamPrepWindow,
} from "@/lib/exam-prep-dates";

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + delta));
  return dt.toISOString().slice(0, 10);
}

export type ExamOccurrenceProgram = {
  anchorDate: string;
  intervalWeeks: number;
};

export function listExamOccurrences(
  program: ExamOccurrenceProgram,
  from: string,
  to: string,
  limit = 24,
): string[] {
  const step = Math.max(1, program.intervalWeeks) * 7;
  let cursor = program.anchorDate;
  const out: string[] = [];
  while (cursor < from && out.length < 200) {
    cursor = addDays(cursor, step);
  }
  while (cursor <= to && out.length < limit) {
    if (cursor >= from) out.push(cursor);
    cursor = addDays(cursor, step);
  }
  return out;
}

/** 시험 탭 — prep 창이 아직 안 끝난 회차 + 앞으로 올 회차 */
export function listExamOccurrencesForPanel(
  program: ExamOccurrenceProgram,
  today: string,
  horizon: string,
  limit = 16,
): string[] {
  const lookbackStart = addDays(today, -21);
  const candidates = listExamOccurrences(
    program,
    lookbackStart,
    horizon,
    Math.max(limit, 24),
  );
  const kept = candidates.filter((occ) => {
    const { end } = examPrepDateRange(occ);
    return today <= end;
  });
  const future = listExamOccurrences(program, today, horizon, limit);
  const merged = [...new Set([...kept, ...future])].sort();
  return merged.slice(-limit);
}

/** 아직 마무리할 업무가 있는 회차(시험 직후 등)를 먼저 선택 */
export function pickDefaultExamOccurrence(
  dates: string[],
  today: string,
): string | null {
  if (dates.length === 0) return null;
  const inWindow = dates.filter((d) => isDateInExamPrepWindow(d, today));
  if (inWindow.length > 0) {
    const withOpenPost = inWindow.filter((d) => d <= today);
    if (withOpenPost.length > 0) {
      return withOpenPost[withOpenPost.length - 1]!;
    }
    return inWindow[0]!;
  }
  const upcoming = dates.filter((d) => d >= today);
  if (upcoming.length > 0) return upcoming[0]!;
  return dates[dates.length - 1]!;
}