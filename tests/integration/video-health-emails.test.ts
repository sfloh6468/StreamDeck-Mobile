import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import express from "express";
import "./isolated-database";
import { eq, sql } from "drizzle-orm";
import { videoHealthDigests, videos } from "../../shared/schema";

test("scheduled digests, preferences and retries use real storage and authenticated routes", async t => {
  const { db, pool } = await import("../../server/db");
  const { admissionPool } = await import("../../server/session-store");
  t.after(async () => { await pool.end(); await admissionPool.end(); });
  const { storage } = await import("../../server/storage");
  // Previous integration processes deliberately retain fixtures. This suite
  // checks global scheduling, so start empty inside the verified disposable
  // cluster, never an application database.
  await db.execute(sql`TRUNCATE users, videos, video_shares CASCADE`);
  const { runScheduledHealthCheck, runHealthCheck } = await import("../../server/video-health");
  const { buildVideoHealthEmail, deliverPendingVideoHealthEmails } = await import("../../server/video-health-email");
  const { registerRoutes } = await import("../../server/routes");
  const nativeFetch = global.fetch;
  t.after(() => { global.fetch = nativeFetch; delete process.env.RESEND_API_KEY; delete process.env.VIDEO_HEALTH_EMAIL_FROM; });
  const manager = await storage.createUser({ username: "email-manager", password: "fixture", role: "manager", email: "manager@example.com" });
  const second = await storage.createUser({ username: "email-second", password: "fixture", role: "manager", email: "second@example.com" });
  const disabled = await storage.createUser({ username: "email-disabled", password: "fixture", role: "manager", email: "disabled@example.com", videoHealthEmailsEnabled: false });
  const inactive = await storage.createUser({ username: "email-inactive", password: "fixture", role: "manager", email: "inactive@example.com", isActive: false });
  const noEmail = await storage.createUser({ username: "email-empty", password: "fixture", role: "manager" });
  const owner = await storage.createUser({ username: "email-owner", password: "fixture", role: "hotel", hotelName: "Hotel <One>" });
  const shared = await storage.createUser({ username: "email-shared", password: "fixture", role: "hotel" });
  const room = await storage.createUser({ username: "email-room", password: "fixture", role: "hotel", parentUserId: owner.id });
  const video = (title: string, id: string, isAvailable = true) => storage.createVideo({
    userId: owner.id, title, youtubeUrl: `https://youtu.be/${id}`, isAvailable,
  });
  const broken = await video('New <broken> & "video"', "broken00001");
  const broken2 = await video("Another new outage", "broken00002");
  const old = await video("Already unavailable", "oldbroken01", false);
  const unknown = await video("Unknown provider result", "unknown0001");
  await storage.shareVideo(broken.id, shared.id);
  await storage.shareVideo(broken.id, owner.id);
  const outbox = () => db.select().from(videoHealthDigests);
  const bodies: any[] = [];
  const keys: string[] = [];
  let providerFails = false;
  global.fetch = async (url, options) => {
    if (String(url) === "https://api.resend.com/emails") {
      bodies.push(JSON.parse(String(options?.body)));
      keys.push((options?.headers as Record<string, string>)["Idempotency-Key"]);
      return providerFails ? new Response("", { status: 503 }) : Response.json({ id: "fixture-message" });
    }
    if (String(url).includes("unknown0001")) return new Response("", { status: 403 });
    return new Response("", { status: 404 });
  };

  // Do not depend on a configured provider: queue then deliver after setup.
  await runScheduledHealthCheck();
  let digests = await outbox();
  assert.equal(digests.length, 2);
  assert.deepEqual(digests.map(d => d.managerId).sort(), [manager.id, second.id].sort());
  const hotels = digests[0].hotels;
  assert.deepEqual(hotels.map(h => h.hotelId), [owner.id, shared.id]);
  assert.deepEqual(hotels[0].videos.map(v => v.id).sort(), [broken.id, broken2.id].sort());
  assert.deepEqual(hotels[1].videos.map(v => v.id), [broken.id]);
  assert.equal((await storage.getVideo(unknown.id))?.isAvailable, true);
  assert.equal(bodies.length, 0);
  await runScheduledHealthCheck();
  assert.equal((await outbox()).length, 2, "repeat checks must not duplicate outages");
  // Force another scheduled probe of an already-broken video.
  await db.update(videos).set({ lastCheckedAt: null }).where(eq(videos.id, broken.id));
  await runScheduledHealthCheck();
  assert.equal((await outbox()).length, 2);
  const content = buildVideoHealthEmail(hotels, "https://streamdeck.tv");
  assert.match(content.text, /https:\/\/www.youtube.com\/watch\?v=broken00001/);
  assert.match(content.html, /Hotel &lt;One&gt;/);
  assert.ok(!content.html.includes("<broken>"));
  assert.match(content.html, /href="https:\/\/streamdeck.tv\/\?view=manager"/);
  assert.ok(!buildVideoHealthEmail([{ hotelId: 1, hotelName: "Test", videos: [{ id: 1, title: "Unsafe", youtubeUrl: "javascript:alert(1)" }] }], "https://streamdeck.tv").html.includes("javascript:"));

  // Real session cookies, not a bypass; settings cannot target another manager.
  const app = express(); app.use(express.json());
  const server = createServer(app); await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const address = server.address(); assert.ok(address && typeof address !== "string");
  const request = async (path: string, cookie = "", method = "GET", body?: unknown) => {
    const res = await nativeFetch(`http://127.0.0.1:${address.port}${path}`, {
      method, headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
  const login = async (username: string) => (await request("/api/auth/login", "", "POST", { username, password: "fixture" })).cookie!;
  const cookie = await login(manager.username);
  const endpoint = "/api/manager/video-health-emails";
  assert.equal((await request(endpoint)).status, 403);
  assert.equal((await request(endpoint, await login(owner.username))).status, 403);
  assert.equal((await request(endpoint, cookie)).body.deliveryConfigured, false);
  for (const body of [
    { email: "invalid", videoHealthEmailsEnabled: true },
    { email: "ok@example.com", videoHealthEmailsEnabled: "false" },
    { email: "ok@example.com", videoHealthEmailsEnabled: true, managerId: second.id },
  ]) assert.equal((await request(endpoint, cookie, "PATCH", body)).status, 400);
  assert.equal((await request(endpoint, cookie, "PATCH", { email: manager.email, videoHealthEmailsEnabled: false })).status, 200);
  assert.equal((await storage.getUser(second.id))?.videoHealthEmailsEnabled, true);
  assert.ok((await outbox()).find(d => d.managerId === manager.id)?.cancelledAt);

  process.env.RESEND_API_KEY = "fixture-only";
  process.env.VIDEO_HEALTH_EMAIL_FROM = "sender@example.com";
  providerFails = true;
  await deliverPendingVideoHealthEmails();
  digests = await outbox();
  const retry = digests.find(d => d.managerId === second.id)!;
  assert.equal(retry.sentAt, null);
  assert.ok(retry.nextAttemptAt > new Date());
  await deliverPendingVideoHealthEmails();
  assert.equal(bodies.length, 1, "backoff prevents immediate retry");
  providerFails = false;
  await db.update(videoHealthDigests).set({ nextAttemptAt: new Date(0) }).where(eq(videoHealthDigests.id, retry.id));
  await Promise.all([deliverPendingVideoHealthEmails(), deliverPendingVideoHealthEmails()]);
  assert.equal(bodies.length, 2);
  assert.equal(keys[0], keys[1], "retry must use stable provider idempotency key");
  assert.deepEqual(bodies[1].to, [second.email]);
  assert.ok((await outbox()).find(d => d.id === retry.id)?.sentAt);
  await deliverPendingVideoHealthEmails();
  assert.equal(bodies.length, 2, "sent digests are not sent again");

  // Recovered -> unavailable is new. Concurrent schedulers commit only one
  // transition, and changes to the probed URL are ignored.
  const health = { status: "unavailable", reason: "fixture" } as const;
  await storage.updateVideoAvailability(broken.id, true);
  const current = (await storage.getVideo(broken.id))!;
  await Promise.all([
    storage.recordScheduledVideoHealth([{ video: current, health }]),
    storage.recordScheduledVideoHealth([{ video: current, health }]),
  ]);
  assert.equal((await outbox()).length, 3);
  await storage.updateVideoAvailability(broken2.id, true);
  await storage.updateVideo(broken2.id, { youtubeUrl: "https://youtu.be/changed0001" });
  await storage.recordScheduledVideoHealth([{ video: broken2, health }]);
  assert.equal((await outbox()).length, 3);
  assert.equal((await storage.getVideo(broken2.id))?.isAvailable, true);
  // A manual check does not email.
  await runHealthCheck([(await storage.getVideo(broken2.id))!]);
  assert.equal((await outbox()).length, 3);
  await storage.updateVideoHealthEmailSettings(second.id, { email: null, videoHealthEmailsEnabled: true });
  await deliverPendingVideoHealthEmails();
  assert.equal(bodies.length, 2);
  assert.ok((await outbox()).at(-1)?.cancelledAt);
});
