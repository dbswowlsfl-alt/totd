import { unlockAccount } from "@/lib/account-store";
import { requireAdmin } from "@/lib/admin-auth";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;

  const body = (await request.json()) as { accountId?: string };
  if (!body.accountId) {
    return Response.json(
      { error: "accountId_required" },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }

  await unlockAccount(body.accountId);
  return Response.json(
    { ok: true },
    { headers: { "cache-control": "private, no-store" } },
  );
}
