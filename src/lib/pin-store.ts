import { sql } from "@/lib/db";
import { hashPin, isFourDigitPin, randomSalt } from "@/lib/pin";

export async function pinConfigured(
  ownerSub: string,
  stage: string,
): Promise<boolean> {
  const rows = await sql<{ n: number | string }>(
    `select count(*)::int as n from app_pin
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function setupPin(
  ownerSub: string,
  stage: string,
  pin: string,
): Promise<void> {
  if (!isFourDigitPin(pin)) throw new Error("숫자 4자리를 입력해 주세요.");
  if (await pinConfigured(ownerSub, stage)) {
    throw new Error("이미 PIN이 설정돼 있어요.");
  }
  const salt = randomSalt();
  const pinHash = await hashPin(pin, salt);
  await sql(
    `insert into app_pin (owner_sub, stage, pin_hash, salt)
     values ($1, $2, $3, $4)`,
    [ownerSub, stage, pinHash, salt],
  );
}

export async function verifyPin(
  ownerSub: string,
  stage: string,
  pin: string,
): Promise<boolean> {
  if (!isFourDigitPin(pin)) return false;
  const rows = await sql<{ pin_hash: string; salt: string }>(
    `select pin_hash, salt from app_pin
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage],
  );
  const row = rows[0];
  if (!row) return false;
  const hashed = await hashPin(pin, row.salt);
  return hashed === row.pin_hash;
}

export async function changePin(
  ownerSub: string,
  stage: string,
  current: string,
  next: string,
): Promise<void> {
  if (!(await verifyPin(ownerSub, stage, current))) {
    throw new Error("지금 PIN이 틀려요.");
  }
  if (!isFourDigitPin(next)) throw new Error("숫자 4자리를 입력해 주세요.");
  const salt = randomSalt();
  const pinHash = await hashPin(next, salt);
  await sql(
    `update app_pin
     set pin_hash = $3, salt = $4, updated_at = now()
     where owner_sub = $1 and stage = $2`,
    [ownerSub, stage, pinHash, salt],
  );
}
