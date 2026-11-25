import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "@/lib/db";

const scrypt = promisify(scryptCb);

export const LOGIN_FAIL_LIMIT = 3;

/** 유일한 관리자 아이디 — 이 계정만 관리자 권한 */
export const ADMIN_USERNAME = "yondew";

function isAdminUsername(username: string): boolean {
  return normalizeUsername(username) === ADMIN_USERNAME;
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

/** 가입 신청은 항상 열림 (yondew만 즉시 관리자·승인, 나머지는 승인 대기) */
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
  const salt = randomBytes(16).toString("hex");
  const passwordHash = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  const name = displayName.trim() || username;
  // 관리자는 yondew만 — 빈 DB 첫 가입자라도 관리자 아님
  const isAdmin = isAdminUsername(username);
  const approved = isAdmin;

  try {
    await sql(
      `insert into accounts
         (id, username, password_hash, salt, display_name, is_admin, approved)
       values ($1::uuid, $2, $3, $4, $5, $6, $7)`,
      [id, username, passwordHash, salt, name, isAdmin, approved],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("이미 있는 아이디예요.");
    }
    throw error;
  }

  const account: Account = {
    id,
    username,
    displayName: name,
    isAdmin,
    approved,
  };

  if (!approved) {
    await pushAdminAlert(
      "signup_pending",
      `${username} 님이 가입 승인을 기다리고 있어요.`,
      { accountId: id, username },
    );
    return { status: "pending", account };
  }
  return { status: "ready", account };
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
  if (!row) {
    return {
      locked: false,
      remaining: LOGIN_FAIL_LIMIT,
      message: "아이디 또는 비밀번호가 달라요.",
    };
  }

  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    return {
      locked: true,
      remaining: 0,
      message: "계정이 잠겼어요. 관리자에게 잠금 해제를 요청하세요.",
    };
  }

  const next = row.failed_attempts + 1;
  if (next >= LOGIN_FAIL_LIMIT) {
    await sql(
      `update accounts
       set failed_attempts = $2, locked_until = now() + interval '100 years'
       where id = $1::uuid`,
      [row.id, next],
    );
    await pushAdminAlert(
      "login_lock",
      `${row.username} 계정이 비밀번호 ${LOGIN_FAIL_LIMIT}회 오류로 잠겼어요.`,
      { accountId: row.id, username: row.username },
    );
    return {
      locked: true,
      remaining: 0,
      message: `비밀번호 ${LOGIN_FAIL_LIMIT}회 오류로 잠겼어요. 관리자에게 알림이 갔어요.`,
    };
  }

  await sql(`update accounts set failed_attempts = $2 where id = $1::uuid`, [
    row.id,
    next,
  ]);
  return {
    locked: false,
    remaining: LOGIN_FAIL_LIMIT - next,
    message: `아이디 또는 비밀번호가 달라요. (${LOGIN_FAIL_LIMIT - next}회 남음)`,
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
      message: "아이디 또는 비밀번호가 달라요.",
    };
  }

  const row = await findAccountRow(username);
  if (!row) {
    return {
      ok: false,
      locked: false,
      message: "아이디 또는 비밀번호가 달라요.",
    };
  }

  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    return {
      ok: false,
      locked: true,
      message: "계정이 잠겼어요. 관리자에게 잠금 해제를 요청하세요.",
    };
  }

  const hashed = await hashPassword(password, row.salt);
  const a = Buffer.from(hashed, "hex");
  const b = Buffer.from(row.password_hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const fail = await recordLoginFailure(username);
    return { ok: false, locked: fail.locked, message: fail.message };
  }

  if (!row.approved) {
    return {
      ok: false,
      locked: false,
      message: "관리자 승인 대기 중이에요. 승인되면 로그인할 수 있어요.",
    };
  }

  await clearLoginFailures(row.id);
  const isAdmin = isAdminUsername(row.username);
  return {
    ok: true,
    account: {
      id: row.id,
      username: row.username,
      displayName: row.display_name || row.username,
      isAdmin,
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
  // DB 플래그와 무관하게 yondew만 관리자
  const isAdmin = isAdminUsername(row.username);
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    isAdmin,
    approved: Boolean(row.approved) || isAdmin,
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
  return rows.map((r) => {
    const isAdmin = isAdminUsername(r.username);
    return {
      id: r.id,
      username: r.username,
      displayName: r.display_name || r.username,
      isAdmin,
      approved: Boolean(r.approved) || isAdmin,
      failedAttempts: r.failed_attempts,
      locked: Boolean(r.locked_until && new Date(r.locked_until).getTime() > now),
      lockedUntil: r.locked_until,
      createdAt: r.created_at,
    };
  });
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
     set password_hash = $2, salt = $3, failed_attempts = 0, locked_until = null
     where id = $1::uuid`,
    [accountId, passwordHash, salt],
  );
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
