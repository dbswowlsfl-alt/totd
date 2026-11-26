/** 오늘 배운 글을 Tips용 짧은 키워드로 다듬기 */

const FILLER =
  /^(오늘|방금|근데|그래서|아|음|그냥|사실|약간|좀|되게|정말|진짜)\s+/;

function localPolish(body: string): string {
  let text = body.replace(/\s+/g, " ").trim();
  if (!text) return "";

  // 첫 문장/절만
  text = text.split(/[.。!！?？\n·•]/)[0]?.trim() ?? text;

  // 앞꼬리 제거
  for (let i = 0; i < 3; i++) {
    const next = text.replace(FILLER, "").trim();
    if (next === text) break;
    text = next;
  }

  text = text
    .replace(/^(나는|제가|우리가)\s+/, "")
    .replace(
      /(을|를)?\s*(배웠다|배움|알게\s*됐(다|어요)|알게\s*되었다|알았다|알았어요|깨달았다|깨달았어요)\.?$/u,
      "",
    )
    .replace(/입니다\.?$/u, "")
    .replace(/이에요\.?$/u, "")
    .replace(/예요\.?$/u, "")
    .trim();

  if (!text) text = body.replace(/\s+/g, " ").trim();

  // 핵심 단어 느낌으로 더 짧게
  if (text.length > 14) {
    const cut = text.slice(0, 14);
    const space = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("/"));
    text = (space > 5 ? cut.slice(0, space) : cut).trim();
  }

  return text;
}

export async function polishTip(body: string): Promise<string> {
  const cleaned = body.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return localPolish(cleaned);
}
