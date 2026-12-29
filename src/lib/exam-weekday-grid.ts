import { listExamPrepDates, type ExamPrepDay } from "@/lib/exam-prep-dates";
import { scoreReleaseDateKey } from "@/lib/exam-score-release";
import type { Task } from "@/lib/types";

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금"] as const;

export type ExamWeekdayCell = {
  day: ExamPrepDay | null;
  tasks: Task[];
  isScoreRelease: boolean;
};

export type ExamWeekdayRow = {
  weekIndex: 1 | 2 | 3;
  rowLabel: string;
  cells: ExamWeekdayCell[];
};

export function buildExamWeekdayRows(
  occurrenceDate: string,
  tasks: Task[],
): ExamWeekdayRow[] {
  const scoreKey = scoreReleaseDateKey(occurrenceDate);
  const byDate = new Map<string, Task[]>();
  for (const t of tasks) {
    const d = t.day;
    if (!d) continue;
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d)!.push(t);
  }

  const rowLabels: Record<1 | 2 | 3, string> = {
    1: "시험 전 1주차",
    2: "시험 D-7 주",
    3: "시험 후 · 성적발표 주",
  };

  return ([1, 2, 3] as const).map((weekIndex) => {
    const weekDays = listExamPrepDates(occurrenceDate).filter(
      (d) => d.weekIndex === weekIndex && d.isoWeekday <= 5,
    );
    const byWd = new Map<number, ExamPrepDay>();
    for (const d of weekDays) byWd.set(d.isoWeekday, d);

    const cells: ExamWeekdayCell[] = WEEKDAY_LABELS.map((_, i) => {
      const iso = i + 1;
      const day = byWd.get(iso) ?? null;
      const dateKey = day?.dateKey;
      const cellTasks = dateKey ? (byDate.get(dateKey) ?? []) : [];
      return {
        day,
        tasks: cellTasks,
        isScoreRelease: Boolean(dateKey && scoreKey && dateKey === scoreKey),
      };
    });

    return { weekIndex, rowLabel: rowLabels[weekIndex], cells };
  });
}