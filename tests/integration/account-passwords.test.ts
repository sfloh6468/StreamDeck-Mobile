import "./isolated-database";
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { hashAccountPassword, isAccountPasswordHash, verifyAccountPassword } from "../../server/account-password";

test("account migration, HTTP login/reset, concurrent writes and failed writes are safe", async t => {
  const { pool } = await import("../../server/db");
  const { storage } = await import("../../server/storage");
  const { registerRoutes } = await import("../../server/routes");
  t.after(() => pool.end());
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app);
  app.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
    res.status(500).json({ message: "Request failed" }));
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise<void>(r => { server.close(() => r()); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  async function request(path: string, body?: object, cookie = "", method = "POST") {
    const response = await fetch(base + path, {
      method, headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
  }
  const login = (username: string, password: unknown) => request("/api/auth/login", { username, password });
  async function legacy(username: string, password: string, role = "hotel") {
    const result = await pool.query("INSERT INTO users(username,password,role) VALUES($1,$2,$3) RETURNING id", [username, password, role]);
    return result.rows[0].id as number;
  }
  const supervisor = await legacy("password-supervisor", "old-staff", "supervisor");
  const manager = await legacy("password-manager", "old-manager", "manager");
  const parent = await legacy("password-shared", "parent-secret");
  const sibling = await storage.createUser({ username: "password-shared", password: "sibling-secret", parentUserId: parent });
  const wrong = await login("password-supervisor", "incorrect");
  assert.equal(wrong.status, 401);
  assert.equal((await storage.getUser(supervisor))!.password, "old-staff");
  const staff = await login("password-supervisor", "old-staff");
  assert.equal(staff.status, 200);
  assert.ok(isAccountPasswordHash((await storage.getUser(supervisor))!.password));
  assert.equal(staff.body.password, undefined);
  assert.equal((await login("password-manager", "old-manager")).body.id, manager);
  assert.equal((await login("password-shared", "sibling-secret")).body.id, sibling.id);
  assert.equal((await login("password-shared", "parent-secret")).body.id, parent);
  assert.equal((await login("password-supervisor", {})).status, 400);
  assert.equal((await login("password-supervisor", (await storage.getUser(supervisor))!.password)).status, 401);

  const created = await request("/api/users", { username: "password-created", password: "new-secret", hotelName: "Fixture" }, staff.cookie);
  assert.equal(created.status, 201);
  assert.equal(created.body.password, undefined);
  assert.ok(isAccountPasswordHash((await storage.getUser(created.body.id))!.password));
  assert.equal((await request(`/api/users/${parent}/sub-account`, { password: "parent-secret" }, staff.cookie)).status, 409);
  const sub = await request(`/api/users/${parent}/sub-account`, { password: "sub-secret" }, staff.cookie);
  assert.equal(sub.status, 201);
  assert.equal((await login("password-shared", "sub-secret")).body.id, sub.body.id);
  assert.equal((await request(`/api/users/${parent}/password`, { password: "reset-secret" }, "", "PATCH")).status, 403);
  assert.equal((await request(`/api/users/${parent}/password`, { password: {} }, staff.cookie, "PATCH")).status, 400);
  assert.equal((await request(`/api/users/${parent}/password`, { password: "reset-secret" }, staff.cookie, "PATCH")).status, 200);
  assert.equal((await login("password-shared", "parent-secret")).status, 401);
  assert.equal((await login("password-shared", "reset-secret")).body.id, parent);
  const listings = await request("/api/users", undefined, staff.cookie, "GET");
  assert.equal(listings.status, 200);
  assert.ok(!JSON.stringify(listings.body).includes("$account$"));

  const race = await legacy("password-race", "before");
  assert.deepEqual(await Promise.all([
    storage.upgradeUserPassword(race, "before"), storage.upgradeUserPassword(race, "before"),
  ]), [true, true]);
  await storage.updateUserPassword(race, "after", supervisor);
  assert.equal(await storage.upgradeUserPassword(race, "before"), false);
  assert.ok(await verifyAccountPassword("after", (await storage.getUser(race))!.password));
  const fail = await legacy("password-failure", "unchanged");
  await pool.query(`CREATE FUNCTION reject_password_write() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF OLD.username = 'password-failure' THEN RAISE EXCEPTION 'fixture write failure'; END IF; RETURN NEW; END $$`);
  await pool.query("CREATE TRIGGER reject_password_write BEFORE UPDATE OF password ON users FOR EACH ROW EXECUTE FUNCTION reject_password_write()");
  try {
    assert.equal((await login("password-failure", "unchanged")).status, 500);
    await assert.rejects(storage.updateUserPassword(fail, "lost", supervisor));
    assert.equal((await storage.getUser(fail))!.password, "unchanged");
  } finally {
    await pool.query("DROP TRIGGER reject_password_write ON users");
    await pool.query("DROP FUNCTION reject_password_write()");
  }
  assert.equal((await login("password-failure", "unchanged")).status, 200);
  // Offline accounts are upgraded by the resumable batch command, not just login.
  const dormant = await legacy("password-dormant", "dormant-secret");
  async function migrate() {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, ["--import", "tsx", "scripts/migrate-account-passwords.ts"], { env: process.env, stdio: "pipe" });
      child.once("error", reject);
      child.once("exit", code => code === 0 ? resolve() : reject(new Error(`Migration exited ${code}`)));
    });
  }
  await migrate();
  const migrated = (await storage.getUser(dormant))!.password;
  assert.ok(await verifyAccountPassword("dormant-secret", migrated));
  assert.ok(isAccountPasswordHash(migrated));
  await migrate();
  assert.equal((await storage.getUser(dormant))!.password, migrated);
  assert.equal((await login("password-dormant", "dormant-secret")).status, 200);
  assert.notEqual(await hashAccountPassword("new-secret"), (await storage.getUser(created.body.id))!.password);
});
