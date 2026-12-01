/** 자주 하는 일 버블 기본값 및 시간 포맷 유틸 */

export const CHECKLIST_CHECK_PREFIX = "check:";

export function checklistCheckKey(itemId: string): string {
  return `${CHECKLIST_CHECK_PREFIX}${itemId}`;
}

export const DEFAULT_CHECKLIST_TEMPLATES: Array<{
  label: string;
  taskTitle: string;
  askTime: boolean;
  startTime: string;
  endTime: string;
}> = [
  {
    label: "옵카",
    taskTitle: "오픈카톡 문안 발송",
    askTime: false,
    startTime: "",
    endTime: "",
  },
  {
    label: "피드백",
    taskTitle: "채널관리 피드백",
    askTime: false,
    startTime: "",
    endTime: "",
  },
  {
    label: "채널관리",
    taskTitle: "채널관리",
    askTime: true,
    startTime: "",
    endTime: "",
  },
];

export function formatChecklistTime(startTime: string, endTime: string): string {
  if (!startTime) return "";
  return endTime ? `${startTime}~${endTime}` : startTime;
}
