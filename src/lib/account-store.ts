import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "@/lib/db";

const scrypt = promisify(scryptCb);

export const LOGIN_FAIL_LIMIT = 5;
/** 자동 잠금은 IP+계정 조합 단위 시간제 — 타인의 오답 시도로 정상 계정이 잠기지 않는다 */
export const LOGIN_LOCK_MINUTES = 15;
/** 승인 대기 계정이 이 수를 넘으면 오래된 대기 계정을 정리한 뒤 제한한다 */
export const PENDING_SIGNUP_CAP = 25;
const DUMMY_SALT_HEX = "00112233445566778899aabbccddeeff";
const GENERIC_LOGIN_ERROR = "아이디 또는 비밀번호가 달라요.";

/** 환경변수로 지정된 예약 관리자 아이디(선택) — 코드에 실제 아이디를 고정하지 않음 */
function isReservedAdminUsername(username: string): boolean {
  const reserved = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  return Boolean(reserved && normalizeUsername(username) === reserved);
}

export type Account = {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  approved: boolean;
};

export type AccountAdminRow = {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  approved: boolean;
  failedAttempts: number;
  locked: boolean;
  lockedUntil: string | null;
  createdAt: string;
};

export type AdminAlert = {
  id: string;
  kind: string;
  message: string;
  createdAt: string;
  readAt: string | null;
};

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const u = normalizeUsername(raw);
  if (u.length < 3 || u.length > 32) return "아이디는 3–32자예요.";
  if (!/^[a-z0-9._-]+$/.test(u)) {
    return "아이디는 영문 소문자·숫자·._- 만 쓸 수 있어요.";
  }
  return null;
}

export function validatePassword(raw: string): string | null {
  if (raw.length < 8) return "비밀번호는 8자 이상이에요.";
  if (raw.length > 128) return "비밀번호가 너무 길어요.";
  return null;
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const salt = Buffer.from(saltHex, "hex");
  const derived = (await scrypt(password, salt, 32)) as Buffer;
  return derived.toString("hex");
}

export async function accountCount(): Promise<number> {
  const rows = await sql<{ n: string }>(
    `select count(*)::text as n from accounts`,
  );
  return Number(rows[0]?.n ?? 0);
}

/** 가입 신청은 항상 열림 — 관리자 권한은 가입으로 절대 부여되지 않음 */
export async function registrationOpen(): Promise<boolean> {
  return true;
}

export type CreateAccountResult =
  | { status: "ready"; account: Account }
  | { status: "pending"; account: Account };

export async function createAccount(
  usernameRaw: string,
  password: string,
  displayName = "",
): Promise<CreateAccountResult> {
  const usernameError = validateUsername(usernameRaw);
  if (usernameError) throw new Error(usernameError);
  const passwordError = validatePassword(password);
  if (passwordError) throw new Error(passwordError);

  const username = normalizeUsername(usernameRaw);
  if (isReservedAdminUsername(username)) {
    throw new Error("사용할 수 없는 아이디예요. 다른 아이디를 써 주세요.");
  }

  // 24시간 넘게 대기 중인 신청은 자동 정리해 대기열 고갈·알림 스팸을 줄인다
  await sql(
    `delete from accounts
     where coalesce(approved, false) = false
       and coalesce(is_admin, false) = false
       and created_at < now() - interval '24 hours'`,
  );

  const pendingRows = await sql<{ n: string }>(
    `select count(*)::text as n from accounts where coalesce(approved, false) = false`,
  );
  if (Number(pendingRows[0]?.n ?? 0) >= PENDING_SIGNUP_CAP) {
    throw new Error("지금은 가입 신청이 많아요. 잠시 뒤에 다시 해 주세요.");
  }

  const salt = randomBytes(16).toString("hex");
  const passwordHash = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  const name = displayName.trim() || username;

  try {
    await sql(
      `insert into accounts
         (id, username, password_hash, salt, display_name, is_admin, approved)
       values ($1::uuid, $2, $3, $4, $5, false, false)`,
      [id, username, passwordHash, salt, name],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("사용할 수 없는 아이디예요. 다른 아이디를 써 주세요.");
    }
    throw error;
  }

  const account: Account = {
    id,
    username,
    displayName: name,
    isAdmin: false,
    approved: false,
  };

  const recentAlert = await sql<{ n: string }>(
    `select count(*)::text as n from admin_alerts
     where kind = 'signup_pending'
       and created_at > now() - interval '15 minutes'`,
  );
  if (Number(recentAlert[0]?.n ?? 0) < 8) {
    await pushAdminAlert(
      "signup_pending",
      `${username} 님이 가입 승인을 기다리고 있어요.`,
      { accountId: id, username },
    );
  }
  return { status: "pending", account };
}

