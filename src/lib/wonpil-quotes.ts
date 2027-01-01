/**
 * 원필이 버블 응원 멘트 63개 (2026년 선별, 문구·이모지 원문 그대로).
 * - always: 항상
 * - friday: 금요일(KST)만
 * - winter: 겨울(12·1·2월, KST)만
 */
export type WonpilQuoteWhen = "always" | "friday" | "winter";

export type WonpilQuote = {
  num: number;
  text: string;
  when: WonpilQuoteWhen;
};

export const WONPIL_QUOTES: readonly WonpilQuote[] = [
  { num: 1, text: "마이데이가 좋아하면 다행이지 뭐ㅠㅠ", when: "always" },
  { num: 3, text: "진짜 웃음 나올 수 밖에 없게 하네", when: "always" },
  { num: 6, text: "나도 좋아 보고싶어", when: "always" },
  { num: 7, text: "이 세상 도통 모르겠지만 우린 그렇게 살아가고 있다! 앞으로도 우리 같이 잘 살아가보자!", when: "always" },
  { num: 10, text: "마이데이도 기적같은 존재들이야🍀", when: "always" },
  { num: 11, text: "내가 다 완벽하게 만들어줄테니까 걱정마 그냥 따라오기만 해", when: "always" },
  { num: 13, text: "우리 마이데이는 잘잤으면 좋겠다", when: "always" },
  { num: 15, text: "마이데이에게 내가 주는 사랑이 가장 작았으면 좋겠다", when: "always" },
  { num: 16, text: "아무리 생각해도 사랑이야 우리의 관계는", when: "always" },
  { num: 17, text: "늘 고마워 정말", when: "always" },
  { num: 18, text: "나 이제 어디 안갈거라고 했다.", when: "always" },
  { num: 19, text: "갈테야 갈테야 사랑병동으로 갈테야", when: "always" },
  { num: 20, text: "그냥 하면 돼 인생은 그냥 하는거야~", when: "always" },
  { num: 21, text: "나도 늘 보고싶어", when: "always" },
  { num: 22, text: "자❤️\n백만송이는 아니지만~🌹🫶", when: "always" },
  { num: 23, text: "우리 같이 행복하게 살아가자~?", when: "always" },
  { num: 24, text: "나 으뜸 원 도울 필 이잖아😉", when: "always" },
  { num: 25, text: "오늘 너무 늦게 잠들지 말고 푹 편히 자~?", when: "always" },
  { num: 26, text: "그럼 누구 만나러 가는데 아주 멋찌 게 하고 가야지😘", when: "always" },
  { num: 28, text: "난 하면 하지 마이데이만 좋아해준다면 다 해내. 뭘 못해.", when: "always" },
  { num: 29, text: "진짜 마이데이 목소리 예뻐 너무 예뻐", when: "always" },
  { num: 30, text: "다음에도 행복할 수 있게 잘 해볼게~?", when: "always" },
  { num: 31, text: "ㅋㅋㅋㅋㅋㅋ하뚜", when: "always" },
  { num: 32, text: "이번주도 월요일부터 금요일이 오기까지 고생 많았어🫳🫳\n모두 오늘 하루 마무리를 잘 했으면 좋겠다", when: "friday" },
  { num: 33, text: "잠들때만큼은 아무런 걱정없이", when: "always" },
  { num: 34, text: "저는 마이데이 사랑 받고 쑥쑥 자라납니다🥹", when: "always" },
  { num: 35, text: "시간이 지나도 이렇게 노래 같이 듣고 무대에서 같이 부르고 싶다", when: "always" },
  { num: 36, text: "우리의 계절은 영원히 흐를거야\n우리 그러자", when: "always" },
  { num: 38, text: "머릿속에서 긍정적으로 생각하고 계속 상상하고 열심히 무던히 묵묵히 하다보면 이뤄져", when: "always" },
  { num: 39, text: "오래 오래 함께 가자~?🥹❤️", when: "always" },
  { num: 40, text: "오늘 하루도 보내느라 고생 너무 너무 너무 많았어🥹🫳🫳", when: "always" },
  { num: 41, text: "사랑이 먼데 먼데🫶", when: "always" },
  { num: 42, text: "오늘도 나랑 이렇게 시간 보내줘서 고마워", when: "always" },
  { num: 45, text: "그냥 마이데이는 ❤️ 이거야.", when: "always" },
  { num: 46, text: "열씨미 해야지 그래야 마이데이에게 보답하지", when: "always" },
  { num: 48, text: "참 조금만 못봐도 이러냐..", when: "always" },
  { num: 52, text: "보고싶어서 왔지 그럼\n오랜만에 같이 노래 들을래~?", when: "always" },
  { num: 53, text: "널 좋아한다 말하고 집에 돌아가는 길에~❤️", when: "always" },
  { num: 54, text: "조금더 가까이 와봐❤️", when: "always" },
  { num: 57, text: "같이 걸어가고 싶어", when: "always" },
  { num: 58, text: "뭐 어떡해 날 이렇게 만든 사람들이 누군데ㅠㅠ\n나도 보고싶어", when: "always" },
  { num: 59, text: "우리 앞으로의 모든 날들도 함께하자~?🥹\n우리 같이 살아가자", when: "always" },
  { num: 60, text: "낭만은 마이데이랑 많이 만들어서 괜찮아", when: "always" },
  { num: 62, text: "난 우리 마데카솔있잖아😘", when: "always" },
  { num: 63, text: "같이 가줄래❤️\n귀여워라ㅠㅠ 같이 가줄래👉👈❤️", when: "always" },
  { num: 64, text: "대가는 없어 내가 보내는 이 사랑에 무럭 무럭 크거라🍀❤️🫶", when: "always" },
  { num: 65, text: "감기 조심해야지 맞아 이런 날씨에 감기 잘걸리니까\n감기 조심🫶", when: "winter" },
  { num: 66, text: "남은 하루 잘보내구 밥 잘챙겨먹어❤️", when: "always" },
  { num: 68, text: "오래 오래 노래하고 건반 쳐야지", when: "always" },
  { num: 69, text: "오래 오래 응원해줘 같이 가줘", when: "always" },
  { num: 71, text: "내 인생에 들어와줘서 고마워\n더 들어올래~?☺️", when: "always" },
  { num: 74, text: "난 내 시간을 마이데이랑 낭비하는게 좋아❤️", when: "always" },
  { num: 75, text: "우리 다 무탈했으면 해", when: "always" },
  { num: 76, text: "우린 특별하지\n그럼 우리같은 관계는 쉽지 않지 너무 특별하지", when: "always" },
  { num: 77, text: "오늘 하루도 고생 많았어 정말", when: "always" },
  { num: 80, text: "널 사랑한다~~❤️", when: "always" },
  { num: 81, text: "아프지 말고\n조금도 아프지마 알겠지~?", when: "always" },
  { num: 82, text: "우리 마이데이는 좋은 것만 보고 듣게 내가 항상 노력할거야", when: "always" },
  { num: 84, text: "그래 그럼 우리 서로 듬뿍 듬뿍 사랑 주자❤️🫶", when: "always" },
  { num: 85, text: "난 마이데이가 만들어준거잖아", when: "always" },
  { num: 86, text: "나도 보고싶어🥹", when: "always" },
  { num: 90, text: "마이데이 많이 좋아해요☺️\n마이데이 뿅😘", when: "always" },
  { num: 92, text: "손잡고 같이 걷자🫶", when: "always" },
];

