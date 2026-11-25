import { requireViewer } from "@/lib/api-auth";
import { parseScheduleImage } from "@/lib/schedule-import";

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const body = (await request.json()) as {
    imageBase64?: string;
    mimeType?: string;
    year?: number;
    month?: number;
    person?: string;
  };

  if (!body.imageBase64 || !body.mimeType) {
    return Response.json({ error: "image_required" }, { status: 400 });
  }
  if (!body.year || !body.month) {
    return Response.json({ error: "month_required" }, { status: 400 });
  }

  // 너무 큰 payload 방지 (~4MB base64 대략)
  if (body.imageBase64.length > 5_500_000) {
    return Response.json(
      { error: "사진이 너무 커요. 조금 줄여서 다시 올려 주세요." },
      { status: 400 },
    );
  }

  try {
    const result = await parseScheduleImage({
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
      year: body.year,
      month: body.month,
      person: body.person,
    });

    return Response.json(result, {
      headers: { "cache-control": "private, no-store" },
    });
  } finally {
    // 요청 본문의 사진 바이트 즉시 파기
    body.imageBase64 = "";
  }
}
