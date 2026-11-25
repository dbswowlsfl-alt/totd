import { adminSetPassword } from "@/lib/account-store";
import { requireAdmin } from "@/lib/admin-auth";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;

  const body = (await request.json()) as {
    accountId?: string;
    password?: string;
  };
  if (!body.accountId || !body.password) {
    return Response.json(
      { error: "accountId_and_password_required" },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }

  try {
    await adminSetPassword(body.accountId, body.password);
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "비밀번호 변경 실패",
      },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }
}