export const WONPIL_BIRTHDAY_MESSAGE =
  "🍀 오늘은 원필이 생일이에요! 4월 28일, 좋은 하루 보내세요!";

const KST_TIME_ZONE = "Asia/Seoul";

export type SeoulDateParts = {
  year: number;
  month: number;
  day: number;
  /** 0 = 일요일 … 6 = 토요일 */
  weekday: number;
};

/** KST(Asia/Seoul) 기준 연·월·일·요일 */
export function getSeoulDateParts(now: Date = new Date()): SeoulDateParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: KST_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  let year = 0;
  let month = 0;
  let day = 0;
  for (const part of parts) {
    if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
  }
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, weekday };
}

/** 4월 28일(원필이 생일, KST)에만 true */
export function isWonpilBirthday(now: Date = new Date()): boolean {
  const { month, day } = getSeoulDateParts(now);
  return month === 4 && day === 28;
}

export type PickWonpilQuoteOptions = {
  now?: Date;
  exclude?: string | null;
};

/** KST 기준 요일·계절 규칙을 반영해 멘트 하나를 고른다. exclude 문구는 가능하면 피한다. */
export function pickWonpilQuote(
  options: PickWonpilQuoteOptions = {},
): string {
  const { now = new Date(), exclude = null } = options;
  const { month, weekday } = getSeoulDateParts(now);
  const isFriday = weekday === 5;
  const isWinter = month === 12 || month === 1 || month === 2;

  let pool = WONPIL_QUOTES.filter(
    (q) =>
      q.when === "always" ||
      (q.when === "friday" && isFriday) ||
      (q.when === "winter" && isWinter),
  );
  if (pool.length === 0) pool = WONPIL_QUOTES.slice();
  if (exclude && pool.length > 1) {
    const withoutExcluded = pool.filter((q) => q.text !== exclude);
    if (withoutExcluded.length > 0) pool = withoutExcluded;
  }
  return pool[Math.floor(Math.random() * pool.length)]?.text ?? WONPIL_QUOTES[0]!.text;
}
