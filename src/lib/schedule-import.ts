import { APPLICANT_NAME } from "@/lib/leave-forms";
import type { CalendarEventKind, LeaveSlot } from "@/lib/types";

export type ScheduleImportEntry = {
  date: string;
  kind: CalendarEventKind;
  leaveSlot: LeaveSlot | null;
  title: string;
  raw: string;
};

export type ScheduleImportResult = {
  year: number;
  month: number;
  person: string;
  entries: ScheduleImportEntry[];
  warnings: string[];
  usedAi: boolean;
};

type VisionRow = {
  day?: number;
  category?: string;
  slot?: string | null;
  note?: string;
  names?: string[];
};

type VisionPayload = {
  year?: number;
  month?: number;
  rows?: VisionRow[];
  notes?: { day?: number; label?: string }[];
};

const CATEGORY_MAP: Record<string, CalendarEventKind> = {
  평일야근: "work_night",
  야근: "work_night",
  일근: "work_day",
  야출: "work_night_out",
  대체휴무: "substitute_holiday",
  대체반차: "substitute_half",
  대체반반차: "substitute_quarter",
  연차: "annual_leave",
  반차: "half_day",
  반반차: "quarter_day",
  휴무: "holiday",
};

function normalizeCategory(raw: string): string {
  return raw.replace(/\s+/g, "").replace(/\//g, "");
}

function parseSlot(raw: string | null | undefined, nameBlob: string): LeaveSlot | null {
  const t = `${raw ?? ""} ${nameBlob}`;
  if (/오전/.test(t) && !/오후/.test(t)) return "am";
  if (/오후/.test(t) && !/오전/.test(t)) return "pm";
  return null;
}

function normalizePersonToken(raw: string): string {
  return raw
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, "")
    .replace(/[·・･]/g, "")
    .trim();
}

function nameMatches(names: string[], person: string): boolean {
  const target = normalizePersonToken(person);
  if (!target) return false;
  return names.some((n) => {
    const cleaned = normalizePersonToken(n);
    if (!cleaned) return false;
    return (
      cleaned === target ||
      cleaned.includes(target) ||
      target.includes(cleaned)
    );
  });
}

function mapKind(
  category: string,
  slot: LeaveSlot | null,
): { kind: CalendarEventKind; leaveSlot: LeaveSlot | null } {
  const key = normalizeCategory(category);
  // "연차/반차/반반차" 같이 묶인 칸은 note/slot으로 세분
  if (key.includes("연차") && key.includes("반차")) {
    if (slot) return { kind: "half_day", leaveSlot: slot };
    return { kind: "annual_leave", leaveSlot: null };
  }
  for (const [k, kind] of Object.entries(CATEGORY_MAP)) {
    if (key.includes(k)) {
      if (kind === "substitute_holiday" && slot) {
        return { kind: "substitute_half", leaveSlot: slot };
      }
      if ((kind === "half_day" || kind === "quarter_day") && !slot) {
        return { kind, leaveSlot: null };
      }
      return {
        kind,
        leaveSlot:
          kind === "half_day" ||
          kind === "quarter_day" ||
          kind === "substitute_half" ||
          kind === "substitute_quarter"
            ? slot
            : null,
      };
    }
  }
  return { kind: "other", leaveSlot: null };
}

export function visionToEntries(
  payload: VisionPayload,
  person: string,
  fallbackYear: number,
  fallbackMonth: number,
): ScheduleImportResult {
  const year = payload.year || fallbackYear;
  const month = payload.month || fallbackMonth;
  const warnings: string[] = [];
  const entries: ScheduleImportEntry[] = [];

  for (const row of payload.rows ?? []) {
    const day = Number(row.day);
    if (!Number.isFinite(day) || day < 1 || day > 31) continue;
    const names = (row.names ?? []).map((n) => String(n));
    if (!nameMatches(names, person)) continue;

    const myBlob = names.filter((n) => nameMatches([n], person)).join(" ");
    const slot = parseSlot(row.slot, myBlob);
    const { kind, leaveSlot } = mapKind(String(row.category ?? ""), slot);
    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const note = (row.note ?? "").trim();
    entries.push({
      date,
      kind,
      leaveSlot,
      title: note,
      raw: `${row.category ?? ""} · ${myBlob}${note ? ` · ${note}` : ""}`,
    });
  }

  // 시험일 등은 개인 이벤트로 넣지 않고 경고/참고만
  for (const n of payload.notes ?? []) {
    if (!n.day || !n.label) continue;
    warnings.push(`${month}/${n.day}: ${n.label}`);
  }

  if (entries.length === 0) {
    warnings.push(
      `${person} 이름이 근무표에서 안 보였거나, 사진 인식이 부족해요. 다시 찍어보거나 수동으로 넣어 주세요.`,
    );
  }

  return { year, month, person, entries, warnings, usedAi: true };
}

