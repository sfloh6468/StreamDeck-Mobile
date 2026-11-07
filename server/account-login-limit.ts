import { createHash } from "node:crypto";
import type { Request } from "express";
import { pool } from "./db";

export const ACCOUNT_LOGIN_LIMIT = 20;
export const SOURCE_LOGIN_LIMIT = 100;
export const LOGIN_WINDOW_SECONDS = 15 * 60;

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export function accountLoginSource(req: Request): string {
  // Express only honors forwarding headers when trust proxy is explicitly set.
  // Do not trust client-supplied X-Forwarded-For as the IP allowlist does.
  return (req.ip || req.socket.remoteAddress || "unknown").replace(/^::ffff:/, "");
}

export async function consumeAccountLogin(source: string, username: string): Promise<number> {
  // Bound retained identifiers without a per-instance cleanup timer. Locked
  // rows are skipped so cleanup never waits on an active login reservation.
  await pool.query(`DELETE FROM account_login_limits WHERE key IN (
    SELECT key FROM account_login_limits WHERE expires_at <= clock_timestamp()
    ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
  )`);
  // One username budget covers every duplicate hotel account. Never key by a
  // looked-up user ID: absent accounts must consume exactly the same budgets.
  const keys = [digest(`account:${username}`), digest(`source:${source}`)];
  // A single atomic UPSERT reserves both budgets before verification. Sorted
  // keys give concurrent requests a consistent lock order.
  const { rows } = await pool.query<{ key: string; attempts: number; retry: number }>(`
    INSERT INTO account_login_limits AS limits (key, attempts, expires_at)
    SELECT key, 1, clock_timestamp() + $3 * interval '1 second'
    FROM unnest($1::text[]) AS key ORDER BY key
    ON CONFLICT (key) DO UPDATE SET
      attempts = CASE WHEN limits.expires_at <= clock_timestamp() THEN 1
        ELSE LEAST(limits.attempts + 1, $2) END,
      expires_at = CASE WHEN limits.expires_at <= clock_timestamp()
        THEN clock_timestamp() + $3 * interval '1 second' ELSE limits.expires_at END
    RETURNING key, attempts,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM expires_at - clock_timestamp())))::int AS retry
  `, [keys, SOURCE_LOGIN_LIMIT + 1, LOGIN_WINDOW_SECONDS]);
  return Math.max(0, ...rows.map(row =>
    row.attempts > (row.key === keys[0] ? ACCOUNT_LOGIN_LIMIT : SOURCE_LOGIN_LIMIT) ? row.retry : 0));
}