type AccountRow = {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  salt: string;
  is_admin: boolean;
  approved: boolean;
  failed_attempts: number;
  locked_until: string | null;
};

async function findAccountRow(username: string): Promise<AccountRow | null> {
  const rows = await sql<AccountRow>(
    `select id::text, username, display_name, password_hash, salt,
            coalesce(is_admin, false) as is_admin,
            coalesce(approved, false) as approved,
            coalesce(failed_attempts, 0) as failed_attempts,
            locked_until::text
     from accounts
     where lower(username) = $1
     limit 1`,
    [username],
  );
  return rows[0] ?? null;
}

export async function pushAdminAlert(
  kind: string,
  message: string,
  meta: Record<string, unknown> = {},
): Promise<void> {
  await sql(
    `insert into admin_alerts (id, kind, message, meta)
     values ($1::uuid, $2, $3, $4::jsonb)`,
    [crypto.randomUUID(), kind, message, JSON.stringify(meta)],
  );
}

export async function recordLoginFailure(usernameRaw: string): Promise<{
  locked: boolean;
  remaining: number;
  message: string;
}> {
  const username = normalizeUsername(usernameRaw);
  const row = await findAccountRow(username);
  if (!row || !row.approved) {
    return {
      locked: false,
      remaining: LOGIN_FAIL_LIMIT,
      message: GENERIC_LOGIN_ERROR,
    };
  }

  // 제3자의 무작위 시도로 정상 계정을 전역 잠금(DoS)하지 않고,
  // 실패 횟수만 누적 기록하며 IP+계정 단위 레이트 리밋으로 방어한다.
  const next = row.failed_attempts + 1;
  await sql(`update accounts set failed_attempts = $2 where id = $1::uuid`, [
    row.id,
    next,
  ]);
  if (next === LOGIN_FAIL_LIMIT) {
    await pushAdminAlert(
      "login_lock",
      `${row.username} 계정에 로그인 실패가 ${LOGIN_FAIL_LIMIT}회 연속 발생했어요.`,
      { accountId: row.id, username: row.username },
    );
  }
  return {
    locked: false,
    remaining: Math.max(0, LOGIN_FAIL_LIMIT - next),
    message: GENERIC_LOGIN_ERROR,
  };
}

export async function clearLoginFailures(accountId: string): Promise<void> {
  await sql(
    `update accounts set failed_attempts = 0, locked_until = null where id = $1::uuid`,
    [accountId],
  );
}

export async function verifyAccount(
  usernameRaw: string,
  password: string,
): Promise<
  | { ok: true; account: Account }
  | { ok: false; locked: boolean; message: string }
> {
  const username = normalizeUsername(usernameRaw);
  if (!username || !password) {
    return {
      ok: false,
      locked: false,
      message: GENERIC_LOGIN_ERROR,
    };
  }

  const row = await findAccountRow(username);
  // 존재하지 않거나 미승인·잠금 상태인 계정은 비밀번호 검증 전에 더미 해시만 수행해
  // 비밀번호 일치 여부나 계정 상태를 외부에 드러내지 않는다.
  if (
    !row ||
    !row.approved ||
    (row.locked_until && new Date(row.locked_until).getTime() > Date.now())
  ) {
    await hashPassword(password, DUMMY_SALT_HEX);
    return {
      ok: false,
      locked: false,
      message: GENERIC_LOGIN_ERROR,
    };
  }

  const hashed = await hashPassword(password, row.salt);
  const a = Buffer.from(hashed, "hex");
  const b = Buffer.from(row.password_hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const fail = await recordLoginFailure(username);
    return { ok: false, locked: false, message: fail.message };
  }

  await clearLoginFailures(row.id);
  return {
    ok: true,
    account: {
      id: row.id,
      username: row.username,
      displayName: row.display_name || row.username,
      isAdmin: Boolean(row.is_admin),
      approved: true,
    },
  };
}

