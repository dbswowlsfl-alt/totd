/** 사진 + 캡션. 사람 → 얘보고힘내세요누나.. / 그 외 → 아좌잣!!!!!! */
export type Cheer = {
  id: string;
  src: string | null;
  kind: "person" | "other";
  caption: string;
};

export const CHEERS: Cheer[] = [
  { id: "01", src: "/cheers/01.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "02", src: "/cheers/02.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "03", src: "/cheers/03.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "04", src: "/cheers/04.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "05", src: "/cheers/05.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "06", src: "/cheers/06.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "07", src: "/cheers/07.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "08", src: "/cheers/08.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "09", src: "/cheers/09.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "10", src: "/cheers/10.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "11", src: "/cheers/11.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "12", src: "/cheers/12.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "13", src: "/cheers/13.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "14", src: "/cheers/14.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "15", src: "/cheers/15.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "16", src: "/cheers/16.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "17", src: "/cheers/17.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "18", src: "/cheers/18.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "19", src: "/cheers/19.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "20", src: "/cheers/20.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "21", src: "/cheers/21.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "22", src: "/cheers/22.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "23", src: "/cheers/23.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "24", src: "/cheers/24.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "25", src: "/cheers/25.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "26", src: "/cheers/26.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "27", src: "/cheers/27.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "28", src: "/cheers/28.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "29", src: "/cheers/29.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "30", src: "/cheers/30.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "31", src: "/cheers/31.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "32", src: "/cheers/32.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "33", src: "/cheers/33.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "34", src: "/cheers/34.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "35", src: "/cheers/35.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "36", src: "/cheers/36.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "37", src: "/cheers/37.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "38", src: "/cheers/38.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "39", src: "/cheers/39.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "40", src: "/cheers/40.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "41", src: "/cheers/41.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "42", src: "/cheers/42.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "43", src: "/cheers/43.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "44", src: "/cheers/44.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "45", src: "/cheers/45.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "46", src: "/cheers/46.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "47", src: "/cheers/47.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "48", src: "/cheers/48.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "49", src: "/cheers/49.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "50", src: "/cheers/50.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "51", src: "/cheers/51.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "52", src: "/cheers/52.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "53", src: "/cheers/53.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "54", src: "/cheers/54.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "55", src: "/cheers/55.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "56", src: "/cheers/56.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "57", src: "/cheers/57.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "58", src: "/cheers/58.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "59", src: "/cheers/59.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "60", src: "/cheers/60.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "61", src: "/cheers/61.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "62", src: "/cheers/62.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "63", src: "/cheers/63.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "64", src: "/cheers/64.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "65", src: "/cheers/65.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "66", src: "/cheers/66.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "67", src: "/cheers/67.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "68", src: "/cheers/68.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "69", src: "/cheers/69.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "70", src: "/cheers/70.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "71", src: "/cheers/71.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "72", src: "/cheers/72.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "73", src: "/cheers/73.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "74", src: "/cheers/74.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "75", src: "/cheers/75.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "76", src: "/cheers/76.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "77", src: "/cheers/77.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "78", src: "/cheers/78.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "79", src: "/cheers/79.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "80", src: "/cheers/80.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "81", src: "/cheers/81.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "82", src: "/cheers/82.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
  { id: "83", src: "/cheers/83.jpg", kind: "other", caption: "아좌잣!!!!!!" },
  { id: "84", src: "/cheers/84.jpg", kind: "person", caption: "얘보고힘내세요누나.." },
];

/** 기본 번들만. 설정 라이브러리는 pickFromLibrary 사용 */
export function pickCheer(excludeId?: string | null): Cheer {
  let pool = CHEERS;
  if (excludeId && pool.length > 1) {
    pool = pool.filter((c) => c.id !== excludeId);
  }
  return pool[Math.floor(Math.random() * pool.length)] ?? CHEERS[0]!;
}

