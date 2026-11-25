export const CLOCK_IN_MESSAGES = [
  "오늘도 화이팅!",
  "천천히, 하나씩 가보자.",
  "출근 완료! 오늘도 잘할 수 있어.",
  "시작이 반이야. 오늘도 파이팅!",
  "작은 진전도 대단한 하루야.",
  "오늘 할 일, 차근차근 해보자.",
  "신입도 성장 중! 오늘도 응원해.",
  "모르는 게 있어도 괜찮아. 배우면 돼.",
  "오늘 하루, 너라면 충분해.",
  "커피 한 모금하고 시작해볼까?",
];

export const CLOCK_OUT_MESSAGES = [
  "오늘도 고생했어!",
  "수고했어. 푹 쉬어!",
  "오늘 하루 정말 알차게 보냈네.",
  "퇴근이다! 잘했어.",
  "오늘의 너는 충분히 노력했어.",
  "고생 많았어. 내일도 화이팅!",
  "할 수 있는 만큼 했어. 그게 중요해.",
  "오늘도 한 걸음 성장했어!",
  "수고비는 치킨이다… 농담이고, 진짜 수고했어.",
  "이제 일은 내려놓고 쉬자.",
];

export function pickRandom(messages: string[]): string {
  return messages[Math.floor(Math.random() * messages.length)] ?? messages[0]!;
}
