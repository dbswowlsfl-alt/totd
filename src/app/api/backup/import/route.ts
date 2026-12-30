import { requireViewer } from "@/lib/api-auth";
import {
  applyBackupImport,
  BackupError,
  MAX_BACKUP_BYTES,
  previewBackupImport,
  REPLACE_CONFIRM_VALUE,
  type BackupMode,
} from "@/lib/backup-store";

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function jsonError(
  status: number,
  error: string,
  extra?: Record<string, unknown>,
): Response {
  return Response.json(
    { error, ...(extra ?? {}) },
    { status, headers: { "cache-control": "private, no-store" } },
  );
}

const TOO_LARGE_MESSAGE = `백업 파일이 너무 커요. 최대 ${Math.round(MAX_BACKUP_BYTES / 1024 / 1024)}MB까지 복원할 수 있어요.`;

/**
 * 백업 JSON 복원.
 * 요청 본문: { backup: <백업 JSON>, dryRun?: boolean, mode?: "merge"|"replace", confirmReplace?: "REPLACE_ALL_DATA" }
 * 백업 JSON을 본문 최상위에 그대로 보내도 된다(dryRun/mode/confirmReplace는 같은 최상위에서 읽음).
 */
export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const contentLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > MAX_BACKUP_BYTES) {
    return jsonError(413, TOO_LARGE_MESSAGE);
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return jsonError(400, "요청 본문을 읽지 못했어요. 다시 시도해 주세요.");
  }
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) {
    return jsonError(413, TOO_LARGE_MESSAGE);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonError(
      400,
      "요청 본문을 JSON으로 읽을 수 없어요. 백업 파일(JSON)을 그대로 보내 주세요.",
    );
  }
  if (!isPlainObject(body)) {
    return jsonError(400, "요청 본문이 JSON 객체여야 해요.");
  }

  const url = new URL(request.url);
  const dryRunParam = url.searchParams.get("dryRun");
  const dryRun =
    body.dryRun === true || dryRunParam === "1" || dryRunParam === "true";

  const rawMode = body.mode;
  if (
    rawMode !== undefined &&
    rawMode !== null &&
    rawMode !== "merge" &&
    rawMode !== "replace"
  ) {
    return jsonError(
      400,
      '지원하지 않는 복원 모드예요. mode는 "merge" 또는 "replace"만 쓸 수 있어요.',
    );
  }
  const mode: BackupMode = rawMode === "replace" ? "replace" : "merge";
  if (mode === "replace" && body.confirmReplace !== REPLACE_CONFIRM_VALUE) {
    return jsonError(
      400,
      `전체 교체(replace) 복원은 confirmReplace에 "${REPLACE_CONFIRM_VALUE}"를 정확히 넣어야 실행할 수 있어요. 기존 데이터를 지우므로 merge(기본)를 권장해요.`,
    );
  }

  let backup: unknown;
  if (body.backup !== undefined) {
    if (!isPlainObject(body.backup)) {
      return jsonError(400, "backup 필드가 백업 JSON 객체여야 해요.");
    }
    backup = body.backup;
  } else {
    backup = body;
  }

  try {
    if (dryRun) {
      const result = await previewBackupImport(viewer, backup, mode);
      return Response.json(result, {
        status: 200,
        headers: { "cache-control": "private, no-store" },
      });
    }
    const result = await applyBackupImport(viewer, backup, mode);
    return Response.json(result, {
      status: 200,
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof BackupError) {
      return jsonError(error.status, error.message, {
        code: error.code,
        ...(error.details ?? {}),
      });
    }
    console.error("[backup/import]", error);
    return jsonError(
      500,
      "복원 중 예기치 못한 문제가 생겼어요. 데이터는 변경되지 않았어요(트랜잭션 롤백). 잠시 뒤 다시 시도해 주세요.",
    );
  }
}
