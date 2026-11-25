import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "@/lib/db";

const scrypt = promisify(scryptCb);

export type Account = {
  id: string;
  username: string;
  displayName: string;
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

export async function createAccount(
  usernameRaw: string,
  password: string,
  displayName = "",
): Promise<Account> {
  const usernameError = validateUsername(usernameRaw);
  if (usernameError) throw new Error(usernameError);
  const passwordError = validatePassword(password);
  if (passwordError) throw new Error(passwordError);

  const username = normalizeUsername(usernameRaw);
  const salt = randomBytes(16).toString("hex");
  const passwordHash = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  const name = displayName.trim() || username;

  try {
    await sql(
      `insert into accounts (id, username, password_hash, salt, display_name)
       values ($1::uuid, $2, $3, $4, $5)`,
      [id, username, passwordHash, salt, name],
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new Error("이미 있는 아이디예요.");
    }
    throw error;
  }

  return { id, username, displayName: name };
}

export async function verifyAccount(
  usernameRaw: string,
  password: string,
): Promise<Account | null> {
  const username = normalizeUsername(usernameRaw);
  if (!username || !password) return null;

  const rows = await sql<{
    id: string;
    username: string;
    display_name: string;
    password_hash: string;
    salt: string;
  }>(
    `select id::text, username, display_name, password_hash, salt
     from accounts
     where lower(username) = $1
     limit 1`,
    [username],
  );
  const row = rows[0];
  if (!row) return null;

  const hashed = await hashPassword(password, row.salt);
  const a = Buffer.from(hashed, "hex");
  const b = Buffer.from(row.password_hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
  };
}

export function accountSub(id: string): string {
  return `user:${id}`;
}

const ADMIN_USER = "admin";
const ADMIN_PASS = "1234";
let adminSeedPromise: Promise<void> | undefined;

/** 테스트용 admin / 1234 — 없을 때만 생성 */
export async function ensureAdminAccount(): Promise<void> {
  if (!adminSeedPromise) {
    adminSeedPromise = (async () => {
      const existing = await sql(
        `select 1 as ok from accounts where lower(username) = $1 limit 1`,
        [ADMIN_USER],
      );
      if (existing.length > 0) return;

      const salt = randomBytes(16).toString("hex");
      const passwordHash = await hashPassword(ADMIN_PASS, salt);
      const id = crypto.randomUUID();
      try {
        await sql(
          `insert into accounts (id, username, password_hash, salt, display_name)
           values ($1::uuid, $2, $3, $4, $5)`,
          [id, ADMIN_USER, passwordHash, salt, "admin"],
        );
      } catch {
        // 동시 생성 race면 무시
      }
    })().catch((error: unknown) => {
      adminSeedPromise = undefined;
      throw error;
    });
  }
  await adminSeedPromise;
}
