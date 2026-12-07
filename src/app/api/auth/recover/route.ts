import {
  accountSub,
  recoverPasswordWithCode,
} from "@/lib/account-store";
import { clientKey, consumeRateLimit } from "@/lib/auth-rate-limit";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const ip = clientKey(request);
  const limited = await consumeRateLimit(`recover:${ip}`, 8, 15 * 60_000);
  if (!limited.ok) {
    return Response.json(
      {
        error: `너무 많이 시도했어요. ${Math.ceil(limited.retryAfterSec / 60)}분 뒤에 다시 해 주세요.`,
      },
      {
        status: 429,
        headers: {
          "cache-control": "private, no-store",
          "retry-after": String(limited.retryAfterSec),
        },
      },
    );
  }

  const body = (await request.json()) as {
    username?: string;
    recoveryCode?: string;
    password?: string;
  };

  const result = await recoverPasswordWithCode(
    body.username ?? "",
    body.recoveryCode ?? "",
    body.password ?? "",
  );

  if (!result.ok) {
    return Response.json(
      { error: result.message },
      {
        status: result.status,
        headers: { "cache-control": "private, no-store" },
      },
    );
  }

  try {
    const cookie = mintSessionCookie({
      sub: accountSub(result.account.id),
      name: result.account.displayName,
    });
    return Response.json(
      {
        ok: true,
        user: {
          username: result.account.username,
          name: result.account.displayName,
          isAdmin: result.account.isAdmin,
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
        : "비밀번호는 바뀌었지만 로그인 처리에 실패했어요. 새 비밀번호로 로그인하세요.";
    return Response.json(
      { error: message, passwordChanged: true },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
}