export function accountSub(id: string): string {
  return `user:${id}`;
}

export function accountIdFromSub(sub: string): string | null {
  if (!sub.startsWith("user:")) return null;
  return sub.slice(5) || null;
}

export async function getAccountById(id: string): Promise<Account | null> {
  const rows = await sql<{
    id: string;
    username: string;
    display_name: string;
    is_admin: boolean;
    approved: boolean;
  }>(
    `select id::text, username, display_name,
            coalesce(is_admin, false) as is_admin,
            coalesce(approved, false) as approved
     from accounts where id = $1::uuid limit 1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    isAdmin: Boolean(row.is_admin),
    approved: Boolean(row.approved),
  };
}

export async function listAccountsForAdmin(): Promise<AccountAdminRow[]> {
  const rows = await sql<{
    id: string;
    username: string;
    display_name: string;
    is_admin: boolean;
    approved: boolean;
    failed_attempts: number;
    locked_until: string | null;
    created_at: string;
  }>(
    `select id::text, username, display_name,
            coalesce(is_admin, false) as is_admin,
            coalesce(approved, true) as approved,
            coalesce(failed_attempts, 0) as failed_attempts,
            locked_until::text,
            created_at::text
     from accounts
     order by approved asc, created_at asc`,
  );
  const now = Date.now();
  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name || r.username,
    isAdmin: Boolean(r.is_admin),
    approved: Boolean(r.approved),
    failedAttempts: r.failed_attempts,
    locked: Boolean(r.locked_until && new Date(r.locked_until).getTime() > now),
    lockedUntil: r.locked_until,
    createdAt: r.created_at,
  }));
}

export async function approveAccount(accountId: string): Promise<void> {
  await sql(`update accounts set approved = true where id = $1::uuid`, [
    accountId,
  ]);
  const account = await getAccountById(accountId);
  await pushAdminAlert(
    "signup_approved",
    `${account?.username ?? "계정"} 가입이 승인되었어요.`,
    { accountId },
  );
}

export async function rejectAccount(accountId: string): Promise<void> {
  const account = await getAccountById(accountId);
  if (account?.isAdmin) {
    throw new Error("관리자 계정은 거절할 수 없어요.");
  }
  await sql(`delete from accounts where id = $1::uuid and approved = false`, [
    accountId,
  ]);
  await pushAdminAlert(
    "signup_rejected",
    `${account?.username ?? "계정"} 가입 신청을 거절했어요.`,
    { accountId },
  );
}

export async function unlockAccount(accountId: string): Promise<void> {
  await clearLoginFailures(accountId);
  await pushAdminAlert("unlock", `계정 잠금이 해제되었어요.`, {
    accountId,
  });
}

export async function adminSetPassword(
  accountId: string,
  password: string,
): Promise<void> {
  const passwordError = validatePassword(password);
  if (passwordError) throw new Error(passwordError);
  const salt = randomBytes(16).toString("hex");
  const passwordHash = await hashPassword(password, salt);
  await sql(
    `update accounts
     set password_hash = $2,
         salt = $3,
         failed_attempts = 0,
         locked_until = null,
         session_version = coalesce(session_version, 0) + 1
     where id = $1::uuid`,
    [accountId, passwordHash, salt],
  );
}

export async function getSessionVersion(accountId: string): Promise<number> {
  const rows = await sql<{ v: string }>(
    `select coalesce(session_version, 0)::bigint::text as v
     from accounts where id = $1::uuid limit 1`,
    [accountId],
  );
  return Number(rows[0]?.v ?? 0);
}

export async function isSessionVersionValid(session: {
  sub: string;
  sv?: number;
}): Promise<boolean> {
  const accountId = accountIdFromSub(session.sub);
  if (!accountId) return false;
  if (typeof session.sv !== "number" || !Number.isFinite(session.sv)) {
    return false;
  }
  const current = await getSessionVersion(accountId);
  return Math.floor(session.sv) === current;
}

/** Publish Secrets의 ACCOUNT_RECOVERY_CODE가 있으면 비밀번호 재설정 가능 */
export function recoveryConfigured(): boolean {
  return Boolean(process.env.ACCOUNT_RECOVERY_CODE?.trim());
}

function recoveryCodeMatches(raw: string): boolean {
  const expected = process.env.ACCOUNT_RECOVERY_CODE?.trim() ?? "";
  if (!expected || !raw) return false;
  const a = Buffer.from(raw);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * 복구 코드로 비밀번호 재설정.
 * 공유 코드로 관리자·유일한 승인 계정을 탈취하지 않도록:
 * 승인된 일반 사용자가 2명 이상일 때만, 비관리자 계정에 한해 허용.
 * 세션은 발급하지 않음 — 새 비밀번호로 다시 로그인해야 함.
 */
export async function recoverPasswordWithCode(
  usernameRaw: string,
  recoveryCode: string,
  newPassword: string,
): Promise<
  | { ok: true; username: string }
  | { ok: false; message: string; status: number }
> {
  if (!recoveryConfigured()) {
    return {
      ok: false,
      status: 503,
      message:
        "복구 코드가 아직 설정되지 않았어요. Secrets에 ACCOUNT_RECOVERY_CODE를 넣어 주세요.",
    };
  }

  const passwordError = validatePassword(newPassword);
  if (passwordError) {
    return { ok: false, status: 400, message: passwordError };
  }

  const username = normalizeUsername(usernameRaw);
  if (!username || !recoveryCodeMatches(recoveryCode)) {
    return {
      ok: false,
      status: 401,
      message: "아이디 또는 복구 코드가 달라요.",
    };
  }

  const row = await findAccountRow(username);
  if (!row || !row.approved) {
    return {
      ok: false,
      status: 401,
      message: "아이디 또는 복구 코드가 달라요.",
    };
  }

  const approved = await sql<{ n: string }>(
    `select count(*)::text as n from accounts where coalesce(approved, false) = true`,
  );
  const approvedCount = Number(approved[0]?.n ?? 0);
  const approvedNonAdmin = await sql<{ n: string }>(
    `select count(*)::text as n from accounts
     where coalesce(approved, false) = true
       and coalesce(is_admin, false) = false`,
  );
  const teamUserCount = Number(approvedNonAdmin[0]?.n ?? 0);
  if (row.is_admin) {
    return {
      ok: false,
      status: 403,
      message: "관리자 비밀번호는 복구 코드로 바꿀 수 없어요.",
    };
  }
  if (approvedCount <= 1 || teamUserCount < 2) {
    return {
      ok: false,
      status: 403,
      message:
        "복구 코드는 팀 일반 계정이 둘 이상일 때만 쓸 수 있어요. 관리자에게 비밀번호 초기화를 요청해 주세요.",
    };
  }

  await adminSetPassword(row.id, newPassword);
  await pushAdminAlert(
    "password_recovered",
    `${row.username} 비밀번호를 복구 코드로 바꿨어요.`,
    { accountId: row.id, username: row.username },
  );

  return { ok: true, username: row.username };
}

export async function listAdminAlerts(limit = 30): Promise<AdminAlert[]> {
  const rows = await sql<{
    id: string;
    kind: string;
    message: string;
    created_at: string;
    read_at: string | null;
  }>(
    `select id::text, kind, message, created_at::text, read_at::text
     from admin_alerts
     order by created_at desc
     limit $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    message: r.message,
    createdAt: r.created_at,
    readAt: r.read_at,
  }));
}

export async function markAlertsRead(ids?: string[]): Promise<void> {
  if (ids && ids.length > 0) {
    await sql(
      `update admin_alerts set read_at = now()
       where read_at is null and id = any($1::uuid[])`,
      [ids],
    );
    return;
  }
  await sql(
    `update admin_alerts set read_at = now() where read_at is null`,
  );
}

export async function unreadAlertCount(): Promise<number> {
  const rows = await sql<{ n: string }>(
    `select count(*)::text as n from admin_alerts where read_at is null`,
  );
  return Number(rows[0]?.n ?? 0);
}
