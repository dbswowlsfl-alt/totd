import { clearSessionCookie } from "@/lib/session";

export async function POST() {
  return Response.json(
    { ok: true },
    {
      headers: {
        "Set-Cookie": clearSessionCookie(),
        "cache-control": "private, no-store",
      },
    },
  );
}
