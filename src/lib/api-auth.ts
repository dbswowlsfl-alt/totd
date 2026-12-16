import { getIdentity, requireIdentity } from "../../cursor/identity";
import { isSessionVersionValid } from "@/lib/account-store";
import { readSessionFromRequest } from "@/lib/session";

export type Viewer = {
  sub: string;
  stage: "production" | "preview";
  provider: "account" | "cursor";
};

function isPublishedHost(): boolean {
  return Boolean(process.env.CURSOR_APP_ID?.trim()) || process.env.VERCEL === "1";
}

/**
 * 계정 세션 우선. 배포 환경에서는 계정 로그인 필수.
 * 로컬(미배포)만 Cursor identity 시뮬레이터 허용.
 */
export async function requireViewer(
  request: Request,
): Promise<Viewer | Response> {
  const session = readSessionFromRequest(request);
  if (session && (await isSessionVersionValid(session))) {
    return { sub: session.sub, stage: "production", provider: "account" };
  }

  if (isPublishedHost()) {
    return Response.json(
      { error: "login_required" },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }

  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (identity.kind === "key") {
    return Response.json(
      { error: "person_required" },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  return { sub: identity.sub, stage: identity.stage, provider: "cursor" };
}

export async function optionalViewer(
  request: Request,
): Promise<Viewer | null> {
  const session = readSessionFromRequest(request);
  if (session && (await isSessionVersionValid(session))) {
    return { sub: session.sub, stage: "production", provider: "account" };
  }
  if (isPublishedHost()) return null;
  const identity = await getIdentity(request);
  if (identity.verified && identity.kind === "person") {
    return {
      sub: identity.sub,
      stage: identity.stage,
      provider: "cursor",
    };
  }
  return null;
}
