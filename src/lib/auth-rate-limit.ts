import { sql } from "@/lib/db";

/**
 * 클라이언트 IP. 플랫폼 엣지가 직접 세팅하는 헤더를 우선 쓰고,
 * x-forwarded-for는 맨 앞 값이 요청자가 임의로 넣을 수 있으므로 맨 뒤 값을 쓴다.
 */
export function clientKey(request: Request): string {
  const platformIp =
    request.headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim() ||
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("fly-client-ip")?.trim() ||
    request.headers.get("x-real-ip")?.trim();
  if (platformIp) return platformIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  return "unknown";
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number };

/** DB 기반 고정 윈도우 제한. 재배포·여러 인스턴스에서도 같은 카운터를 본다. */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  if (Math.random() < 0.01) {
    await sql(`delete from auth_rate_limits where reset_at < now() - interval '1 day'`);
  }

  const rows = await sql<{ hits: number; retry_after: number }>(
    `insert into auth_rate_limits (key, hits, reset_at)
     values ($1, 1, now() + make_interval(secs => $2::double precision / 1000))
     on conflict (key) do update set
       hits = case when auth_rate_limits.reset_at <= now()
                   then 1 else auth_rate_limits.hits + 1 end,
       reset_at = case when auth_rate_limits.reset_at <= now()
                       then excluded.reset_at else auth_rate_limits.reset_at end
     returning hits,
       greatest(1, ceil(extract(epoch from (reset_at - now()))))::int as retry_after`,
    [key, windowMs],
  );

  const row = rows[0];
  if (!row || row.hits <= limit) return { ok: true };
  return { ok: false, retryAfterSec: row.retry_after };
}

export async function clearRateLimit(key: string): Promise<void> {
  await sql(`delete from auth_rate_limits where key = $1`, [key]);
}
