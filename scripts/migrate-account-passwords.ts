import { storage } from "../server/storage";
import { db, pool } from "../server/db";
import { users } from "../shared/schema";
import { asc, gt } from "drizzle-orm";
import { isAccountPasswordHash } from "../server/account-password";

// Run only after every serving instance understands hashes. Never log credentials.
let cursor = 0;
let upgraded = 0;
let skipped = 0;
try {
  while (true) {
    const batch = await db.select({ id: users.id, password: users.password })
      .from(users).where(gt(users.id, cursor)).orderBy(asc(users.id)).limit(100);
    if (!batch.length) break;
    for (const user of batch) {
      cursor = user.id;
      if (isAccountPasswordHash(user.password)) continue;
      if (user.password.startsWith("$account$")) {
        throw new Error(`Account ${user.id} has an invalid or unsupported hash; reset its password before retrying`);
      }
      if (await storage.upgradeUserPassword(user.id, user.password)) upgraded++;
      else skipped++;
    }
  }
  console.log(`Account migration complete: ${upgraded} upgraded, ${skipped} changed concurrently.`);
} catch {
  console.error("Account password migration failed. No credentials were logged. Correct invalid account data or database availability, then rerun.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
