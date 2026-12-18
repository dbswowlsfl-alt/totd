import { getIdentity } from "../../../../../cursor/identity";
import {
  accountIdFromSub,
  getAccountById,
  isSessionVersionValid,
  sharedRecoveryAllowed,
  registrationOpen,
  unreadAlertCount,
} from "@/lib/account-store";
import { readSessionFromRequest } from "@/lib/session";

export async function GET(request: Request) {
  let canRegister = false;
  try {
    canRegister = await registrationOpen();
  } catch {
    canRegister = false;
  }
  let canRecover = false;
  try {
    canRecover = await sharedRecoveryAllowed();
  } catch {
    canRecover = false;
  }

  const session = readSessionFromRequest(request);
  if (session && (await isSessionVersionValid(session))) {
    const id = accountIdFromSub(session.sub);
    const account = id ? await getAccountById(id).catch(() => null) : null;
    const isAdmin = Boolean(account?.isAdmin);
    const unreadAlerts = isAdmin
      ? await unreadAlertCount().catch(() => 0)
      : 0;
    return Response.json(
      {
        authenticated: true,
        provider: "account",
        sub: session.sub,
        name: account?.displayName || session.name,
        username: account?.username,
        isAdmin,
        unreadAlerts,
        authMode: "password",
        registrationOpen: canRegister,
        recoveryOpen: canRecover,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const published =
    Boolean(process.env.CURSOR_APP_ID?.trim()) || process.env.VERCEL === "1";
  if (published) {
    return Response.json(
      {
        authenticated: false,
        authMode: "password",
        registrationOpen: canRegister,
        recoveryOpen: canRecover,
      },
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
        registrationOpen: canRegister,
        recoveryOpen: canRecover,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  return Response.json(
    {
      authenticated: false,
      authMode: "password",
      registrationOpen: canRegister,
      recoveryOpen: canRecover,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
