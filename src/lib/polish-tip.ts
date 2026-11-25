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

  // 너무 길면 잘라서 키워드 느낌
  if (text.length > 24) {
    const cut = text.slice(0, 24);
    const space = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("/"));
    text = (space > 10 ? cut.slice(0, space) : cut).trim() + "…";
  }

  return text;
}

async function openAiPolish(body: string): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        max_tokens: 40,
        messages: [
          {
            role: "system",
            content:
              "사용자의 '오늘 배운 것'을 짧은 한국어 Tip 키워드로 다듬어. 명사구 또는 짧은 핵심 한 줄. 18자 이내. 따옴표·번호·설명 없이 tip만 출력.",
          },
          { role: "user", content: body },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const tip = data.choices?.[0]?.message?.content?.trim() ?? "";
    return tip ? tip.replace(/^["'「『]|["'」』]$/g, "").slice(0, 40) : null;
  } catch {
    return null;
  }
}

export async function polishTip(body: string): Promise<string> {
  const cleaned = body.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const ai = await openAiPolish(cleaned);
  return ai || localPolish(cleaned);
}
