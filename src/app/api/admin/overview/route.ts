import {
  listAccountsForAdmin,
  listAdminAlerts,
  registrationOpen,
  unreadAlertCount,
} from "@/lib/account-store";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof Response) return admin;

  const [accounts, alerts, unread, open] = await Promise.all([
    listAccountsForAdmin(),
    listAdminAlerts(40),
    unreadAlertCount(),
    registrationOpen(),
  ]);

  return Response.json(
    {
      accounts,
      alerts,
      unreadAlerts: unread,
      registrationOpen: open,
      tip: "아이디·비밀번호는 Postgres accounts 테이블에 해시로 저장돼요. 여기 관리자 화면에서 잠금 해제·비밀번호 변경을 하세요.",
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
