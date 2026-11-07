import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import { registerRoutes } from "./routes";
import { storage } from "./storage";
import { sessionFixture, accountLoginLimitFixture } from "../tests/session-fixture";
import { hashAccountPassword } from "./account-password";

test("authenticated manager replaces a shared video; guest visibility and permissions remain correct", async () => {
  process.env.NODE_ENV = "test";
  const originalFetch = global.fetch;
  const originals = new Map<string, any>();
  const mock = (key: string, fn: any) => { originals.set(key, (storage as any)[key]); (storage as any)[key] = fn; };
  const accounts = [
    { id: 1, username: "test-manager", password: "fixture-only", role: "manager", isActive: true },
    { id: 2, username: "test-guest", password: "fixture-only", role: "hotel", isActive: true },
    { id: 3, username: "test-shared", password: "fixture-only", role: "hotel", isActive: true },
  ];
  for (const account of accounts) account.password = await hashAccountPassword(account.password);
  let video: any = { id: 7, userId: 2, title: "Fixture", youtubeUrl: "https://youtu.be/abcdefghijk", isAvailable: false };
  mock("getUsersByUsername", async (name: string) => accounts.filter(u => u.username === name));
  mock("getUserByUsername", async (name: string) => accounts.find(u => u.username === name));
  mock("getUser", async (id: number) => accounts.find(u => u.id === id));
  mock("getAllowedIps", async () => []);
  mock("getVideo", async () => video);
  mock("getVideosByUserId", async () => [video]); // owned + shared library path
  mock("updateVideo", async (_id: number, data: any) => video = { ...video, ...data });
  mock("updateVideoAvailability", async (_id: number, available: boolean) => { video.isAvailable = available; });
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app, sessionFixture(), accountLoginLimitFixture, async () => 0);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const request = (path: string, cookie = "", method = "GET", body?: any) => originalFetch(base + path, {
    method, headers: { Cookie: cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  try {
    const login = async (username: string) => {
      const res = await request("/api/auth/login", "", "POST", { username, password: "fixture-only" });
      assert.equal(res.status, 200);
      return res.headers.get("set-cookie")!.split(";")[0];
    };
    const manager = await login("test-manager");
    const guest = await login("test-guest");
    const shared = await login("test-shared");
    assert.equal((await request("/api/videos/manage/7", guest, "PATCH", { youtubeUrl: "https://youtu.be/12345678901" })).status, 403);
    assert.equal((await request("/api/videos/manage/7/url-suggestions")).status, 403);
    assert.equal((await request("/api/videos/manage/7/url-suggestions", guest)).status, 403);
    process.env.YOUTUBE_API_KEY = "fixture-only";
    global.fetch = async url => String(url).includes("googleapis.com")
      ? Response.json({ items: [{ id: { videoId: "12345678901" }, snippet: { title: "Replacement" } }] })
      : Response.json({ title: "Replacement" });
    const suggestions = await (await request("/api/videos/manage/7/url-suggestions", manager)).json();
    assert.equal(suggestions[0].videoId, "12345678901");
    assert.equal(video.youtubeUrl, "https://youtu.be/abcdefghijk", "search must not approve or save a replacement");
    global.fetch = async () => Response.json({ error: { errors: [{ reason: "quotaExceeded" }] } }, { status: 403 });
    const quota = await request("/api/videos/manage/7/url-suggestions", manager);
    assert.equal(quota.status, 502);
    assert.match((await quota.json()).message, /quota or rate limit/);
    delete process.env.YOUTUBE_API_KEY;
    const missing = await request("/api/videos/manage/7/url-suggestions", manager);
    assert.equal(missing.status, 502);
    assert.match((await missing.json()).message, /not configured/);
    assert.equal((await request("/api/videos/manage/7", manager, "PATCH", { youtubeUrl: "https://youtube.com.evil.test/watch?v=12345678901" })).status, 400);
    global.fetch = async () => new Response('{"title":"Test"}');
    let saved = await (await request("/api/videos/manage/7", manager, "PATCH", { youtubeUrl: "https://youtu.be/12345678901" })).json();
    assert.equal(saved.health.status, "available");
    // Manual replacement still works without search configuration.
    for (const cookie of [guest, shared]) {
      const library = await (await request("/api/videos", cookie)).json();
      assert.equal(library[0].youtubeUrl, "https://www.youtube.com/watch?v=12345678901");
    }
    global.fetch = async () => new Response("", { status: 403 });
    const check = await (await request("/api/videos/manage/7/health-check", manager, "POST")).json();
    assert.equal(check.status, "unknown");
    assert.equal(video.isAvailable, true);
    saved = await (await request("/api/videos/manage/7", manager, "PATCH", { youtubeUrl: "https://youtu.be/12345678902" })).json();
    assert.equal(saved.health.status, "unknown");
    assert.equal(saved.isAvailable, false);
    assert.deepEqual(await (await request("/api/videos", shared)).json(), []);
    global.fetch = async () => new Response("", { status: 404 });
    const bulk = await (await request("/api/videos/health-check/2/unavailable", manager, "POST")).json();
    assert.equal(bulk.stillBroken, 1);
    assert.equal(bulk.unknown, 0);
    assert.match(bulk.results[0].reason, /unavailable/);
    global.fetch = async () => new Response("", { status: 429 });
    assert.equal((await request("/api/videos/manage/7/url-suggestions", manager)).status, 502);
    console.log("Verified login, replacement, shared guest visibility, unknown preservation, removal, search errors, and permissions.");
  } finally {
    global.fetch = originalFetch;
    for (const [key, value] of Array.from(originals)) (storage as any)[key] = value;
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
  }
});
