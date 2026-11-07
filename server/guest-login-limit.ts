import { createHash } from "node:crypto";
import { pool } from "./db";

export type GuestLoginKind = "access-code" | "pms";
export const GUEST_PAIR_LIMIT = 30;
export const GUEST_IDENTIFIER_LIMIT = 300;
export const GUEST_SOURCE_LIMIT = 300;
export const GUEST_WINDOW_SECONDS = 15 * 60;

/** Separate namespaces in the existing shared limiter table; never retain credentials. */
export async function consumeGuestLogin(kind: GuestLoginKind, source: string, username: string): Promise<number> {
  const digest = (parts: string[]) => createHash("sha256").update(JSON.stringify(["legacy-guest", kind, ...parts])).digest("hex");
  const budgets = [
    { key: digest(["pair", source, username]), limit: GUEST_PAIR_LIMIT },
    { key: digest(["identifier", username]), limit: GUEST_IDENTIFIER_LIMIT },
    { key: digest(["source", source]), limit: GUEST_SOURCE_LIMIT },
  ];
  await pool.query(`DELETE FROM account_login_limits WHERE key IN (
    SELECT key FROM account_login_limits WHERE expires_at <= clock_timestamp()
    ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
  )`);
  const { rows } = await pool.query<{ key: string; attempts: number; retry: number }>(`
    INSERT INTO account_login_limits AS limits (key, attempts, expires_at)
    SELECT key, 1, clock_timestamp() + $2 * interval '1 second'
    FROM unnest($1::text[]) AS key ORDER BY key
    ON CONFLICT (key) DO UPDATE SET
      attempts = CASE WHEN limits.expires_at <= clock_timestamp() THEN 1
        ELSE LEAST(limits.attempts + 1, $3) END,
      expires_at = CASE WHEN limits.expires_at <= clock_timestamp()
        THEN clock_timestamp() + $2 * interval '1 second' ELSE limits.expires_at END
    RETURNING key, attempts,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM expires_at - clock_timestamp())))::int AS retry
  `, [budgets.map(b => b.key), GUEST_WINDOW_SECONDS, Math.max(...budgets.map(b => b.limit)) + 1]);
  return Math.max(0, ...rows.map(row =>
    row.attempts > budgets.find(b => b.key === row.key)!.limit ? row.retry : 0));
}
