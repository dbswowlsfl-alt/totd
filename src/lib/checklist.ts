/** 날짜별 "오늘의 점검" — 템플릿에서 하루치로 활성화한 항목 (완료 상태는 routine_checks에 저장) */

export const CHECKLIST_CHECK_PREFIX = "check:";

export function checklistCheckKey(itemId: string): string {
  return `${CHECKLIST_CHECK_PREFIX}${itemId}`;
}

export const DEFAULT_CHECKLIST_TEMPLATES: Array<{
  label: string;
  startTime: string;
  endTime: string;
}> = [
  { label: "출근 업무보고", startTime: "", endTime: "" },
  { label: "퇴근 업무보고", startTime: "", endTime: "" },
  { label: "피드백 진행", startTime: "", endTime: "" },
  { label: "채널 관리", startTime: "", endTime: "" },
  { label: "오픈카톡 발송", startTime: "10:00", endTime: "11:00" },
];

export function formatChecklistTime(startTime: string, endTime: string): string {
  if (!startTime) return "";
  return endTime ? `${startTime}~${endTime}` : startTime;
}
