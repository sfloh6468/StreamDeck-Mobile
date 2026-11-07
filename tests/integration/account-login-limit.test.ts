import "./isolated-database";
import assert from "node:assert/strict";
import test from "node:test";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";
import { consumeAccountLogin, ACCOUNT_LOGIN_LIMIT, SOURCE_LOGIN_LIMIT } from "../../server/account-login-limit";

test("account limits are atomic, shared across processes, private and recoverable", async t => {
  const children = new Set<ChildProcess>();
  async function stop(child: ChildProcess) {
    children.delete(child);
    const done = once(child, "exit");
    child.kill("SIGKILL");
    await done;
  }
  t.after(async () => {
    await Promise.all([...children].map(stop));
    await pool.end();
  });
  async function start() {
    const child = fork("tests/integration/session-server.ts", [], {
      execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: { ...process.env, SESSION_SECRET: "disposable-limit-test" },
    });
    children.add(child);
    const port = await new Promise<number>((resolve, reject) => {
      child.once("message", msg => resolve((msg as { port: number }).port));
      child.once("error", reject);
      child.once("exit", () => reject(new Error("Server exited before ready")));
    });
    return { child, port };
  }
  let a = await start();
  const b = await start();
  async function login(port: number, username: string, password: unknown = "wrong", forwarded = "") {
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": forwarded },
      body: JSON.stringify({ username, password }),
    });
    return { status: res.status, body: await res.json(), retry: res.headers.get("retry-after") };
  }
  const reset = () => pool.query("TRUNCATE account_login_limits");
  await reset();
  const staff = await storage.createUser({ username: "limited-staff", password: "correct", role: "manager" });
  const parent = await storage.createUser({ username: "limited-hotel", password: "parent-secret", role: "hotel", pmsEnabled: true });
  const sibling = await storage.createUser({ username: parent.username, password: "sibling-secret", parentUserId: parent.id });

  await t.test("malformed input consumes nothing", async () => {
    assert.equal((await login(a.port, staff.username, {})).status, 400);
    assert.equal((await pool.query("SELECT * FROM account_login_limits")).rowCount, 0);
  });
  await t.test("parallel processes enforce exact boundary and restart does not reset it", async () => {
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) =>
      login(i % 2 ? a.port : b.port, staff.username, "wrong", `192.0.2.${i}`)));
    assert.equal(results.filter(r => r.status === 401).length, ACCOUNT_LOGIN_LIMIT);
    assert.equal(results.filter(r => r.status === 429).length, 10);
    const blocked = await login(b.port, staff.username, "correct");
    assert.equal(blocked.status, 429);
    assert.equal(Number(blocked.retry), blocked.body.retryAfter);
    assert.ok(blocked.body.retryAfter > 0 && blocked.body.retryAfter <= 900);
    const before = await pool.query("SELECT key, expires_at FROM account_login_limits ORDER BY key");
    await stop(a.child);
    a = await start();
    assert.equal((await login(a.port, staff.username, "correct")).status, 429);
    assert.deepEqual((await pool.query("SELECT key, expires_at FROM account_login_limits ORDER BY key")).rows, before.rows);
    await pool.query("UPDATE account_login_limits SET expires_at = now() - interval '1 second'");
    assert.equal((await login(a.port, staff.username, "correct")).body.id, staff.id);
  });
  await t.test("unknown names receive the same limits and response shape", async () => {
    await reset();
    for (let i = 0; i < ACCOUNT_LOGIN_LIMIT; i++) {
      assert.equal((await login(a.port, "absent-account")).status, 401);
    }
    const result = await login(b.port, "absent-account");
    assert.equal(result.status, 429);
    assert.match(result.body.message, /^Too many sign-in attempts/);
    assert.equal(Number(result.retry), result.body.retryAfter);
    assert.ok((await pool.query("SELECT key FROM account_login_limits")).rows.every(r => /^[a-f0-9]{64}$/.test(r.key)));
  });
  await t.test("account budget spans sources; source budget spans usernames", async () => {
    await reset();
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => consumeAccountLogin(`source-${i}`, "distributed")));
    assert.equal(results.filter(n => n === 0).length, ACCOUNT_LOGIN_LIMIT);
    await reset();
    const sourceResults = await Promise.all(Array.from({ length: SOURCE_LOGIN_LIMIT + 10 }, (_, i) =>
      consumeAccountLogin("127.0.0.1", `rotating-${i}`)));
    assert.equal(sourceResults.filter(n => n === 0).length, SOURCE_LOGIN_LIMIT);
    assert.equal((await login(a.port, "another-new-name", "wrong", "198.51.100.5")).status, 429);
  });
  await t.test("duplicate passwords work, share a budget, and guest fallbacks remain usable", async () => {
    await reset();
    assert.equal((await login(a.port, parent.username, "parent-secret")).body.id, parent.id);
    assert.equal((await login(b.port, parent.username, "sibling-secret")).body.id, sibling.id);
    for (let i = 2; i < ACCOUNT_LOGIN_LIMIT; i++) await login(a.port, parent.username);
    assert.equal((await login(a.port, parent.username, "parent-secret")).status, 429);
    assert.equal((await login(b.port, parent.username, "sibling-secret")).status, 429);
    await storage.createAccessCodes([{ userId: parent.id, code: "limit-guest-code", durationDays: 1 }]);
    assert.equal((await login(b.port, parent.username, "limit-guest-code")).status, 200);
    await storage.createPmsGuest({
      userId: parent.id, roomNumber: "limit-room", guestLastName: "Guest",
      checkOutDate: new Date(Date.now() + 86400000),
    });
    for (let i = 0; i < ACCOUNT_LOGIN_LIMIT; i++) await consumeAccountLogin("pms-source", "limit-room");
    assert.equal((await login(a.port, "limit-room", "Guest")).status, 200);
    assert.equal((await login(a.port, "limit-room", "wrong")).status, 429);
  });
  await t.test("database failures fail closed with a retry response", async () => {
    await pool.query("ALTER TABLE account_login_limits RENAME TO unavailable_account_login_limits");
    try {
      const result = await login(b.port, staff.username, "correct");
      assert.equal(result.status, 503);
      assert.equal(result.retry, "30");
    } finally {
      await pool.query("ALTER TABLE unavailable_account_login_limits RENAME TO account_login_limits");
    }
  });
});
