import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import { sessionFixture, accountLoginLimitFixture } from "../tests/session-fixture";
import { hashAccountPassword } from "./account-password";

test("real signed-in service routes isolate contact context, PMS stays and hotel settings", async () => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = "postgresql://fixture:fixture@127.0.0.1:1/never_connect";
  const { storage } = await import("./storage");
  const { registerRoutes } = await import("./routes");
  process.env.NODE_ENV = "production";
  const guardApp = express();
  await assert.rejects(
    registerRoutes(createServer(guardApp), guardApp, sessionFixture(), accountLoginLimitFixture),
    /only permitted in tests/,
  );
  await assert.rejects(
    registerRoutes(createServer(guardApp), guardApp, sessionFixture(), undefined, async () => 0),
    /Guest login limiter overrides are only permitted in tests/,
  );
  process.env.NODE_ENV = "test";
  const originals = new Map<string, unknown>();
  for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(storage))) {
    if (key === "constructor") continue;
    originals.set(key, (storage as any)[key]);
    (storage as any)[key] = async () => { throw new Error(`Forbidden fixture DB call: ${key}`); };
  }
  const users: any[] = [
    { id: 101, username: "supervisor", role: "supervisor" },
    { id: 102, username: "hotel", role: "hotel" },
    { id: 103, username: "other", role: "hotel" },
    { id: 104, username: "sub", role: "hotel", parentUserId: 102 },
    { id: 105, username: "pms-hotel", role: "hotel", pmsEnabled: true },
  ].map(u => ({ ...u, isActive: true, password: "secret-fixture-only" }));
  for (const user of users) user.password = await hashAccountPassword(user.password);
  const stay: any = { id: 10, userId: 105, roomNumber: "001A", guestLastName: "Loh", reservationId: "stay-A", isActive: true, checkInDate: new Date("2026-01-01") };
  const buttons: any[] = [];
  Object.assign(storage, {
    getUserByUsername: async () => users[0],
    getUsersByUsername: async (name: string) => users.filter(u => u.username === name),
    getUser: async (id: number) => users.find(u => u.id === id),
    getAllowedIps: async () => [],
    getAccessCodeByCode: async () => undefined,
    getPmsEnabledUsers: async () => [users[4]],
    getPmsGuestByRoomAndName: async (id: number, room: string, name: string) =>
      id === 105 && room === stay.roomNumber && name === stay.guestLastName && stay.isActive ? stay : undefined,
    getPmsGuestsByUserId: async (id: number) => id === 105 && stay.isActive ? [stay] : [],
    getServiceButtonsByUserId: async (id: number) => buttons.filter(b => b.userId === id),
    createServiceButton: async (data: object) => { const b = { id: buttons.length + 1, ...data }; buttons.push(b); return b; },
    updateServiceButton: async (id: number, data: object) => Object.assign(buttons.find(b => b.id === id)!, data),
    updateUserWebrtc: async (id: number, data: object) => Object.assign(users.find(u => u.id === id)!, data),
  });
  const app = express(); app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app, sessionFixture(), accountLoginLimitFixture, async () => 0);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const request = (path: string, cookie = "", method = "GET", body?: object) => fetch(base + path, {
    method, headers: { Cookie: cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  const login = async (username: string, password = "secret-fixture-only", cookie = "") => {
    const r = await request("/api/auth/login", cookie, "POST", { username, password });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.ok(!JSON.stringify(body).includes("secret-fixture-only"));
    return { cookie: r.headers.get("set-cookie")!.split(";")[0], body };
  };
  try {
    const sup = await login("supervisor");
    const guest = await login("hotel");
    const other = await login("other");
    const sub = await login("sub");
    assert.equal(guest.body.guestContact, null, "do not infer room from hotel username");
    assert.equal((await request("/api/auth/guest-contact")).status, 401);
    assert.equal((await request("/api/auth/guest-contact", sup.cookie)).status, 401);
    const contact = { guestName: "林 & Loh", roomNumber: "001213A" };
    assert.equal((await request("/api/auth/guest-contact", guest.cookie, "POST", contact)).status, 200);
    assert.deepEqual((await (await request("/api/auth/me", guest.cookie)).json()).guestContact, contact);
    assert.equal((await (await request("/api/auth/me", sub.cookie)).json()).guestContact, null);
    assert.equal((await request("/api/auth/guest-contact", guest.cookie, "POST", { ...contact, roomNumber: "" })).status, 400);
    for (const phone of ["60122326330", "60122326331", "60122326332"]) {
      const r = await request("/api/service-buttons/102", sup.cookie, "POST", { label: "Service", buttonUrl: `https://wa.me/+${phone}?text=password`, sortOrder: 0 });
      assert.equal(r.status, 200);
      assert.equal((await r.json()).buttonUrl, `https://wa.me/${phone}`);
    }
    assert.equal((await (await request("/api/service-buttons/104", sub.cookie)).json()).length, 3);
    assert.equal((await request("/api/service-buttons/102", other.cookie)).status, 403);
    assert.equal((await request("/api/service-buttons/103", guest.cookie)).status, 403);
    assert.equal((await request("/api/service-buttons/102", guest.cookie, "POST", { label: "Bad" })).status, 403);
    assert.equal((await request("/api/service-buttons/1", sup.cookie, "PATCH", { buttonUrl: "javascript:alert(1)" })).status, 400);
    const edit = await request("/api/service-buttons/1", sup.cookie, "PATCH", { buttonUrl: "https://wa.me/+60122326332?text=discard", userId: 103 });
    assert.equal((await edit.json()).userId, 102, "cannot reassign button through edit");
    assert.equal((await request("/api/users/102/webrtc", sup.cookie, "PATCH", { webrtcUrl: "https://wa.me/+60122326330?text=discard" })).status, 200);
    assert.equal((await (await request("/api/auth/me", sub.cookie)).json()).webrtcUrl, "https://wa.me/60122326330");
    const switched = await login("other", "secret-fixture-only", guest.cookie);
    assert.equal(switched.body.guestContact, null);
    assert.equal((await (await request("/api/auth/me", guest.cookie)).json()), null, "old session destroyed");
    const pms = await login("001A", "Loh");
    assert.deepEqual(pms.body.guestContact, { guestName: "Loh", roomNumber: "001A" });
    assert.equal(pms.body.guestContactSource, "pms");
    assert.equal((await request("/api/auth/guest-contact", pms.cookie, "POST", contact)).status, 403);
    stay.guestLastName = "NextGuest";
    assert.equal((await request("/api/auth/guest-contact", pms.cookie)).status, 401);
    assert.equal(await (await request("/api/auth/me", pms.cookie)).json(), null, "invalid stay destroys the session");
    stay.guestLastName = "Loh"; stay.isActive = false;
    assert.equal((await request("/api/auth/guest-contact", pms.cookie)).status, 401);
    await request("/api/auth/logout", switched.cookie, "POST");
    assert.equal((await (await request("/api/auth/me", switched.cookie)).json()), null);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
    for (const [key, value] of originals) (storage as any)[key] = value;
  }
});
