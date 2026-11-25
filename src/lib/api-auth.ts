import { requireIdentity } from "../../cursor/identity";

export type Viewer = {
  sub: string;
  stage: "production" | "preview";
};

export async function requireViewer(
  request: Request,
): Promise<Viewer | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (identity.kind === "key") {
    return Response.json(
      { error: "person_required" },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  return { sub: identity.sub, stage: identity.stage };
}
