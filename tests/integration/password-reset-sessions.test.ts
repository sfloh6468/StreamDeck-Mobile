import "./isolated-database";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";
import { admissionPool, sessionStore } from "../../server/session-store";
import { verifyAccountPassword } from "../../server/account-password";
import { roomStore } from "../../server/room-access-store";
import { hashRoomPassword } from "../../server/room-access";
import { randomUUID } from "node:crypto";

test("atomic password reset revokes sessions and fences late admission across processes", async t => {
  const children: ChildProcess[] = [];
  t.after(async () => {
    await Promise.all(children.map(async child => {
      const ended = once(child, "exit"); child.kill("SIGKILL"); await ended;
    }));
    await admissionPool.end();
    await pool.end();
  });
  async function start() {
    const child = fork("tests/integration/session-server.ts", [], {
      execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: { ...process.env, SESSION_SECRET: "disposable-reset-test-secret" },
    });
    children.push(child);
    const [ready] = await once(child, "message");
    return { child, port: (ready as { port: number }).port };
  }
  const a = await start(), b = await start();
  async function request(port: number, path: string, cookie = "", body?: unknown, method = body ? "POST" : "GET") {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method, headers: { cookie, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0] ?? cookie };
  }
  const login = (port: number, username: string, password: string) =>
    request(port, "/api/auth/login", "", { username, password });
  const supervisor = await storage.createUser({ username: "reset-actor", password: "actor", role: "supervisor" });
  const staff = await login(a.port, supervisor.username, "actor");
  assert.equal(staff.status, 200);
  const reset = (id: number, password: string, cookie = staff.cookie) =>
    request(b.port, `/api/users/${id}/password`, cookie, { password }, "PATCH");
  const unrelated = await storage.createUser({ username: "reset-unrelated", password: "other", role: "manager" });
  const other = await login(a.port, unrelated.username, "other");
  assert.equal((await reset(unrelated.id, "blocked", other.cookie)).status, 403);
  assert.equal((await reset(2147483647, "missing")).status, 404);
  const auditRows = async (target: number) =>
    (await pool.query("SELECT * FROM password_reset_audits WHERE target_account_id = $1", [target])).rows;
  assert.equal((await auditRows(unrelated.id)).length, 0);
  assert.equal((await auditRows(2147483647)).length, 0);
  const auditPath = "/api/users/password-reset-audits";
  assert.equal((await request(a.port, auditPath)).status, 403);
  assert.equal((await request(a.port, auditPath, other.cookie)).status, 403);
  assert.equal((await request(a.port, `${auditPath}?before=invalid`, staff.cookie)).status, 400);

  for (const role of ["supervisor", "manager", "hotel"]) {
    await t.test(`${role}: existing and delayed sessions cannot survive reset`, async () => {
      const user = await storage.createUser({ username: `reset-${role}`, password: "before", role });
      const first = await login(a.port, user.username, "before");
      const second = await login(b.port, user.username, "before");
      assert.equal(first.status, 200); assert.equal(second.status, 200);
      const saved = (await pool.query("SELECT sid, sess FROM app_sessions WHERE user_id = $1", [user.id])).rows;
      const armed = once(a.child, "message"); a.child.send("pause-admission"); await armed;
      const paused = once(a.child, "message");
      const pendingLogin = login(a.port, user.username, "before");
      assert.equal((await paused)[0], "admission-paused");
      assert.equal((await reset(user.id, "after")).status, 200);
      const rows = await auditRows(user.id);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].actor_account_id, supervisor.id);
      assert.equal(rows[0].outcome, "success");
      assert.ok(rows[0].occurred_at instanceof Date);
      assert.equal((await request(a.port, auditPath, first.cookie)).status, 403);
      a.child.send("release-admission");
      assert.equal((await pendingLogin).status, 401, "verified old credentials cannot admit after reset");
      for (const row of saved) {
        await new Promise<void>((resolve, reject) => sessionStore.set(row.sid, row.sess, e => e ? reject(e) : resolve()));
        await new Promise<void>((resolve, reject) => sessionStore.touch(row.sid, row.sess, e => e ? reject(e) : resolve()));
      }
      assert.equal((await request(a.port, "/api/auth/me", first.cookie)).body, null);
      assert.equal((await request(b.port, "/api/auth/me", second.cookie)).body, null);
      assert.equal((await login(b.port, user.username, "before")).status, 401);
      assert.equal((await login(a.port, user.username, "after")).status, 200);
      assert.equal((await request(b.port, "/api/auth/me", other.cookie)).body.id, unrelated.id);
      assert.equal((await request(a.port, "/api/auth/me", staff.cookie)).body.id, supervisor.id);
    });
  }

  await t.test("hotel reset revokes all guest paths, fences room login, and preserves child accounts", async () => {
    const hotel = await storage.createUser({ username: "reset-guest-paths", password: "hotel", role: "hotel", pmsEnabled: true });
    const child = await storage.createUser({ username: hotel.username, password: "child", parentUserId: hotel.id });
    const childLogin = await login(a.port, child.username, "child");
    await storage.createAccessCodes([{ userId: hotel.id, code: "reset-code", durationDays: 1 }]);
    await storage.createPmsGuest({ userId: hotel.id, roomNumber: "Reset101", guestLastName: "Guest",
      checkOutDate: new Date(Date.now() + 86400_000) });
    const room = (await roomStore.create(hotel.id, "Reset101"))!;
    // Use a non-PMS manual room account for room-pass admission.
    const manual = await storage.createUser({ username: "reset-room-path", password: "manual", role: "hotel" });
    const manualRoom = (await roomStore.create(manual.id, "101"))!;
    await roomStore.change(manualRoom.id, null, { version: randomUUID(), guestName: "Room Guest",
      passwordHash: await hashRoomPassword("00001234"), expiresAt: new Date(Date.now() + 86400_000) });
    const roomBody = { hotelId: manual.id, roomNumber: "101", guestName: "Room Guest", password: "00001234" };
    const code = await login(a.port, hotel.username, "reset-code");
    const pms = await login(b.port, room.roomNumber, "Guest");
    const roomSession = await request(a.port, "/api/auth/room-login", "", roomBody);
    assert.equal(code.status, 200); assert.equal(pms.status, 200); assert.equal(roomSession.status, 200);
    const armed = once(a.child, "message"); a.child.send("pause-admission"); await armed;
    const paused = once(a.child, "message");
    const pendingRoom = request(a.port, "/api/auth/room-login", "", roomBody);
    await paused;
    assert.equal((await reset(manual.id, "manual")).status, 200, "same-password resets still revoke");
    a.child.send("release-admission");
    assert.equal((await pendingRoom).status, 401);
    assert.equal((await reset(hotel.id, "new-hotel")).status, 200);
    for (const session of [code, pms, roomSession]) {
      assert.equal((await request(b.port, "/api/auth/me", session.cookie)).body, null);
    }
    assert.equal((await request(b.port, "/api/auth/me", childLogin.cookie)).body.id, child.id);
    assert.equal((await login(a.port, hotel.username, "reset-code")).status, 200);
    assert.equal((await login(b.port, room.roomNumber, "Guest")).status, 200);
    assert.equal((await request(a.port, "/api/auth/room-login", "", roomBody)).status, 200);
  });

  await t.test("revocation failure rolls back password and version as well as session deletion", async () => {
    const before = (await storage.getUser(unrelated.id))!;
    await pool.query(`CREATE FUNCTION reject_reset_delete() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected revocation failure'; END $$;
      CREATE TRIGGER reject_reset_delete BEFORE DELETE ON app_sessions
      FOR EACH ROW EXECUTE FUNCTION reject_reset_delete()`);
    try {
      assert.equal((await reset(unrelated.id, "must-not-stick")).status, 500);
      assert.equal((await auditRows(unrelated.id)).length, 0);
      const after = (await storage.getUser(unrelated.id))!;
      assert.equal(after.password, before.password);
      assert.equal(after.credentialVersion, before.credentialVersion);
      assert.equal((await request(a.port, "/api/auth/me", other.cookie)).body.id, unrelated.id);
      assert.ok(await verifyAccountPassword("other", after.password));
    } finally {
      await pool.query("DROP TRIGGER reject_reset_delete ON app_sessions; DROP FUNCTION reject_reset_delete()");
    }
  });

  await t.test("failure after audit insertion rolls back the audit, password and sessions", async () => {
    const before = (await storage.getUser(unrelated.id))!;
    // Deferred failure occurs at COMMIT, after the success entry was inserted.
    await pool.query(`CREATE FUNCTION reject_audit_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected audit commit failure'; END $$;
      CREATE CONSTRAINT TRIGGER reject_audit_commit AFTER INSERT ON password_reset_audits
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_audit_commit()`);
    try {
      assert.equal((await reset(unrelated.id, "must-not-stick")).status, 500);
      assert.equal((await auditRows(unrelated.id)).length, 0);
      const after = (await storage.getUser(unrelated.id))!;
      assert.equal(after.password, before.password);
      assert.equal(after.credentialVersion, before.credentialVersion);
      assert.equal((await request(a.port, "/api/auth/me", other.cookie)).body.id, unrelated.id);
    } finally {
      await pool.query("DROP TRIGGER reject_audit_commit ON password_reset_audits; DROP FUNCTION reject_audit_commit()");
    }
  });

  await t.test("supervisor reads are minimal, paginated and retention limited", async () => {
    const guest = await storage.createUser({ username: "audit-reader-guest", password: "guest", role: "hotel" });
    const guestSession = await login(a.port, guest.username, "guest");
    assert.equal((await request(a.port, auditPath, guestSession.cookie)).status, 403);
    await assert.rejects(storage.updateUserPassword(guest.id, "blocked", unrelated.id));
    await pool.query(`INSERT INTO password_reset_audits(actor_account_id, target_account_id, occurred_at)
      VALUES ($1, $2, now() - interval '91 days')`, [supervisor.id, guest.id]);
    await pool.query(`INSERT INTO password_reset_audits(actor_account_id, target_account_id)
      SELECT $1, $2 FROM generate_series(1, 101)`, [supervisor.id, guest.id]);
    const first = await request(a.port, auditPath, staff.cookie);
    assert.equal(first.status, 200);
    assert.equal(first.body.entries.length, 100);
    for (const entry of first.body.entries) {
      assert.deepEqual(Object.keys(entry).sort(), ["actorAccountId", "id", "occurredAt", "outcome", "targetAccountId"]);
      assert.ok(Date.parse(entry.occurredAt) > Date.now() - 90 * 86400_000);
    }
    const next = await request(a.port, `${auditPath}?before=${first.body.nextBefore}`, staff.cookie);
    assert.ok(next.body.entries.length > 0);
    assert.ok(next.body.entries.every((entry: { id: number }) => entry.id < first.body.nextBefore));
    assert.ok(next.body.entries.every((entry: { occurredAt: string }) => Date.parse(entry.occurredAt) > Date.now() - 90 * 86400_000));
    await storage.purgePasswordResetAudits();
    assert.equal((await auditRows(guest.id)).length, 101);
    await storage.deleteUser(guest.id);
    assert.equal((await auditRows(guest.id)).length, 101, "account deletion preserves evidence");
  });

  await t.test("supervisor can revoke sessions without changing the password", async () => {
    const target = await storage.createUser({ username: "revoke-only", password: "unchanged", role: "hotel" });
    const old = await login(a.port, target.username, "unchanged");
    const revoke = (id: string | number, cookie = staff.cookie) =>
      request(b.port, `/api/users/${id}/sign-out`, cookie, {}, "POST");
    assert.equal((await revoke(target.id, other.cookie)).status, 403);
    assert.equal((await revoke(target.id, "")).status, 403);
    assert.equal((await revoke("bad")).status, 400);
    assert.equal((await revoke(2147483647)).status, 404);
    const before = await storage.getUser(target.id);
    const armed = once(a.child, "message"); a.child.send("pause-admission"); await armed;
    const paused = once(a.child, "message");
    const pending = login(a.port, target.username, "unchanged");
    await paused;
    assert.equal((await revoke(target.id)).status, 200);
    a.child.send("release-admission");
    assert.equal((await pending).status, 401);
    assert.equal((await request(a.port, "/api/auth/me", old.cookie)).body, null);
    assert.equal((await storage.getUser(target.id))!.password, before!.password);
    assert.equal((await login(b.port, target.username, "unchanged")).status, 200);
    assert.equal((await request(a.port, "/api/auth/me", other.cookie)).body.id, unrelated.id);
    assert.equal((await auditRows(target.id)).length, 0, "sign-out is not a password reset");
    const self = await storage.createUser({ username: "revoke-self", password: "same", role: "supervisor" });
    const selfSession = await login(a.port, self.username, "same");
    const result = await revoke(self.id, selfSession.cookie);
    assert.equal(result.status, 200);
    assert.equal(result.body.signedOut, true);
    assert.equal(result.cookie, "connect.sid=");
    assert.equal((await request(a.port, "/api/auth/me", selfSession.cookie)).body, null);
    assert.equal((await login(a.port, self.username, "same")).status, 200);
  });

  await t.test("self-reset clears cookie and every supervisor session", async () => {
    const second = await login(b.port, supervisor.username, "actor");
    const result = await reset(supervisor.id, "new-actor");
    assert.equal(result.status, 200);
    assert.equal(result.body.signedOut, true);
    assert.equal(result.cookie, "connect.sid=");
    const rows = await auditRows(supervisor.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].actor_account_id, supervisor.id);
    assert.equal(rows[0].target_account_id, supervisor.id);
    assert.equal(rows[0].outcome, "success");
    assert.equal((await request(a.port, "/api/auth/me", staff.cookie)).body, null);
    assert.equal((await request(b.port, "/api/auth/me", second.cookie)).body, null);
    assert.equal((await login(a.port, supervisor.username, "actor")).status, 401);
    assert.equal((await login(b.port, supervisor.username, "new-actor")).status, 200);
  });
});
