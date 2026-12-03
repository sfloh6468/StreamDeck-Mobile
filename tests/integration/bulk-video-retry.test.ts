import "./isolated-database";
import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { createServer } from "node:http";
import { pool } from "../../server/db";
import { storage } from "../../server/storage";
import { registerRoutes } from "../../server/routes";

test("bulk retry checks affected parent libraries once and refreshes shared hotel counts", async t => {
  t.after(() => pool.end());
  const nativeFetch = globalThis.fetch;
  const checked: string[] = [];
  globalThis.fetch = async input => {
    const url = decodeURIComponent(String(input));
    checked.push(url);
    if (url.includes("broken00001")) return new Response("", { status: 404 });
    if (url.includes("unknown0001")) return new Response("", { status: 403 });
    return Response.json({ title: "Recovered" });
  };
  t.after(() => { globalThis.fetch = nativeFetch; });
  const account = (username: string, role = "hotel", parentUserId?: number) =>
    storage.createUser({ username: `bulk-${username}`, password: "fixture-only", hotelName: username, role, parentUserId });
  const manager = await account("manager", "manager");
  const supervisor = await account("supervisor", "supervisor");
  const owner = await account("owner");
  const recipient = await account("recipient");
  const healthy = await account("healthy");
  await account("room", "hotel", owner.id);
  const video = (userId: number, id: string, isAvailable = false) => storage.createVideo({
    userId, title: id, youtubeUrl: `https://youtu.be/${id}`, isAvailable,
  });
  const recovered = await video(owner.id, "recover0001");
  const broken = await video(owner.id, "broken00001");
  const unknown = await video(recipient.id, "unknown0001");
  const available = await video(healthy.id, "visible0001", true);
  await storage.shareVideo(recovered.id, recipient.id);
  await storage.shareVideo(broken.id, recipient.id);

  const app = express(); app.use(express.json());
  const server = createServer(app); await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const request = (path: string, cookie = "", method = "GET", body?: unknown) => nativeFetch(base + path, {
    method, headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const login = async (username: string) => {
    const response = await request("/api/auth/login", "", "POST", { username, password: "fixture-only" });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie")!.split(";")[0];
  };
  const staff = await login(manager.username);
  const admin = await login(supervisor.username);
  const guest = await login(owner.username);
  const endpoint = "/api/videos/health-check-all-unavailable";
  for (const cookie of ["", guest]) assert.equal((await request(endpoint, cookie, "POST")).status, 403);
  assert.equal(checked.length, 0, "denied requests must not contact providers");
  const response = await request(endpoint, staff, "POST");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const result = await response.json();
  assert.deepEqual(
    [result.totalChecked, result.totalRecovered, result.totalStillUnavailable, result.totalUnknown],
    [3, 1, 1, 1],
  );
  assert.equal(checked.length, 3, "shared videos and room accounts must not duplicate checks");
  assert.equal(checked.filter(url => url.includes("recover0001")).length, 1);
  assert.ok(!checked.some(url => url.includes("visible0001")), "healthy videos are not retried");
  assert.deepEqual(result.perHotel.map((h: any) => ({
    id: h.userId, name: h.hotelName, username: h.username,
    checked: h.checked, recovered: h.recovered, broken: h.stillUnavailable, unknown: h.unknown,
  })).sort((a: any, b: any) => a.id - b.id), [
    { id: owner.id, name: "owner", username: owner.username, checked: 2, recovered: 1, broken: 1, unknown: 0 },
    { id: recipient.id, name: "recipient", username: recipient.username, checked: 3, recovered: 1, broken: 1, unknown: 1 },
  ]);
  for (const hotel of result.perHotel) {
    assert.equal(hotel.results.length, hotel.checked);
    assert.ok(hotel.results.some((r: any) => r.id === recovered.id && r.status === "available"));
  }
  const hotels = await (await request("/api/hotel-users", staff)).json();
  assert.equal(hotels.find((h: any) => h.id === owner.id).unavailableVideoCount, 1);
  assert.equal(hotels.find((h: any) => h.id === recipient.id).unavailableVideoCount, 2);
  assert.equal(hotels.find((h: any) => h.id === healthy.id).unavailableVideoCount, 0);
  assert.equal((await storage.getVideo(unknown.id))?.isAvailable, false, "uncertainty must not restore guest visibility");
  assert.deepEqual(await storage.getVideo(available.id), available, "healthy records are untouched");

  // Supervisor access and a no-op when there are no unavailable videos.
  await storage.updateVideoAvailability(broken.id, true);
  await storage.updateVideoAvailability(unknown.id, true);
  checked.length = 0;
  const empty = await request(endpoint, admin, "POST");
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), {
    totalChecked: 0, totalRecovered: 0, totalStillUnavailable: 0, totalUnknown: 0, perHotel: [],
  });
  assert.equal(checked.length, 0);

  // A stale staff role in an existing session is not sufficient authorization.
  const originalGetUser = storage.getUser;
  storage.getUser = async id => id === manager.id ? { ...manager, isActive: false } : originalGetUser.call(storage, id);
  try {
    assert.equal((await request(endpoint, staff, "POST")).status, 403);
  } finally {
    storage.getUser = originalGetUser;
  }
});
