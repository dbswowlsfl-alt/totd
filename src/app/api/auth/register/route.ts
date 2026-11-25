import { accountSub, createAccount } from "@/lib/account-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    username?: string;
    password?: string;
    displayName?: string;
  };

  try {
    const result = await createAccount(
      body.username ?? "",
      body.password ?? "",
      body.displayName ?? "",
    );

    if (result.status === "pending") {
      return Response.json(
        {
          ok: true,
          pending: true,
          message:
            "가입 신청이 접수됐어요. 관리자 승인 후 로그인할 수 있어요.",
          user: {
            username: result.account.username,
            name: result.account.displayName,
          },
        },
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    const account = result.account;
    const cookie = mintSessionCookie({
      sub: accountSub(account.id),
      name: account.displayName,
    });
    return Response.json(
      {
        ok: true,
        pending: false,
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
