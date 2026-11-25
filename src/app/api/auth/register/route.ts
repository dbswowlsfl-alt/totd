import {
  accountSub,
  createAccount,
  ensureAdminAccount,
} from "@/lib/account-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  try {
    await ensureAdminAccount();
  } catch {
    // ignore
  }

  const body = (await request.json()) as {
    username?: string;
    password?: string;
    displayName?: string;
  };

  try {
    const account = await createAccount(
      body.username ?? "",
      body.password ?? "",
      body.displayName ?? "",
    );
    const cookie = mintSessionCookie({
      sub: accountSub(account.id),
      name: account.displayName,
    });
    return Response.json(
      {
        ok: true,
        user: {
          username: account.username,
          name: account.displayName,
        },
      },
      {
        headers: {
          "Set-Cookie": cookie,
          "cache-control": "private, no-store",
        },
      },
    );
  } catch (error) {
    const message =
      error instanceof Error && error.message === "SESSION_SECRET_required"
        ? "SESSION_SECRET이 필요해요. 시크릿에 넣어 주세요."
        : error instanceof Error
          ? error.message
          : "가입 실패";
    const status = message.includes("SESSION_SECRET") ? 503 : 400;
    return Response.json(
      { error: message },
      { status, headers: { "cache-control": "private, no-store" } },
    );
  }
}
