/** PIN 잠금은 계정 로그인으로 대체되어 비활성화 */
export async function GET() {
  return Response.json(
    { configured: false, disabled: true },
    { status: 410, headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST() {
  return Response.json(
    { error: "pin_disabled", message: "PIN은 더 이상 쓰지 않아요. 계정으로 로그인하세요." },
    { status: 410, headers: { "cache-control": "private, no-store" } },
  );
}
