import { getIdentity } from "../../../../../cursor/identity";
import { ensureAdminAccount } from "@/lib/account-store";
import { readSessionFromRequest } from "@/lib/session";

export async function GET(request: Request) {
  try {
    await ensureAdminAccount();
  } catch {
    // ignore
  }
  const session = readSessionFromRequest(request);
  if (session) {
    return Response.json(
      {
        authenticated: true,
        provider: "account",
        sub: session.sub,
        name: session.name,
        authMode: "password",
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const published =
    Boolean(process.env.CURSOR_APP_ID?.trim()) || process.env.VERCEL === "1";
  if (published) {
    return Response.json(
      { authenticated: false, authMode: "password" },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const identity = await getIdentity(request);
  if (identity.verified && identity.kind === "person") {
    return Response.json(
      {
        authenticated: true,
        provider: "cursor",
        sub: identity.sub,
        name: identity.name || "totd",
        authMode: "password",
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  return Response.json(
    { authenticated: false, authMode: "password" },
    { headers: { "cache-control": "private, no-store" } },
  );
}
