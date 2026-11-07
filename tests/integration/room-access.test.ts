import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import express from "express";
import "./isolated-database";

test("room QR stays use real database lifecycle and scoped authentication", async t => {
  const nativeFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("External calls disabled"); };
  t.after(() => { globalThis.fetch = nativeFetch; });
  const { storage } = await import("../../server/storage");
  // Earlier integration suites intentionally leave an allowlist in this owned
  // cluster. Authorize only this suite's loopback client; never weaken app checks.
  if (!(await storage.getAllowedIps()).some(ip => ip.ip === "127.0.0.1")) {
    await storage.addAllowedIp({ ip: "127.0.0.1", label: "Room-access test client" });
  }
  const { roomStore } = await import("../../server/room-access-store");
  const { hashRoomPassword, verifyRoomPassword } = await import("../../server/room-access");
  const { pool } = await import("../../server/db");
  const { registerRoutes } = await import("../../server/routes");
  t.after(() => pool.end());
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app);
  app.use((err: any, _req: any, res: any, _next: any) => res.status(500).json({ message: err.message }));
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const address = server.address() as { port: number };
  function client() {
    let cookie = "";
    return async (path: string, method = "GET", body?: unknown) => {
      const res = await nativeFetch(`http://127.0.0.1:${address.port}${path}`, {
        method, headers: { "Content-Type": "application/json", cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.headers.get("set-cookie")) cookie = res.headers.get("set-cookie")!.split(";")[0];
      return { status: res.status, body: await res.json(), cache: res.headers.get("cache-control") };
    };
  }
  const hotel = await storage.createUser({ username: "room-test-hotel", password: "legacy", role: "hotel", hotelName: "Test Hotel" });
  const other = await storage.createUser({ username: "room-test-other", password: "legacy", role: "hotel", hotelName: "Other" });
  const pmsHotel = await storage.createUser({ username: "room-test-pms", password: "legacy", role: "hotel", hotelName: "PMS", pmsEnabled: true });
  const manager = await storage.createUser({ username: "room-test-manager", password: "test-only", role: "manager" });
  const staff = client(), guest = client(), anon = client(), second = client();
  assert.equal((await staff("/api/auth/login", "POST", { username: manager.username, password: "test-only" })).status, 200);
  const create = async (id: number, roomNumber: string) => {
    const res = await staff(`/api/room-access/hotels/${id}/rooms`, "POST", { roomNumber });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  };
  const issue = (room: any, guestName: string, extra = {}) => staff(`/api/room-access/rooms/${room.id}/issue`, "POST", {
    guestName, expectedVersion: room.version, expiresAt: new Date(Date.now() + 86400_000).toISOString(), ...extra,
  });
  const login = (c: ReturnType<typeof client>, hotelId: number, roomNumber: string, guestName: string, password: string) =>
    c("/api/auth/room-login", "POST", { hotelId, roomNumber, guestName, password });

  await t.test("public QR exposes context only; room creation and staff boundaries", async () => {
    assert.equal((await anon("/api/room-access/hotels")).status, 403);
    assert.equal((await anon(`/api/room-access/hotels/${hotel.id}/rooms`, "POST", { roomNumber: "001A" })).status, 403);
    const room = await create(hotel.id, "001A");
    await create(other.id, "001A");
    assert.equal((await staff(`/api/room-access/hotels/${hotel.id}/rooms`, "POST", { roomNumber: "001A" })).status, 409);
    assert.equal((await staff(`/api/room-access/hotels/${hotel.id}/rooms`, "POST", { roomNumber: "../other" })).status, 400);
    const context = await anon(`/api/room-access/context/${hotel.id}/001A`);
    assert.equal(context.status, 200);
    assert.equal(context.cache, "no-store");
    assert.deepEqual(Object.keys(context.body).sort(), ["hotelId", "hotelName", "roomNumber"]);
    assert.equal((await anon(`/api/room-access/context/${hotel.id}/unknown`)).status, 404);
    assert.equal((await anon("/api/auth/me")).body, null, "scanning does not authenticate");
    assert.equal((await issue(room, "Loh", { expiresAt: new Date(0).toISOString() })).status, 400);
  });

  await t.test("reviewed imports preserve identifiers, skip malformed/duplicate rows and isolate hotels", async () => {
    const path = `/api/room-access/hotels/${hotel.id}/rooms/import`;
    const text = 'roomNumber\r\n"0007"\r\n12A\r\n0007\r\nbad,row\r\n\r\n001A\r\n../bad';
    assert.equal((await anon(path, "POST", { text })).status, 403);
    const preview = await staff(path, "POST", { text });
    assert.deepEqual(preview.body.rows.map((r: any) => r.status), ["ready", "ready", "duplicate", "invalid", "invalid", "existing", "invalid"]);
    assert.equal(await roomStore.find(hotel.id, "0007"), undefined);
    const saved = await staff(path, "POST", { text, save: true });
    assert.deepEqual(saved.body.created.sort(), ["0007", "12A"]);
    assert.equal(saved.body.skipped, 5);
    assert.deepEqual((await staff(path, "POST", { text, save: true })).body.created, []);
    assert.deepEqual((await staff(`/api/room-access/hotels/${other.id}/rooms/import`, "POST", { text: "0007", save: true })).body.created, ["0007"]);
    assert.equal((await staff(path, "POST", { text: Array(502).fill("x").join("\n") })).status, 400);
    assert.equal((await staff(path, "POST", { text: 123 })).status, 400);
    assert.equal((await staff(`/api/room-access/hotels/${manager.id}/rooms/import`, "POST", { text: "x" })).status, 404);
    const concurrent = await Promise.all([staff(path, "POST", { text: "race001", save: true }), staff(path, "POST", { text: "race001", save: true })]);
    assert.equal(concurrent.reduce((n, r) => n + r.body.created.length, 0), 1);
  });

  await t.test("database batch failure is atomic and retry does not duplicate successful rooms", async () => {
    // PostgreSQL rejects the second row; the first must also be rolled back.
    await assert.rejects(roomStore.createBatch(hotel.id, ["atomic001", null as any]));
    assert.equal(await roomStore.find(hotel.id, "atomic001"), undefined);
    assert.deepEqual(await roomStore.createBatch(hotel.id, ["atomic001"]), [{ roomNumber: "atomic001" }]);
    assert.deepEqual(await roomStore.createBatch(hotel.id, ["atomic001"]), []);
  });

  await t.test("password hashing, scoped login, WhatsApp identity, replacement and checkout", async () => {
    let room = (await roomStore.find(hotel.id, "001A"))!;
    const issued = await issue(room, "Loh & 王");
    assert.equal(issued.status, 200);
    assert.match(issued.body.password, /^\d{8}$/);
    room = (await roomStore.get(room.id))!;
    assert.notEqual(room.passwordHash, issued.body.password);
    assert.ok(await verifyRoomPassword(issued.body.password, room.passwordHash!));
    const zeroHash = await hashRoomPassword("00001234");
    await roomStore.change(room.id, room.version, { passwordHash: zeroHash });
    assert.equal((await login(guest, other.id, "001A", "Loh & 王", "00001234")).status, 401);
    assert.equal((await login(guest, hotel.id, "001A", "wrong", "00001234")).status, 401);
    assert.equal((await login(guest, hotel.id, "001A", " loh & 王 ", "00001234")).status, 200);
    const contact = await guest("/api/auth/guest-contact");
    assert.deepEqual(contact.body.guestContact, { guestName: "Loh & 王", roomNumber: "001A" });
    assert.equal(contact.body.guestContactSource, "stay");
    assert.equal((await guest("/api/auth/guest-contact", "POST", { guestName: "Fake", roomNumber: "else" })).status, 403);
    assert.equal((await guest("/api/room-access/hotels")).status, 403);
    assert.equal((await guest(`/api/room-access/rooms/${room.id}`, "DELETE", { expectedVersion: room.version })).status, 403);
    const listed = await staff(`/api/room-access/hotels/${hotel.id}/rooms`);
    assert.ok(!JSON.stringify(listed.body).includes("password"));
    assert.equal((await guest("/api/auth/me")).body.roomAccess.roomNumber, "001A");
    const otherRoom = await create(hotel.id, "1214");
    const otherPass = await issue(otherRoom, "Loh & 王");
    assert.equal((await login(second, hotel.id, "1214", "Loh & 王", otherPass.body.password)).status, 200);
    const concurrent = await Promise.all([issue(room, "New Guest"), issue(room, "Another Guest")]);
    assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 409]);
    assert.equal((await guest(`/api/videos/user/${hotel.id}`)).status, 401, "old signed-in session denied on protected routes");
    assert.equal((await login(guest, hotel.id, "001A", "Loh & 王", "00001234")).status, 401);
    assert.equal((await second("/api/auth/me")).status, 200, "unrelated room remains signed in");
    const winner = concurrent.find(r => r.status === 200)!;
    assert.equal((await login(guest, hotel.id, "001A", winner.body.room.guestName, winner.body.password)).status, 200);
    const out = await staff(`/api/room-access/rooms/${room.id}/checkout`, "POST", { expectedVersion: winner.body.room.version });
    assert.equal(out.status, 200);
    assert.equal((await guest("/api/auth/me")).status, 401);
    assert.equal((await login(guest, hotel.id, "001A", winner.body.room.guestName, winner.body.password)).status, 401);
    assert.equal((await second("/api/auth/logout", "POST")).status, 200);
    assert.equal((await second("/api/auth/me")).body, null);
  });

  await t.test("expiry, deletion and new login clear stay identity", async () => {
    let room = (await roomStore.find(hotel.id, "001A"))!;
    const issued = await issue(room, "Expiry Test");
    assert.equal((await login(guest, hotel.id, "001A", "Expiry Test", issued.body.password)).status, 200);
    await roomStore.change(room.id, issued.body.room.version, { expiresAt: new Date(Date.now() - 1000) });
    assert.equal((await guest("/api/auth/guest-contact")).status, 401);
    room = (await roomStore.get(room.id))!;
    const fresh = await issue(room, "Expiry Test");
    assert.equal((await login(guest, hotel.id, "001A", "Expiry Test", fresh.body.password)).status, 200);
    assert.equal((await guest("/api/auth/login", "POST", { username: hotel.username, password: "legacy" })).status, 200);
    assert.equal((await guest("/api/auth/guest-contact")).body.guestContact, null);
    assert.equal((await staff(`/api/room-access/rooms/${room.id}`, "DELETE", { expectedVersion: fresh.body.room.version })).status, 200);
    assert.equal((await anon(`/api/room-access/context/${hotel.id}/001A`)).status, 404);
  });

  await t.test("PMS password ties to a specific stay, extension, checkout and reused room", async () => {
    const room = await create(pmsHotel.id, "P001");
    assert.equal((await issue(room, "PMS Guest")).status, 400);
    const pms = await storage.createPmsGuest({ userId: pmsHotel.id, roomNumber: "P001", guestLastName: "PMS Guest",
      reservationId: "reservation-one", checkOutDate: new Date(Date.now() + 86400_000) });
    const issued = await issue(room, "PMS Guest");
    assert.equal(issued.status, 200);
    assert.equal((await login(second, pmsHotel.id, "P001", "PMS Guest", issued.body.password)).status, 200);
    const original = new Date(issued.body.room.expiresAt);
    const extended = new Date(original.getTime() + 86400_000);
    await storage.updatePmsGuestByRoom(pmsHotel.id, "P001", { checkOutDate: extended });
    const list = await staff(`/api/room-access/hotels/${pmsHotel.id}/rooms`);
    assert.equal(list.body.rooms[0].expiresAt, extended.toISOString());
    assert.equal((await second("/api/auth/me")).status, 200);
    await storage.updatePmsGuestByRoom(pmsHotel.id, "P001", { reservationId: "reservation-two" });
    assert.equal((await second(`/api/videos/user/${pmsHotel.id}`)).status, 401);
    assert.equal((await login(second, pmsHotel.id, "P001", "PMS Guest", issued.body.password)).status, 401);
    let current = (await roomStore.get(room.id))!;
    const next = await issue(current, "PMS Guest");
    assert.equal((await login(second, pmsHotel.id, "P001", "PMS Guest", next.body.password)).status, 200);
    await storage.deactivatePmsGuestByRoom(pmsHotel.id, "P001");
    assert.equal((await second("/api/auth/me")).status, 401);
    current = (await roomStore.get(room.id))!;
    assert.equal((await issue(current, "PMS Guest")).status, 400);
    assert.ok(pms.id);
  });

  await t.test("PMS room moves and ambiguous occupancy invalidate existing room sessions", async () => {
    const room = await create(pmsHotel.id, "MOVE001");
    await storage.createPmsGuest({ userId: pmsHotel.id, roomNumber: room.roomNumber,
      guestLastName: "Moving Guest", reservationId: "moving-reservation" });
    const issued = await issue(room, "Moving Guest");
    assert.equal(issued.status, 200);
    assert.equal((await login(second, pmsHotel.id, room.roomNumber, "Moving Guest", issued.body.password)).status, 200);
    // The new-room event precedes the old-room checkout.
    await storage.createPmsGuest({ userId: pmsHotel.id, roomNumber: "MOVE002",
      guestLastName: "Moving Guest", reservationId: "moving-reservation" });
    assert.equal((await second("/api/auth/me")).status, 401);
    assert.equal((await login(second, pmsHotel.id, room.roomNumber, "Moving Guest", issued.body.password)).status, 401);
    const before = await roomStore.get(room.id);
    const replacement = await issue(issued.body.room, "Moving Guest");
    assert.equal(replacement.status, 400);
    assert.match(replacement.body.message, /multiple rooms/);
    assert.equal(replacement.body.password, undefined);
    assert.deepEqual(await roomStore.get(room.id), before, "conflict must not replace an existing credential");
    const movedRoom = await create(pmsHotel.id, "MOVE002");
    const vacantBefore = await roomStore.get(movedRoom.id);
    const vacantIssue = await issue(movedRoom, "Moving Guest");
    assert.equal(vacantIssue.status, 400);
    assert.equal(vacantIssue.body.password, undefined);
    assert.deepEqual(await roomStore.get(movedRoom.id), vacantBefore, "conflict must not create a credential");

    const ambiguous = await create(pmsHotel.id, "AMB001");
    await storage.createPmsGuest({ userId: pmsHotel.id, roomNumber: ambiguous.roomNumber,
      guestLastName: "Original Guest", reservationId: "original-reservation" });
    const original = await issue(ambiguous, "Original Guest");
    assert.equal((await login(second, pmsHotel.id, ambiguous.roomNumber, "Original Guest", original.body.password)).status, 200);
    await storage.createPmsGuest({ userId: pmsHotel.id, roomNumber: ambiguous.roomNumber,
      guestLastName: "Different Guest", reservationId: "different-reservation" });
    assert.equal((await second("/api/auth/me")).status, 401);
    assert.equal((await issue(original.body.room, "Original Guest")).status, 400);
  });

  await t.test("large hotel listing reads PMS once and keeps occupancy hotel-scoped", async () => {
    const large = await storage.createUser({ username: "large-room-fixture", password: "legacy", role: "hotel", hotelName: "Large fixture", pmsEnabled: true });
    for (let start = 0; start < 1000; start += 500) {
      await roomStore.createBatch(large.id, Array.from({ length: 500 }, (_, i) => `L${String(start + i).padStart(4, "0")}`));
    }
    await storage.createPmsGuest({ userId: large.id, roomNumber: "L0000", guestLastName: "Large Guest", reservationId: "large-stay" });
    await storage.createPmsGuest({ userId: other.id, roomNumber: "L0001", guestLastName: "Other Hotel Guest", reservationId: "other-stay" });
    const original = storage.getPmsGuestsByUserId;
    const calls: number[] = [];
    storage.getPmsGuestsByUserId = async id => { calls.push(id); return original.call(storage, id); };
    try {
      const listed = await staff(`/api/room-access/hotels/${large.id}/rooms`);
      assert.equal(listed.status, 200);
      assert.equal(listed.body.rooms.length, 1000);
      assert.deepEqual(calls, [large.id]);
      assert.ok(listed.body.rooms.every((room: any) => room.hotelId === large.id));
      assert.equal(listed.body.rooms.find((room: any) => room.roomNumber === "L0000").pmsGuest.guestLastName, "Large Guest");
      assert.equal(listed.body.rooms.find((room: any) => room.roomNumber === "L0001").pmsGuest, null);
      calls.length = 0;
      await staff(`/api/room-access/hotels/${other.id}/rooms`);
      assert.deepEqual(calls, [], "manual hotels without PMS-bound passes need no occupancy read");
    } finally { storage.getPmsGuestsByUserId = original; }
  });

  await t.test("PMS deadline parser rejects ambiguous date-only values and throttling is shared", async () => {
    const { parseDeparture, parseWebhookEvent } = await import("../../server/pms/opera-cloud");
    assert.equal(parseDeparture("2030-01-01"), null);
    assert.equal(parseDeparture("2030-01-01T11:00:00"), null);
    assert.equal(parseDeparture("2030-01-01T11:00:00+08:00")?.toISOString(), "2030-01-01T03:00:00.000Z");
    assert.ok(parseWebhookEvent({ type: "changed", data: { roomNumber: "P001", lastName: "PMS Guest", departureDateTime: "2030-01-01T11:00:00+08:00" } })?.guest.checkOutDate);
    for (let i = 0; i < 30; i++) {
      assert.equal((await login(anon, other.id, "throttle-room", "Name", "99999999")).status, 401);
    }
    assert.equal((await login(client(), other.id, "throttle-room", "Name", "99999999")).status, 429);
  });
});
