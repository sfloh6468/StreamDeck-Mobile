import "./isolated-database";
import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { createServer } from "node:http";
import { fork, type ChildProcess } from "node:child_process";
import { eq } from "drizzle-orm";
import { db, pool } from "../../server/db";
import { videoRetryJobs } from "../../shared/schema";
import { storage } from "../../server/storage";
import { registerRoutes } from "../../server/routes";
import { listVideoRetryJobs, recoverVideoRetryJobs, runVideoRetryJob } from "../../server/video-retry-jobs";

async function until(predicate: () => Promise<boolean>) {
  for (let i = 0; i < 300; i++) {
    if (await predicate()) return;
    await new Promise(r => setTimeout(r, 20));
  }
  throw new Error("Retry test timed out");
}

test("saved retry jobs survive disconnects, reject duplicates and recover across workers", async t => {
  t.after(() => pool.end());
  const nativeFetch = globalThis.fetch;
  let release: (() => void) | undefined;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) await new Promise<void>(resolve => { release = resolve; });
    return Response.json({ title: "Recovered fixture" });
  };
  t.after(() => { globalThis.fetch = nativeFetch; release?.(); });
  const manager = await storage.createUser({ username: "retry-manager", password: "fixture-only", role: "manager" });
  const otherManager = await storage.createUser({ username: "retry-other-manager", password: "fixture-only", role: "manager" });
  const hotel = await storage.createUser({ username: "retry-hotel", password: "fixture-only", role: "hotel" });
  const room = await storage.createUser({ username: "retry-room", password: "fixture-only", role: "hotel", parentUserId: hotel.id });
  const videos = await Promise.all([1, 2, 3].map(n => storage.createVideo({
    userId: hotel.id, title: `Retry fixture ${n}`, youtubeUrl: `https://youtu.be/fixture000${n}`, isAvailable: false,
  })));
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  async function request(path: string, cookie = "", method = "GET", body?: unknown) {
    return nativeFetch(base + path, {
      method, headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  async function login(username: string) {
    const res = await request("/api/auth/login", "", "POST", { username, password: "fixture-only" });
    assert.equal(res.status, 200);
    return res.headers.get("set-cookie")!.split(";")[0];
  }
  const staff = await login(manager.username);
  const staff2 = await login(otherManager.username);
  const guest = await login(hotel.username);
  const endpoint = `/api/videos/health-check/${hotel.id}/unavailable`;
  assert.equal((await request("/api/videos/retry-jobs")).status, 403);
  assert.equal((await request("/api/videos/retry-jobs", guest)).status, 403);
  assert.equal((await request(endpoint, guest, "POST")).status, 403);
  assert.equal((await request("/api/videos/health-check/12junk/unavailable", staff, "POST")).status, 400);
  assert.equal((await request(`/api/videos/health-check/${manager.id}/unavailable`, staff, "POST")).status, 400);
  const responses = await Promise.all(Array.from({ length: 16 }, (_, n) => request(
    `/api/videos/health-check/${n % 2 ? room.id : hotel.id}/unavailable`, n % 2 ? staff2 : staff, "POST",
  )));
  for (const res of responses) assert.equal(res.status, 202);
  const jobs = await Promise.all(responses.map(res => res.json()));
  assert.equal(new Set(jobs.map(job => job.id)).size, 1);
  const id = jobs[0].id;
  await until(async () => !!release);
  // Closing/recreating status requests cannot abort the independent worker.
  const disconnected = await request("/api/videos/retry-jobs", staff);
  await disconnected.body?.cancel();
  const reconnect = await (await request("/api/videos/retry-jobs", staff2)).json();
  assert.equal(reconnect.find((j: any) => j.id === id).total, 3);
  release!();
  await until(async () => (await listVideoRetryJobs()).find(j => j.id === id)?.status === "complete");
  assert.equal(calls, 3, "concurrent POSTs and reconnects must not duplicate provider checks");
  const completed = (await listVideoRetryJobs()).find(j => j.id === id)!;
  assert.deepEqual([completed.checked, completed.recovered, completed.result.unknown], [3, 3, 0]);
  assert.equal((await request("/api/videos/retry-jobs", staff)).headers.get("cache-control"), "no-store");

  // Simulate a worker that was killed after committing its first result, then
  // kill the replacement during its next check and recover in a fresh process.
  await db.update(videoRetryJobs).set({
    status: "running", finishedAt: null,
    result: { checked: 1, recovered: 1, stillBroken: 0, unknown: 0, results: completed.result.results.slice(0, 1) },
  }).where(eq(videoRetryJobs.id, id));
  async function childWorker(block: boolean) {
    const child = fork("tests/integration/video-retry-worker.ts", [id, block ? "block" : "run"], {
      execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"],
      env: {
        PATH: process.env.PATH, NODE_ENV: "test", DATABASE_URL: process.env.DATABASE_URL,
        STORAGE_TEST_SOCKET: process.env.STORAGE_TEST_SOCKET,
      },
    });
    return child;
  }
  async function stop(child: ChildProcess) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    await new Promise<void>(resolve => { child.once("exit", () => resolve()); child.kill("SIGKILL"); });
  }
  const blocked = await childWorker(true);
  t.after(() => stop(blocked));
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Worker did not reach provider")), 10000);
    blocked.once("message", () => { clearTimeout(timer); resolve(); });
  });
  const competing = await childWorker(false);
  t.after(() => stop(competing));
  let competingCalls = 0;
  competing.on("message", () => competingCalls++);
  await new Promise<void>((resolve, reject) => competing.once("exit", code => code === 0 ? resolve() : reject(new Error("Competing worker failed"))));
  assert.equal(competingCalls, 0, "database lock must prevent independent processes checking the same job");
  await stop(blocked);
  const recovered = await childWorker(false);
  t.after(() => stop(recovered));
  let recoveredCalls = 0;
  recovered.on("message", () => recoveredCalls++);
  await new Promise<void>((resolve, reject) => recovered.once("exit", code => code === 0 ? resolve() : reject(new Error("Recovery worker failed"))));
  assert.equal(recoveredCalls, 2, "fresh worker must skip the committed result");
  assert.equal((await listVideoRetryJobs()).find(j => j.id === id)?.checked, 3);

  // Expiry is enforced only by the lock holder; summaries retain saved results.
  await db.update(videoRetryJobs).set({ status: "running", finishedAt: null, createdAt: new Date(Date.now() - 25 * 3600000),
    result: { ...completed.result, checked: 1, results: completed.result.results.slice(0, 1) },
  }).where(eq(videoRetryJobs.id, id));
  await runVideoRetryJob(id);
  const expired = (await listVideoRetryJobs()).find(j => j.id === id)!;
  assert.equal(expired.status, "failed");
  assert.match(expired.error!, /24 hours/);
  assert.equal(expired.checked, 1);
  await db.update(videoRetryJobs).set({ finishedAt: new Date(Date.now() - 25 * 3600000) }).where(eq(videoRetryJobs.id, id));
  await recoverVideoRetryJobs();
  assert.equal((await db.select().from(videoRetryJobs).where(eq(videoRetryJobs.id, id))).length, 0);
  assert.ok(videos.length);
});
