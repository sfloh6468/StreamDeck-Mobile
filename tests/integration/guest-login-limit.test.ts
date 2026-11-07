import "./isolated-database";
import assert from "node:assert/strict";
import test from "node:test";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import express from "express";
import { createServer } from "node:http";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";
import { registerRoutes } from "../../server/routes";
import { consumeGuestLogin, GUEST_PAIR_LIMIT, GUEST_IDENTIFIER_LIMIT, GUEST_SOURCE_LIMIT } from "../../server/guest-login-limit";

test("legacy guest limits protect both fallbacks across instances without changing account precedence", async t => {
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
      env: { ...process.env, SESSION_SECRET: "disposable-guest-limit-test" },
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
    const cookie = res.headers.get("set-cookie")?.split(";")[0];
    const body = await res.json();
    // Avoid consuming the hotel's session capacity during successful fixtures.
    if (res.ok && cookie) await fetch(`http://127.0.0.1:${port}/api/auth/logout`, {
      method: "POST", headers: { Cookie: cookie },
    });
    return { status: res.status, body, retry: res.headers.get("retry-after") };
  }
  const reset = () => pool.query("TRUNCATE account_login_limits");
  const hotel = await storage.createUser({ username: "guest-budget-hotel", password: "hotel-password", role: "hotel", pmsEnabled: true });
  const duplicate = await storage.createUser({ username: hotel.username, password: "duplicate-password", role: "hotel" });
  await storage.createAccessCodes([
    { userId: hotel.id, code: "guest-limit-code", durationDays: 1 },
    { userId: duplicate.id, code: "duplicate-code", durationDays: 1 },
  ]);
  await storage.createPmsGuest({
    userId: hotel.id, roomNumber: "003A", guestLastName: "Guest",
    checkOutDate: new Date(Date.now() + 86400000),
  });

  await t.test("malformed requests consume nothing and account successes do not spend guest budgets", async () => {
    await reset();
    assert.equal((await login(a.port, hotel.username, {})).status, 400);
    assert.equal((await pool.query("SELECT key FROM account_login_limits")).rowCount, 0);
    assert.equal((await login(a.port, hotel.username, "hotel-password")).body.id, hotel.id);
    assert.equal((await pool.query("SELECT key FROM account_login_limits")).rowCount, 2);
    assert.equal((await login(b.port, hotel.username, "duplicate-password")).body.id, duplicate.id);
  });
  await t.test("guest credentials still work after account-password budget is exhausted", async () => {
    await reset();
    for (let i = 0; i < 20; i++) await login(a.port, hotel.username);
    assert.equal((await login(b.port, hotel.username, "guest-limit-code")).body.id, hotel.id);
    assert.equal((await login(a.port, hotel.username, "duplicate-code")).body.id, duplicate.id);
    assert.equal((await login(b.port, "003A", "gUeSt")).body.id, hotel.id);
  });
  await t.test("parallel guest reservations have an exact shared boundary and independent modes", async () => {
    await reset();
    for (const kind of ["access-code", "pms"] as const) {
      const results = await Promise.all(Array.from({ length: 45 }, () => consumeGuestLogin(kind, "parallel", "room")));
      assert.equal(results.filter(n => n === 0).length, GUEST_PAIR_LIMIT);
      assert.ok(results.filter(n => n > 0).every(n => n <= 900));
    }
    assert.equal(await consumeGuestLogin("pms", "another-source", "room"), 0);
    assert.equal(await consumeGuestLogin("access-code", "parallel", "another-room"), 0);
    const rows = (await pool.query("SELECT key FROM account_login_limits")).rows;
    assert.ok(rows.every(r => /^[a-f0-9]{64}$/.test(r.key)));
  });
  await t.test("multiple servers block code and PMS guesses, retain limits on restart, and recover", async () => {
    for (const [name, credential] of [[hotel.username, "guest-limit-code"], ["003A", "Guest"]]) {
      await reset();
      await Promise.all(Array.from({ length: GUEST_PAIR_LIMIT }, (_, i) =>
        login(i % 2 ? a.port : b.port, name, "wrong", `192.0.2.${i}`)));
      const blocked = await login(b.port, name, credential, "198.51.100.10");
      assert.equal(blocked.status, 429);
      assert.equal(Number(blocked.retry), blocked.body.retryAfter);
      assert.ok(blocked.body.retryAfter > 0 && blocked.body.retryAfter <= 900);
      const before = (await pool.query("SELECT key, expires_at FROM account_login_limits ORDER BY key")).rows;
      await stop(a.child);
      a = await start();
      assert.equal((await login(a.port, name, credential)).status, 429);
      assert.deepEqual((await pool.query("SELECT key, expires_at FROM account_login_limits ORDER BY key")).rows, before);
      await pool.query("UPDATE account_login_limits SET expires_at = now() - interval '1 second'");
      assert.equal((await login(b.port, name, credential)).body.id, hotel.id);
    }
  });
  await t.test("source rotation and username rotation remain bounded independently", async () => {
    for (const kind of ["access-code", "pms"] as const) {
      await reset();
      const distributed = await Promise.all(Array.from({ length: GUEST_IDENTIFIER_LIMIT + 5 }, (_, i) =>
        consumeGuestLogin(kind, `distributed-${i}`, "same-name")));
      assert.equal(distributed.filter(n => n === 0).length, GUEST_IDENTIFIER_LIMIT);
      await reset();
      const rotating = await Promise.all(Array.from({ length: GUEST_SOURCE_LIMIT + 5 }, (_, i) =>
        consumeGuestLogin(kind, "same-source", `name-${i}`)));
      assert.equal(rotating.filter(n => n === 0).length, GUEST_SOURCE_LIMIT);
    }
  });
  await t.test("blocked access-code checks do not disable PMS, and vice versa", async () => {
    await reset();
    for (let i = 0; i < GUEST_PAIR_LIMIT; i++) await consumeGuestLogin("access-code", "127.0.0.1", "003A");
    assert.equal((await login(a.port, "003A", "Guest")).status, 200);
    for (let i = 0; i < GUEST_PAIR_LIMIT; i++) await consumeGuestLogin("pms", "127.0.0.1", hotel.username);
    assert.equal((await login(b.port, hotel.username, "duplicate-code")).body.id, duplicate.id);
    // Guest budgets do not prevent a valid account password from authenticating.
    for (let i = 0; i < GUEST_PAIR_LIMIT; i++) await consumeGuestLogin("access-code", "127.0.0.1", hotel.username);
    assert.equal((await login(a.port, hotel.username, "hotel-password")).body.id, hotel.id);
  });
  await t.test("guest limiter database failures fail closed rather than running fallbacks", async () => {
    const app = express();
    app.use(express.json());
    const server = createServer(app);
    // Isolate the guest limiter failure from the account limiter using its
    // existing test-only injection; the guest limiter still uses real SQL.
    await registerRoutes(server, app, undefined, async () => 900);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    await pool.query("ALTER TABLE account_login_limits RENAME TO missing_guest_limits");
    try {
      const result = await login(port, hotel.username, "guest-limit-code");
      assert.equal(result.status, 503);
      assert.equal(result.retry, "30");
      assert.equal(result.body.retryAfter, 30);
    } finally {
      await pool.query("ALTER TABLE missing_guest_limits RENAME TO account_login_limits");
      await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
    }
  });
});
