import { requireViewer } from "@/lib/api-auth";
import { exportBackup } from "@/lib/backup-store";
import { todayKeyKst } from "@/lib/time";

/** 전체 도메인 데이터를 1장의 JSON 파일로 내려받는다. (로그인한 본인 스코프만) */
export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  try {
    const backup = await exportBackup(viewer);
    const filename = `totd-backup-${todayKeyKst()}.json`;
    return new Response(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[backup/export]", error);
    return Response.json(
      { error: "백업 파일을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요." },
      { status: 500, headers: { "cache-control": "private, no-store" } },
    );
  }
}
