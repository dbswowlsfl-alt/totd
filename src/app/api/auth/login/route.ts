import { accountSub, verifyAccount } from "@/lib/account-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    username?: string;
    password?: string;
  };

  const result = await verifyAccount(body.username ?? "", body.password ?? "");
  if (!result.ok) {
    return Response.json(
      { error: result.message, locked: result.locked },
      {
        status: result.locked ? 423 : 401,
        headers: { "cache-control": "private, no-store" },
      },
    );
  }

  const account = result.account;
  try {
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
          isAdmin: account.isAdmin,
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
        : "로그인 처리에 실패했어요.";
    return Response.json(
      { error: message },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
}
