import {
  accountIdFromSub,
  getAccountById,
  type Account,
} from "@/lib/account-store";
import { requireViewer, type Viewer } from "@/lib/api-auth";

export async function requireAdmin(
  request: Request,
): Promise<{ viewer: Viewer; account: Account } | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (viewer.provider !== "account") {
    return Response.json(
      { error: "관리자 기능은 계정 로그인이 필요해요." },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  const id = accountIdFromSub(viewer.sub);
  if (!id) {
    return Response.json(
      { error: "관리자 권한이 없어요." },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  const account = await getAccountById(id);
  // getAccountById: yondew만 isAdmin=true
  if (!account?.isAdmin) {
    return Response.json(
      { error: "관리자 권한이 없어요." },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  return { viewer, account };
}
