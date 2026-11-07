import "./isolated-database";
import test from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";

test("secure code generation preserves old codes and atomically rejects collisions", async t => {
  const child = fork("tests/integration/session-server.ts", [], {
    execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: { ...process.env, SESSION_SECRET: "disposable-code-generation" },
  });
  t.after(async () => {
    const ended = once(child, "exit"); child.kill("SIGKILL"); await ended;
    await pool.end();
  });
  const [ready] = await once(child, "message");
  const base = `http://127.0.0.1:${(ready as { port: number }).port}`;
  const hotel = await storage.createUser({ username: "secure-code-hotel", password: "hotel", role: "hotel" });
  const manager = await storage.createUser({ username: "secure-code-manager", password: "manager", role: "manager" });
  const login = (username: string, password: string) => fetch(`${base}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }),
  });
  const staff = await login(manager.username, "manager");
  const cookie = staff.headers.get("set-cookie")!.split(";")[0];
  const old = await storage.createAccessCodes([{ userId: hotel.id, code: "abcd", durationDays: 1 }]);
  const generated = await fetch(`${base}/api/access-codes/${hotel.id}/generate`, {
    method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ count: 50, durationDays: 3 }),
  });
  assert.equal(generated.status, 201);
  const codes = await generated.json();
  assert.equal(codes.length, 50);
  assert.ok(codes.every((c: { code: string; durationDays: number }) =>
    /^[abcdefghjkmnpqrstuvwxyz23456789]{10}$/.test(c.code) && c.durationDays === 3));
  assert.equal(new Set(codes.map((c: { code: string }) => c.code)).size, 50);
  assert.deepEqual(await storage.getAccessCodeByCode("abcd", hotel.id), old[0]);
  assert.equal((await login(hotel.username, "abcd")).status, 200);
  assert.equal((await login(hotel.username, codes[0].code)).status, 200);
  const before = await storage.getAccessCodesByUserId(hotel.id);
  await assert.rejects(storage.createAccessCodes([
    { userId: hotel.id, code: "fresh-but-rollback", durationDays: 1 },
    { userId: hotel.id, code: "abcd", durationDays: 1 },
  ]), /Duplicate/);
  assert.deepEqual(await storage.getAccessCodesByUserId(hotel.id), before);
  await assert.rejects(storage.createAccessCodes([
    { userId: hotel.id, code: "same-batch", durationDays: 1 },
    { userId: hotel.id, code: "same-batch", durationDays: 1 },
  ]), /Duplicate/);
  const competing = await Promise.allSettled([1, 2].map(() => storage.createAccessCodes([
    { userId: hotel.id, code: "concurrent", durationDays: 1 },
  ])));
  assert.equal(competing.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(competing.filter(r => r.status === "rejected").length, 1);
});
