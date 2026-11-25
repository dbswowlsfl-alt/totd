/** 퇴근 한마디 (사진 캡션과 별개) */
export const CLOCK_OUT_MESSAGES = [
  "오늘도 여기까지.",
  "문 닫고 사람 모드 끔.",
  "이불 스테이로 이동.",
  "남긴 일은 내일로.",
  "수고. 이제 꺼도 됨.",
  "발걸음이 제일 가벼운 시간.",
  "알림은 내일의 적.",
  "저장 안 하고 하루 종료.",
];

/** @deprecated 사진+캡션으로 대체. clock_in_message 호환용 */
export const CLOCK_IN_MESSAGES = CLOCK_OUT_MESSAGES;

export function pickRandom(messages: string[]): string {
  return messages[Math.floor(Math.random() * messages.length)] ?? messages[0]!;
}
