import type { ExamTaskTemplateDto } from "@/lib/client-api";

export type TemplateSetupStatus = {
  hasSteps: boolean;
  hasDay: boolean;
  complete: boolean;
  needsSetup: boolean;
};

export function templateSetupStatus(
  t: ExamTaskTemplateDto,
): TemplateSetupStatus {
  const hasSteps = (t.stepChipIds?.length ?? 0) > 0;
  const hasDay = t.daysBeforeExam != null;
  return {
    hasSteps,
    hasDay,
    complete: hasSteps && hasDay,
    needsSetup: !hasSteps || !hasDay,
  };
}

export function sortTemplatesForSetup(
  templates: ExamTaskTemplateDto[],
): ExamTaskTemplateDto[] {
  return [...templates].sort((a, b) => {
    const sa = templateSetupStatus(a);
    const sb = templateSetupStatus(b);
    if (sa.needsSetup !== sb.needsSetup) return sa.needsSetup ? -1 : 1;
    return a.title.localeCompare(b.title, "ko");
  });
}

export function countNeedsSetup(templates: ExamTaskTemplateDto[]): number {
  return templates.filter((t) => templateSetupStatus(t).needsSetup).length;
}

/** 요일(시험 기준 D-day) 배정이 아직 없음 */
export function needsDayAssignment(t: ExamTaskTemplateDto): boolean {
  return t.daysBeforeExam == null;
}

export function countWithoutDayAssignment(
  templates: ExamTaskTemplateDto[],
): number {
  return templates.filter(needsDayAssignment).length;
}

export function formatDaysBeforeLabel(daysBefore: number): string {
  if (daysBefore === 0) return "D-Day";
  if (daysBefore > 0) return `D-${daysBefore}`;
  return `D+${Math.abs(daysBefore)}`;
}