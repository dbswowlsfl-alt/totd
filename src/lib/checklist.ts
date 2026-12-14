/** 자주 하는 일 버블 기본값 및 시간 포맷 유틸 */

export const CHECKLIST_CHECK_PREFIX = "check:";

export function checklistCheckKey(itemId: string): string {
  return `${CHECKLIST_CHECK_PREFIX}${itemId}`;
}

/** 출근하는 날 자동 등록 */
export const AUTO_TASK_OPTALK_TITLE = "오픈카톡 문안 발송";
/** 설정 주간 등록 채널관리와 같은 제목 */
export const AUTO_TASK_CHANNEL_TITLE = "채널관리";
/** 채널관리 있는 날 자동 등록 */
export const AUTO_TASK_FEEDBACK_TITLE = "채널관리 피드백";

/** @deprecated 옵카/피드백/채널관리는 자동 등록 — 커스텀 버블만 설정에서 추가 */
export const DEFAULT_CHECKLIST_TEMPLATES: Array<{
  label: string;
  taskTitle: string;
  askTime: boolean;
  startTime: string;
  endTime: string;
}> = [];

export function formatChecklistTime(startTime: string, endTime: string): string {
  if (!startTime) return "";
  return endTime ? `${startTime}~${endTime}` : startTime;
}
