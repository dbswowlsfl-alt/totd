import {
  accountSub,
  getSessionVersion,
  LOGIN_FAIL_LIMIT,
  LOGIN_LOCK_MINUTES,
  verifyAccount,
} from "@/lib/account-store";
import { clearRateLimit, clientKey, consumeRateLimit } from "@/lib/auth-rate-limit";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
  const ip = clientKey(request);
  const limited = await consumeRateLimit(`login:${ip}`, 20, 60_000);
  if (!limited.ok) {
    return Response.json(
      { error: `너무 많이 시도했어요. ${limited.retryAfterSec}초 뒤에 다시 해 주세요.` },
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
    password?: string;
  };
  const normalizedUser = (body.username ?? "").trim().toLowerCase().slice(0, 64);

  // IP+아이디 조합별 실패 제한으로 타인의 시도가 정상 계정을 잠그지 않게 방어
  if (normalizedUser) {
    const pairLimit = await consumeRateLimit(
      `login-pair:${ip}:${normalizedUser}`,
      LOGIN_FAIL_LIMIT,
      LOGIN_LOCK_MINUTES * 60_000,
    );
    if (!pairLimit.ok) {
      return Response.json(
        {
          error: `너무 많이 시도했어요. ${Math.ceil(pairLimit.retryAfterSec / 60)}분 뒤에 다시 해 주세요.`,
        },
        {
          status: 429,
          headers: {
            "cache-control": "private, no-store",
            "retry-after": String(pairLimit.retryAfterSec),
          },
        },
      );
    }
  }

  const result = await verifyAccount(body.username ?? "", body.password ?? "");
  if (!result.ok) {
    return Response.json(
      { error: result.message, locked: false },
      {
        status: 401,
        headers: { "cache-control": "private, no-store" },
      },
    );
  }

  const account = result.account;
  if (normalizedUser) {
    await clearRateLimit(`login-pair:${ip}:${normalizedUser}`);
  }
  try {
    const sv = await getSessionVersion(account.id);
    const cookie = mintSessionCookie({
      sub: accountSub(account.id),
      name: account.displayName,
      sv,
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
