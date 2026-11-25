import {
  accountSub,
  ensureAdminAccount,
  verifyAccount,
} from "@/lib/account-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  try {
    await ensureAdminAccount();
  } catch {
    // seed 실패해도 로그인은 시도
  }

  const body = (await request.json()) as {
    username?: string;
    password?: string;
  };

  const account = await verifyAccount(body.username ?? "", body.password ?? "");
  if (!account) {
    return Response.json(
      { error: "아이디 또는 비밀번호가 달라요." },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }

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
