import session, { type SessionData } from "express-session";
import type { Request } from "express";
import { pool } from "./db";
import { resolveGuestContact } from "./guest-contact";
import pg from "pg";
import type { PoolClient } from "pg";

// Password resets and all admission paths use the same cross-instance lock.
export async function lockAccountSessions(client: PoolClient, userId: number) {
  await client.query("SELECT pg_advisory_xact_lock(7391, $1)", [userId]);
}

export async function revokeAccountSessions(client: PoolClient, userId: number) {
  await client.query("DELETE FROM app_sessions WHERE user_id = $1", [userId]);
}

export class CredentialsChangedError extends Error {
  constructor() { super("Account credentials changed. Please sign in again."); }
}

export const MAX_GUEST_SESSIONS = 5;
// Separate bounded pool: callers waiting for an admission lock must not exhaust
// the application pool needed to validate stays.
export const admissionPool = new pg.Pool({
  connectionString: process.env.DATABASE_URL, max: 4, allowExitOnIdle: true,
});
const expires = (data: SessionData) =>
  data.cookie.expires ? new Date(data.cookie.expires) : new Date(Date.now() + 86400_000);

export function isEndedStay(error: unknown) {
  return error instanceof Error && ["Stay ended", "Your stay has changed. Please sign in again."].includes(error.message);
}

// Only explicit admission creates a session. Late saves/touches from in-flight
// requests cannot resurrect a session that another instance has logged out.
export class PostgresSessionStore extends session.Store {
  get(sid: string, callback: (err: any, session?: SessionData | null) => void) {
    pool.query("SELECT sess FROM app_sessions WHERE sid = $1 AND expire > now()", [sid])
      .then(result => callback(null, result.rows[0]?.sess ?? null), callback);
  }
  set(sid: string, data: SessionData, callback = (_err?: any) => {}) {
    pool.query("UPDATE app_sessions SET sess = $2, expire = $3 WHERE sid = $1 AND expire > now()",
      [sid, JSON.stringify(data), expires(data)]).then(() => callback(), callback);
  }
  touch(sid: string, data: SessionData, callback = (_err?: any) => {}) {
    pool.query("UPDATE app_sessions SET expire = $2 WHERE sid = $1 AND expire > now()", [sid, expires(data)])
      .then(() => callback(), callback);
  }
  destroy(sid: string, callback = (_err?: any) => {}) {
    pool.query("DELETE FROM app_sessions WHERE sid = $1", [sid]).then(() => callback(), callback);
  }
}

export const sessionStore = new PostgresSessionStore();

export async function admitSession(req: Request, identity: { userId: number; role: string; [key: string]: unknown }, expectedCredentialVersion: number) {
  const client = await admissionPool.connect();
  const previousSession = req.session;
  const previousId = req.sessionID;
  try {
    await client.query("BEGIN");
    // All instances and both login paths serialize capacity decisions per account.
    await lockAccountSessions(client, identity.userId);
    const account = await client.query("SELECT credential_version FROM users WHERE id = $1", [identity.userId]);
    if (!account.rows.length || account.rows[0].credential_version !== expectedCredentialVersion) {
      throw new CredentialsChangedError();
    }
    await client.query("DELETE FROM app_sessions WHERE expire <= now()");
    if (identity.role === "hotel") {
      const existing = await client.query(
        "SELECT sid, sess FROM app_sessions WHERE user_id = $1 AND expire > now() AND sid <> $2",
        [identity.userId, req.sessionID]);
      let count = 0;
      for (const row of existing.rows) {
        try {
          await resolveGuestContact(row.sess);
          count++;
        } catch (error) {
          // Keep invalid stay records until expiry so their next request receives
          // the existing 401 response, but they must not consume capacity.
          if (!isEndedStay(error)) throw error;
        }
      }
      if (count >= MAX_GUEST_SESSIONS) {
        await client.query("ROLLBACK");
        return false;
      }
      await resolveGuestContact(identity);
    }
    // Generate fresh context, but delete the old ID in this same transaction.
    // Store.regenerate would delete on another connection, which can wait on
    // our own expiry cleanup lock and cannot roll back a failed replacement.
    req.sessionStore.generate(req);
    Object.assign(req.session, identity);
    await client.query("DELETE FROM app_sessions WHERE sid = $1", [previousId]);
    await client.query("INSERT INTO app_sessions (sid, user_id, sess, expire) VALUES ($1, $2, $3, $4)",
      [req.sessionID, identity.userId, JSON.stringify(req.session), expires(req.session)]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    req.session = previousSession;
    req.sessionID = previousId;
    throw error;
  } finally {
    client.release();
  }
}
