import { requireViewer } from "@/lib/api-auth";
import { consumeRateLimit } from "@/lib/auth-rate-limit";
import { parseScheduleImage } from "@/lib/schedule-import";

const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_BASE64_LENGTH = 4_000_000;

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json().catch(() => ({}))) as {
    imageBase64?: string;
    mimeType?: string;
    year?: number;
    month?: number;
    person?: string;
    consentOpenAi?: boolean;
  };

  if (body.consentOpenAi !== true) {
    return Response.json(
      { error: "근무표 사진의 OpenAI 전송 동의가 필요해요." },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }

  if (!body.imageBase64 || !body.mimeType) {
    return Response.json({ error: "image_required" }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(body.mimeType)) {
    return Response.json(
      { error: "PNG, JPG, WEBP, GIF 이미지만 올릴 수 있어요." },
      { status: 400 },
    );
  }
  if (
    !Number.isInteger(body.year) ||
    !Number.isInteger(body.month) ||
    (body.year ?? 0) < 2000 ||
    (body.year ?? 0) > 2100 ||
    (body.month ?? 0) < 1 ||
    (body.month ?? 0) > 12
  ) {
    return Response.json({ error: "month_required" }, { status: 400 });
  }

  if (body.imageBase64.length > MAX_BASE64_LENGTH) {
    return Response.json(
      { error: "사진이 너무 커요. 3MB 이하로 줄여서 다시 올려 주세요." },
      { status: 400 },
    );
  }

  const [userHour, userDay, globalHour] = await Promise.all([
    consumeRateLimit(`ai:schedule:user:h:${viewer.sub}`, 5, 60 * 60_000),
    consumeRateLimit(`ai:schedule:user:d:${viewer.sub}`, 15, 24 * 60 * 60_000),
    consumeRateLimit("ai:schedule:global:h", 30, 60 * 60_000),
  ]);
  const blocked = !userHour.ok
    ? userHour
    : !userDay.ok
      ? userDay
      : !globalHour.ok
        ? globalHour
        : null;
  if (blocked) {
    return Response.json(
      {
        error: `근무표 사진 인식 횟수 제한에 도달했어요. ${Math.ceil(blocked.retryAfterSec / 60)}분 뒤에 다시 해 주세요.`,
      },
      {
        status: 429,
        headers: {
          "cache-control": "private, no-store",
          "retry-after": String(blocked.retryAfterSec),
        },
      },
    );
  }

  try {
    const result = await parseScheduleImage({
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
      year: body.year!,
      month: body.month!,
      person: body.person,
    });

    return Response.json(result, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "근무표 인식 중 오류가 났어요.",
      },
      { status: 500, headers: { "cache-control": "private, no-store" } },
    );
  } finally {
    // 요청 본문의 사진 바이트 즉시 파기
    body.imageBase64 = "";
  }
}
