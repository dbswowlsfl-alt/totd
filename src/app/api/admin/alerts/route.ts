import { markAlertsRead } from "@/lib/account-store";
import { requireAdmin } from "@/lib/admin-auth";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;

  const body = (await request.json().catch(() => ({}))) as {
    ids?: string[];
  };
  await markAlertsRead(body.ids);
  return Response.json(
    { ok: true },
    { headers: { "cache-control": "private, no-store" } },
  );
}
