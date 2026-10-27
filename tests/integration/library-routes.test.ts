import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import express from "express";
import "./isolated-database";
import type { Video } from "../../shared/schema";

test("signed-in HTTP requests enforce hotel library boundaries", async t => {
  // Use the real routes, sessions and storage, but never boot index.ts (PMS and
  // health-check schedulers). All provider calls fail closed, even if a route
  // regression accidentally reaches one. The test client alone uses nativeFetch.
  const nativeFetch = globalThis.fetch;
  let externalCalls = 0;
  globalThis.fetch = async () => {
    externalCalls++;
    throw new Error("External services are disabled in integration tests");
  };
  t.after(() => {
    globalThis.fetch = nativeFetch;
    assert.equal(externalCalls, 0, "authorization must reject before calling providers");
  });
  const { pool } = await import("../../server/db");
  t.after(() => pool.end());
  const { storage } = await import("../../server/storage");
  const { registerRoutes } = await import("../../server/routes");
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  async function request(url: string, cookie = "", method = "GET", body?: unknown) {
    const res = await nativeFetch(base + url, {
      method, headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, cookie: res.headers.get("set-cookie") };
  }
  const account = (name: string, parentUserId?: number) => storage.createUser({
    username: `http-${name}`, password: "fixture-only", role: "hotel", parentUserId,
  });
  const owner = await account("owner");
  const recipient = await account("recipient");
  const unrelated = await account("unrelated");
  const ownerRoom = await account("owner-room", owner.id);
  const recipientRoom = await account("recipient-room", recipient.id);
  const unrelatedRoom = await account("unrelated-room", unrelated.id);
  const hotels = [owner, recipient, unrelated, ownerRoom, recipientRoom, unrelatedRoom];
  const manager = await storage.createUser({
    username: "http-manager", password: "fixture-only", role: "manager",
  });
  const video = (userId: number, title: string, isAvailable = true) => storage.createVideo({
    userId, title, youtubeUrl: "https://youtu.be/abcdefghijk", isAvailable,
  });
  const shared = await video(owner.id, "Shared");
  const privateVideo = await video(owner.id, "Owner private");
  const broken = await video(owner.id, "Unavailable shared", false);
  const recipientVideo = await video(recipient.id, "Recipient private");
  const unrelatedVideo = await video(unrelated.id, "Unrelated private");
  const videos = [shared, privateVideo, broken, recipientVideo, unrelatedVideo];
  const cookies = new Map<number, string>();
  for (const user of [...hotels, manager]) {
    const login = await request("/api/auth/login", "", "POST", {
      username: user.username, password: "fixture-only",
    });
    assert.equal(login.status, 200, user.username);
    assert.equal(login.body.id, user.id);
    assert.ok(login.cookie, "must receive a real session cookie");
    assert.ok(login.cookie.startsWith("connect.sid="));
    const cookie = login.cookie.split(";")[0];
    cookies.set(user.id, cookie);
    const me = await request("/api/auth/me", cookie);
    assert.equal(me.status, 200);
    assert.equal(me.body.id, user.id);
  }
  const staffCookie = cookies.get(manager.id)!;
  async function setShares(v: Video, userIds: number[]) {
    const res = await request(`/api/videos/${v.id}/shares`, staffCookie, "PUT", { userIds });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((s: { userId: number }) => s.userId), userIds);
  }
  await setShares(shared, [recipient.id]);
  await setShares(broken, [recipient.id]);
  const sorted = (rows: Video[]) => [...rows].sort((a, b) => a.id - b.id);
  const wire = (value: unknown) => JSON.parse(JSON.stringify(value));

  async function libraries(revoked: boolean) {
    for (const user of hotels) {
      const parent = user.parentUserId || user.id;
      const expected = parent === owner.id ? [shared, privateVideo]
        : parent === recipient.id ? (revoked ? [recipientVideo] : [shared, recipientVideo])
        : [unrelatedVideo];
      // Attempts to override the session identity must not change the library.
      for (const target of hotels) {
        const res = await request(`/api/videos?userId=${target.id}&hotelId=${target.id}&videoId=${shared.id}`, cookies.get(user.id));
        assert.equal(res.status, 200, `${user.username} targeting ${target.username}`);
        assert.deepEqual(sorted(res.body), wire(sorted(expected)), user.username);
      }
    }
  }
  async function snapshot() {
    return {
      libraries: await Promise.all(hotels.map(u => storage.getVideosByUserId(u.id))),
      shares: await Promise.all(videos.map(v => storage.getSharesByVideoId(v.id))),
    };
  }
  async function forbiddenMatrix() {
    const before = await snapshot();
    for (const user of hotels) {
      const cookie = cookies.get(user.id)!;
      const deny = async (url: string, method = "GET", body?: unknown) => {
        const res = await request(url, cookie, method, body);
        assert.equal(res.status, 403, `${user.username}: ${method} ${url}`);
        assert.deepEqual(res.body, { message: "Forbidden" }, "no private metadata in denial");
      };
      // Even one's own hotel ID is not permission to use staff-only APIs.
      for (const id of [...hotels.map(u => u.id), 2147483647]) {
        await deny(`/api/videos/user/${id}`);
        await deny(`/api/videos/user/${id}`, "POST", {
          title: "Injected", youtubeUrl: shared.youtubeUrl, userId: owner.id,
        });
        await deny(`/api/videos/availability/${id}`);
        await deny(`/api/videos/health-check/${id}`, "POST");
        await deny(`/api/videos/health-check/${id}/unavailable`, "POST");
      }
      for (const id of [...videos.map(v => v.id), 2147483647]) {
        await deny(`/api/videos/manage/${id}`, "PATCH", {
          title: "Tampered", userId: user.id, youtubeUrl: "https://youtu.be/12345678901",
        });
        await deny(`/api/videos/manage/${id}`, "DELETE");
        await deny(`/api/videos/${id}/shares`);
        await deny(`/api/videos/${id}/shares`, "PUT", { userIds: [user.id, unrelated.id] });
        await deny(`/api/videos/manage/${id}/health-check`, "POST");
        await deny(`/api/videos/manage/${id}/url-suggestions`);
      }
      await deny("/api/hotel-users");
      await deny("/api/videos/health-check-all-unavailable", "POST");
    }
    assert.deepEqual(await snapshot(), before, "denied writes must leave rows and shares unchanged");
  }
  await t.test("anonymous clients cannot read the library", async () => {
    const res = await request("/api/videos");
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { message: "Not authenticated" });
  });
  await t.test("staff can read parent libraries through sub-account IDs", async () => {
    for (const user of hotels) {
      const expected = await storage.getVideosByUserId(user.parentUserId || user.id);
      const res = await request(`/api/videos/user/${user.id}`, staffCookie);
      assert.equal(res.status, 200);
      assert.deepEqual(sorted(res.body), wire(sorted(expected)));
    }
  });
  await t.test("hotel sessions see only available owned or shared videos", () => libraries(false));
  await t.test("swapped hotel and video IDs cannot read or mutate staff resources", forbiddenMatrix);
  await t.test("revocation takes effect for existing recipient and room sessions", async () => {
    await setShares(shared, []);
    await libraries(true);
    await forbiddenMatrix();
    assert.deepEqual(await storage.getSharesByVideoId(shared.id), []);
    assert.deepEqual(await storage.getVideo(shared.id), shared, "revocation preserves the owned video");
  });
  await t.test("re-sharing restores only the intended hotel's existing sessions", async () => {
    await setShares(shared, [recipient.id]);
    await libraries(false);
  });
});
