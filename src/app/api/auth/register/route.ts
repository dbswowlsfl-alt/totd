import {
  accountSub,
  createAccount,
} from "@/lib/account-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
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
    const message = error instanceof Error ? error.message : "가입 실패";
    return Response.json(
      { error: message },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }
}
