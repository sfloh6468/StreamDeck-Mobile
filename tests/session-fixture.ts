import session from "express-session";
import type { Request } from "express";

// Database-backed throttling has separate real-database, multi-process tests.
export const accountLoginLimitFixture = async () => 0;

// Browser/unit fixtures deliberately cannot connect to any database.
// Persistence and capacity are covered by the owned-cluster integration suite.
export function sessionFixture() {
  return {
    store: new session.MemoryStore(),
    async admit(req: Request, identity: { userId: number; role: string; [key: string]: unknown }) {
      await new Promise<void>((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
      Object.assign(req.session, identity);
      await new Promise<void>((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
      return true;
    },
  };
}