export async function parseScheduleImage(input: {
  imageBase64: string;
  mimeType: string;
  year: number;
  month: number;
  person?: string;
}): Promise<ScheduleImportResult> {
  const person = input.person?.trim() || APPLICANT_NAME;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    return {
      year: input.year,
      month: input.month,
      person,
      entries: [],
      warnings: [
        "근무표 사진 인식에는 OpenAI 키가 필요해요. 시크릿에 OPENAI_API_KEY를 추가한 뒤 다시 시도해 주세요.",
      ],
      usedAi: false,
    };
  }

  const prompt = `당신은 한국 교육사업팀 근무표(월간 표 사진)를 읽는 파서입니다.
표에는 평일(월~금)에 구분 행이 있습니다: 평일 야근 / 대체휴무 / 연차·반차·반반차 / 야출.
주말(토·일)은 일근/야근 시간대와 이름이 적힙니다.
JSON만 출력하세요. 설명 금지.

스키마:
{
  "year": number|null,
  "month": number,
  "rows": [
    {
      "day": number,
      "category": "평일 야근|일근|야근|야출|대체휴무|연차|반차|반반차|연차/반차/반반차",
      "slot": "am"|"pm"|null,
      "note": string,
      "names": string[]
    }
  ],
  "notes": [{ "day": number, "label": string }]
}

규칙:
- names에는 그 칸에 적힌 사람 이름만 (예: "홍길동(오전)", "김철수").
- 오전/오후가 이름 옆에 있으면 slot에도 반영.
- 시험일·점수발표일·크리스마스·송년회는 notes로.
- 확실치 않으면 넣지 마세요.
- 이번 사진은 ${input.year}년 ${input.month}월 근무표일 가능성이 큽니다.`;

  // 요청 본문에만 잠깐 쓰고, OpenAI 호출 직후 즉시 파기 (DB·디스크 저장 없음)
  let imagePayload: string | null =
    `data:${input.mimeType};base64,${input.imageBase64}`;
  input.imageBase64 = "";

  const callOpenAi = async (payload: string) => {
    // gpt-4o-mini + detail:high 는 비전 토큰이 비정상적으로 커져 429가 잦음.
    // 표 읽기는 gpt-4o + high, 이미지는 미리 축소해서 보낸다.
    return fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(50_000),
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o",
        temperature: 0,
        max_tokens: 2200,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: { url: payload, detail: "high" },
              },
            ],
          },
        ],
      }),
    });
  };

  const hintForOpenAiError = (status: number, errText: string): string => {
    if (status === 401 || status === 403) {
      return "OpenAI 키가 유효한지 Apps > App Secrets에서 확인해 주세요.";
    }
    if (status === 429) {
      const lower = errText.toLowerCase();
      if (
        lower.includes("insufficient_quota") ||
        lower.includes("billing") ||
        lower.includes("exceeded your current quota")
      ) {
        return "OpenAI 계정 사용량/결제 한도가 비었어요. platform.openai.com 에서 요금·사용량을 확인한 뒤 다시 시도해 주세요.";
      }
      return "OpenAI 요청이 잠깐 몰렸어요. 1~2분 뒤 다시 시도해 주세요.";
    }
    return errText.slice(0, 120) || "알 수 없는 오류예요.";
  };

  try {
    let res = await callOpenAi(imagePayload);
    // 분당 한도(rate)면 한 번만 짧게 재시도
    if (res.status === 429) {
      const peek = await res.clone().text().catch(() => "");
      const isQuota =
        /insufficient_quota|exceeded your current quota|billing/i.test(peek);
      if (!isQuota) {
        const retryAfter = Number(res.headers.get("retry-after") || "2");
        await new Promise((r) =>
          setTimeout(r, Math.min(8_000, Math.max(1_500, retryAfter * 1000))),
        );
        if (imagePayload) res = await callOpenAi(imagePayload);
      }
    }
    imagePayload = null;

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        year: input.year,
        month: input.month,
        person,
        entries: [],
        warnings: [
          `사진 인식에 실패했어요 (${res.status}). ${hintForOpenAiError(res.status, errText)}`,
        ],
        usedAi: true,
      };
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content ?? "{}";
    let payload: VisionPayload = {};
    try {
      payload = JSON.parse(content) as VisionPayload;
    } catch {
      return {
        year: input.year,
        month: input.month,
        person,
        entries: [],
        warnings: ["인식 결과를 해석하지 못했어요. 사진을 다시 보내 주세요."],
        usedAi: true,
      };
    }

    return visionToEntries(payload, person, input.year, input.month);
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" ||
        error.name === "AbortError" ||
        /aborted|timeout/i.test(error.message));
    return {
      year: input.year,
      month: input.month,
      person,
      entries: [],
      warnings: [
        timedOut
          ? "인식 시간이 초과됐어요. 표가 잘 보이게 다시 찍거나, 잠시 뒤 다시 시도해 주세요."
          : "OpenAI에 연결하지 못했어요. 네트워크 상태를 확인하고 다시 시도해 주세요.",
      ],
      usedAi: true,
    };
  } finally {
    imagePayload = null;
  }
}
