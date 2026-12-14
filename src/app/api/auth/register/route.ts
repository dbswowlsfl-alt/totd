import { createAccount } from "@/lib/account-store";
import { clientKey, consumeRateLimit } from "@/lib/auth-rate-limit";

export async function POST(request: Request) {
  const ip = clientKey(request);
  const limited = await consumeRateLimit(
    `register:${ip}`,
    2,
    60 * 60_000,
  );
  if (!limited.ok) {
    return Response.json(
      { error: `가입 요청이 너무 많아요. ${Math.ceil(limited.retryAfterSec / 60)}분 뒤에 다시 해 주세요.` },
      {
        status: 429,
        headers: {
          "cache-control": "private, no-store",
          "retry-after": String(limited.retryAfterSec),
        },
      },
    );
  }

  // 분산 요청으로 승인 대기열이 한꺼번에 차는 것을 막는 전역 버스트 제한
  const globalLimit = await consumeRateLimit("register:global", 4, 10 * 60_000);
  if (!globalLimit.ok) {
    return Response.json(
      { error: "지금은 가입 신청이 많아요. 잠시 뒤에 다시 해 주세요." },
      {
        status: 429,
        headers: {
          "cache-control": "private, no-store",
          "retry-after": String(globalLimit.retryAfterSec),
        },
      },
    );
  }

  const body = (await request.json()) as {
    username?: string;
    password?: string;
    displayName?: string;
    website?: string;
  };

  if (typeof body.website === "string" && body.website.trim()) {
    return Response.json(
      {
        ok: true,
        pending: true,
        message: "가입 신청이 접수됐어요. 관리자 승인 후 로그인할 수 있어요.",
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const usernameKey = (body.username ?? "").trim().toLowerCase().slice(0, 32);
  if (usernameKey) {
    const perUser = await consumeRateLimit(
      `register:user:${usernameKey}`,
      2,
      24 * 60 * 60_000,
    );
    if (!perUser.ok) {
      return Response.json(
        { error: "이 아이디로는 오늘 더 이상 가입 신청을 할 수 없어요." },
        {
          status: 429,
          headers: {
            "cache-control": "private, no-store",
            "retry-after": String(perUser.retryAfterSec),
          },
        },
      );
    }
  }

  try {
    const result = await createAccount(
      body.username ?? "",
      body.password ?? "",
      body.displayName ?? "",
    );

    // 신규 가입은 항상 승인 대기 — 세션 쿠키 발급 없음
    return Response.json(
      {
        ok: true,
        pending: true,
        message:
          result.status === "pending"
            ? "가입 신청이 접수됐어요. 관리자 승인 후 로그인할 수 있어요."
            : "가입 신청이 접수됐어요. 관리자 승인 후 로그인할 수 있어요.",
        user: {
          username: result.account.username,
          name: result.account.displayName,
        },
      },
      { headers: { "cache-control": "private, no-store" } },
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
