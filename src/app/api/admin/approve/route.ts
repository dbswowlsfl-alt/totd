import { approveAccount, rejectAccount } from "@/lib/account-store";
import { requireAdmin } from "@/lib/admin-auth";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;

  const body = (await request.json()) as {
    accountId?: string;
    action?: "approve" | "reject";
  };
  if (!body.accountId || !body.action) {
    return Response.json(
      { error: "accountId_and_action_required" },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }

  try {
    if (body.action === "approve") await approveAccount(body.accountId);
    else await rejectAccount(body.accountId);
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "처리 실패" },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }
}
