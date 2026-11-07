import "./isolated-database";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { storage } from "../../server/storage";
import { pool } from "../../server/db";
import { roomStore } from "../../server/room-access-store";
import { hashRoomPassword } from "../../server/room-access";
import { sessionStore, admissionPool } from "../../server/session-store";
import { randomUUID } from "node:crypto";

test("sessions and capacity are shared across independent processes and restarts", async t => {
  const children = new Set<ChildProcess>();
  t.after(async () => {
    await Promise.all([...children].map(stop));
    await admissionPool.end();
    await pool.end();
  });
  async function stop(child: ChildProcess) {
    children.delete(child);
    const exited = once(child, "exit");
    child.kill("SIGKILL");
    await exited;
  }
  async function start() {
    const child = fork("tests/integration/session-server.ts", [], {
      execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: { ...process.env, SESSION_SECRET: "disposable-test-session-secret" },
    });
    children.add(child);
    const ready = await new Promise<{ port: number }>((resolve, reject) => {
      child.once("message", msg => resolve(msg as { port: number }));
      child.once("error", reject);
      child.once("exit", code => reject(new Error(`Test server exited: ${code}`)));
    });
    return { child, port: ready.port };
  }
  let a = await start();
  const b = await start();
  async function request(port: number, path: string, cookie = "", body?: unknown) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { cookie, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0] ?? cookie };
  }
  const hotel = await storage.createUser({ username: "session-hotel", password: "legacy", role: "hotel" });
  const other = await storage.createUser({ username: "session-other", password: "legacy", role: "hotel" });
  const manager = await storage.createUser({ username: "session-manager", password: "staff", role: "manager" });
  const room = (await roomStore.create(hotel.id, "101"))!;
  let version = randomUUID();
  await roomStore.change(room.id, null, { version, guestName: "Test Guest",
    passwordHash: await hashRoomPassword("00001234"), expiresAt: new Date(Date.now() + 86400_000) });
  const legacy = { username: hotel.username, password: "legacy" };
  const roomLogin = { hotelId: hotel.id, roomNumber: "101", guestName: "Test Guest", password: "00001234" };
  if (!(await storage.getAllowedIps()).some(ip => ip.ip === "127.0.0.1")) {
    await storage.addAllowedIp({ ip: "127.0.0.1", label: "Session test client" });
  }
  const staff = await request(a.port, "/api/auth/login", "", { username: manager.username, password: "staff" });
  assert.equal(staff.status, 200);
  const guest = await request(a.port, "/api/auth/room-login", "", roomLogin);
  assert.equal(guest.status, 200);
  assert.equal((await request(b.port, "/api/auth/me", guest.cookie)).body.roomAccess.roomNumber, "101");
  await stop(a.child);
  a = await start();
  assert.equal((await request(a.port, "/api/auth/me", guest.cookie)).body.roomAccess.roomNumber, "101");
  assert.equal((await request(a.port, "/api/auth/me", staff.cookie)).body.role, "manager");

  // Eleven parallel attempts on two servers compete for exactly four remaining slots.
  const attempts = await Promise.all(Array.from({ length: 11 }, (_, i) =>
    request(i % 2 ? a.port : b.port, i % 2 ? "/api/auth/login" : "/api/auth/room-login", "", i % 2 ? legacy : roomLogin)));
  assert.equal(attempts.filter(r => r.status === 200).length, 4);
  assert.equal(attempts.filter(r => r.status === 429).length, 7);
  assert.equal((await request(b.port, "/api/auth/login", "", { username: other.username, password: "legacy" })).status, 200);
  const staffLogins = await Promise.all(Array.from({ length: 6 }, () =>
    request(b.port, "/api/auth/login", "", { username: manager.username, password: "staff" })));
  assert.ok(staffLogins.every(r => r.status === 200), "staff is not capped");

  const renewed = await request(b.port, "/api/auth/login", guest.cookie, legacy);
  assert.equal(renewed.status, 200, "re-login at capacity replaces its own slot");
  assert.notEqual(renewed.cookie, guest.cookie);
  assert.equal(renewed.body.guestContact, null, "room context is cleared");
  assert.equal((await request(a.port, "/api/auth/me", guest.cookie)).body, null);
  await request(a.port, "/api/auth/guest-contact", renewed.cookie, { guestName: "Manual Name", roomNumber: "101" });
  assert.equal((await request(b.port, "/api/auth/me", renewed.cookie)).body.guestContact.guestName, "Manual Name");
  const sid = decodeURIComponent(renewed.cookie.slice("connect.sid=".length)).slice(2).split(".")[0];
  const saved = (await pool.query("SELECT sess FROM app_sessions WHERE sid = $1", [sid])).rows[0].sess;
  assert.equal((await request(b.port, "/api/auth/logout", renewed.cookie, {})).status, 200);
  await new Promise<void>((resolve, reject) => sessionStore.set(sid, saved, err => err ? reject(err) : resolve()));
  await new Promise<void>((resolve, reject) => sessionStore.touch(sid, saved, err => err ? reject(err) : resolve()));
  assert.equal((await request(a.port, "/api/auth/me", renewed.cookie)).body, null, "late writes cannot resurrect logout");
  const revoked = await request(a.port, "/api/auth/room-login", "", roomLogin);
  assert.equal(revoked.status, 200, "logout frees shared capacity");

  const replacement = await request(b.port, `/api/room-access/rooms/${room.id}/issue`, staff.cookie,
    { expectedVersion: version, guestName: "Next Guest", expiresAt: new Date(Date.now() + 86400_000).toISOString() });
  assert.equal(replacement.status, 200);
  assert.equal((await request(a.port, "/api/auth/me", revoked.cookie)).status, 401);
  const nextLogin = { ...roomLogin, guestName: "Next Guest", password: replacement.body.password };
  const next = await request(a.port, "/api/auth/room-login", "", nextLogin);
  assert.equal(next.status, 200, "revoked room sessions no longer consume shared capacity");
  const checkout = await request(b.port, `/api/room-access/rooms/${room.id}/checkout`, staff.cookie,
    { expectedVersion: replacement.body.room.version });
  assert.equal(checkout.status, 200);
  assert.equal((await request(a.port, "/api/auth/me", next.cookie)).status, 401);
  await pool.query("UPDATE app_sessions SET expire = now() - interval '1 second' WHERE user_id = $1", [hotel.id]);
  assert.equal((await request(b.port, "/api/auth/me", attempts.find(r => r.status === 200)!.cookie)).body, null);
  const fresh = await Promise.all(Array.from({ length: 6 }, (_, i) => request(i % 2 ? a.port : b.port, "/api/auth/login", "", legacy)));
  assert.equal(fresh.filter(r => r.status === 200).length, 5, "expired sessions free all slots");
  assert.equal(fresh.filter(r => r.status === 429).length, 1);
  const survivor = fresh.find(r => r.status === 200)!;
  const sameCookieRace = await Promise.all([
    request(a.port, "/api/auth/login", survivor.cookie, legacy),
    request(b.port, "/api/auth/login", survivor.cookie, legacy),
  ]);
  assert.deepEqual(sameCookieRace.map(r => r.status).sort(), [200, 429], "one old ID cannot create two slots");
  const winner = sameCookieRace.find(r => r.status === 200)!;
  await pool.query(`CREATE FUNCTION fail_session_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'injected session insertion failure'; END $$;
    CREATE TRIGGER fail_session_insert BEFORE INSERT ON app_sessions
    FOR EACH ROW EXECUTE FUNCTION fail_session_insert()`);
  try {
    assert.equal((await request(a.port, "/api/auth/login", winner.cookie, legacy)).status, 500);
    assert.equal((await request(b.port, "/api/auth/me", winner.cookie)).body.id, hotel.id,
      "failed replacement rolls back deletion of the original session");
  } finally {
    await pool.query("DROP TRIGGER fail_session_insert ON app_sessions; DROP FUNCTION fail_session_insert()");
  }
});
