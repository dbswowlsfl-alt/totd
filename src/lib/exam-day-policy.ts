import type { WorkForm } from "@/lib/types";

/**
 * 시험일 칩(work_exam) 뒤에 실제로 적용할 근무 형태.
 * 추후 일근 등으로 바꿀 때 이 값만 조정하면 스케줄·대체·야출 연동이 따라갑니다.
 */
export type ExamDayScheduleMode = "night_remote" | "day_remote";

export const EXAM_DAY_SCHEDULE_MODE: ExamDayScheduleMode = "night_remote";

export function isExamDayNightShift(): boolean {
  return EXAM_DAY_SCHEDULE_MODE === "night_remote";
}

export function examDayEffectiveWorkForm(): WorkForm {
  return EXAM_DAY_SCHEDULE_MODE;
}

export function countsAsNightShiftForm(form: WorkForm | null): boolean {
  if (!form) return false;
  if (form === "night_remote") return true;
  if (form === "exam_day" && isExamDayNightShift()) return true;
  return false;
}