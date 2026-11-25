/** 사진 + 캡션. src는 public/cheers/ 아래 파일. null이면 자리만 비움. */
export type Cheer = {
  id: string;
  /** e.g. "/cheers/01.jpg" — 사진 오면 채움 */
  src: string | null;
  caption: string;
};

export const CHEERS: Cheer[] = [
  { id: "01", src: null, caption: "얘가 힘내래요" },
  { id: "02", src: null, caption: "얘가 눈 크게 뜨래요" },
  { id: "03", src: null, caption: "얘가 잠깐 쉬래요" },
  { id: "04", src: null, caption: "얘가 물 마시래요" },
  { id: "05", src: null, caption: "얘가 잘하고 있대요" },
  { id: "06", src: null, caption: "얘가 깊게 숨 쉬래요" },
  { id: "07", src: null, caption: "얘가 고개 들어래요" },
  { id: "08", src: null, caption: "얘가 오늘도 괜찮대요" },
  { id: "09", src: null, caption: "얘가 천천히 가래요" },
  { id: "10", src: null, caption: "얘가 어깨 힘 풀래요" },
  { id: "11", src: null, caption: "얘가 한 모금 더래요" },
  { id: "12", src: null, caption: "얘가 웃으래요" },
  { id: "13", src: null, caption: "얘가 걱정 내려놓래요" },
  { id: "14", src: null, caption: "얘가 지금 여기 있으래요" },
  { id: "15", src: null, caption: "얘가 발 톡톡 치래요" },
  { id: "16", src: null, caption: "얘가 창밖 한 번 보래요" },
  { id: "17", src: null, caption: "얘가 할 수 있대요" },
  { id: "18", src: null, caption: "얘가 잠깐 눈 감으래요" },
  { id: "19", src: null, caption: "얘가 스트레칭하래요" },
  { id: "20", src: null, caption: "얘가 나를 믿으래요" },
  { id: "21", src: null, caption: "얘가 오늘 충분하대요" },
  { id: "22", src: null, caption: "얘가 손 따뜻하게 하래요" },
  { id: "23", src: null, caption: "얘가 한 줄만 더래요" },
  { id: "24", src: null, caption: "얘가 일어나 보래요" },
  { id: "25", src: null, caption: "얘가 나를 응원해요" },
  { id: "26", src: null, caption: "얘가 밥은 먹었냐고 해요" },
  { id: "27", src: null, caption: "얘가 조금 더 힘내래요" },
  { id: "28", src: null, caption: "얘가 귀엽게 째려봐요" },
  { id: "29", src: null, caption: "얘가 같이 있대요" },
  { id: "30", src: null, caption: "얘가 파이팅이래요" },
];

export function pickCheer(excludeId?: string | null): Cheer {
  const pool =
    excludeId && CHEERS.length > 1
      ? CHEERS.filter((c) => c.id !== excludeId)
      : CHEERS;
  return pool[Math.floor(Math.random() * pool.length)] ?? CHEERS[0]!;
}
