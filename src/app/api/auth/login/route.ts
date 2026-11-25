import { accountSub, verifyAccount } from "@/lib/account-store";
import { mintSessionCookie } from "@/lib/session";

export async function POST(request: Request) {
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
}
