// Test-only entrypoint: never imports server/index or connects to a real database.
import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { sessionFixture, accountLoginLimitFixture } from "../session-fixture";
import { hashAccountPassword } from "../../server/account-password";

process.env.DATABASE_URL = "postgresql://fixture:fixture@127.0.0.1:1/never_connect";
process.env.SESSION_SECRET = "disposable-browser-fixture-session";
process.env.YOUTUBE_API_KEY = "fixture-only";
const { storage } = await import("../../server/storage");
const { roomStore } = await import("../../server/room-access-store");
const { registerRoutes } = await import("../../server/routes");
const accounts: any[] = [
  { id: 1, username: "manager", role: "manager" },
  { id: 2, username: "owner", role: "hotel" },
  { id: 3, username: "shared", role: "hotel" },
  { id: 4, username: "room", role: "hotel", parentUserId: 2 },
].map(u => ({ parentUserId: null, email: null, videoHealthEmailsEnabled: true, ...u, password: "fixture-only", hotelName: `Fixture ${u.username}`, isActive: true }));
const serviceFixture = process.env.SERVICE_FIXTURE === "1";
const roomFixture = process.env.ROOM_FIXTURE === "1";
const serviceButtons: any[] = serviceFixture ? [
  { id: 1, userId: 2, label: "Housekeeping", buttonUrl: "https://wa.me/60122326331", buttonImage: null, sortOrder: 0 },
  { id: 2, userId: 2, label: "F&B", buttonUrl: "https://wa.me/60122326332", buttonImage: null, sortOrder: 1 },
  { id: 3, userId: 2, label: "External service", buttonUrl: "https://example.com/service", buttonImage: null, sortOrder: 2 },
] : [];
const pmsGuest = { id: 1, userId: 2, roomNumber: "001A", guestLastName: "Loh", isActive: true, reservationId: "fixture-stay", checkInDate: new Date("2026-01-01") };
if (serviceFixture) {
  accounts.push({ id: 5, username: "supervisor", password: "fixture-only", role: "supervisor", isActive: true });
  Object.assign(accounts[1], {
    pmsEnabled: true, webrtcUrl: "https://wa.me/60122326330",
    webrtcButtonImage: "/app-logo.png",
  });
}
if (roomFixture) accounts[1].pmsEnabled = false;
for (const account of accounts) account.password = await hashAccountPassword(account.password);
const rooms: any[] = [];
const limits = new Map<string, number>();
// Keep every browser fixture disconnected from a database, including new APIs.
Object.assign(roomStore, {
  list: async (hotelId: number) => rooms.filter(r => r.hotelId === hotelId),
  get: async (id: number) => rooms.find(r => r.id === id),
  find: async (hotelId: number, roomNumber: string) => rooms.find(r => r.hotelId === hotelId && r.roomNumber === roomNumber),
  create: async (hotelId: number, roomNumber: string) => {
    if (rooms.some(r => r.hotelId === hotelId && r.roomNumber === roomNumber)) return undefined;
    const room = { id: Math.max(0, ...rooms.map(r => r.id)) + 1, hotelId, roomNumber, guestName: null,
      passwordHash: null, version: null, expiresAt: null, pmsGuestId: null, pmsFingerprint: null };
    rooms.push(room); return room;
  },
  createBatch: async (hotelId: number, numbers: string[]) => {
    const created = [];
    for (const number of numbers) {
      const room = await roomStore.create(hotelId, number);
      if (room) created.push({ roomNumber: room.roomNumber });
    }
    return created;
  },
  change: async (id: number, version: string | null, values: object) => {
    const room = rooms.find(r => r.id === id && r.version === version);
    return room ? Object.assign(room, values) : undefined;
  },
  remove: async (id: number, version: string | null) => {
    const index = rooms.findIndex(r => r.id === id && r.version === version);
    return index >= 0 ? rooms.splice(index, 1)[0] : undefined;
  },
  attempt: async (key: string) => { const count = (limits.get(key) ?? 0) + 1; limits.set(key, count); return count; },
});
const videos = [
  { id: 7, title: "Unavailable fixture", youtubeUrl: "https://youtu.be/broken00001", isAvailable: false },
  { id: 8, title: "Unknown fixture", youtubeUrl: "https://youtu.be/unknown0001", isAvailable: false },
  { id: 9, title: "Recovered fixture", youtubeUrl: "https://youtu.be/recover0001", isAvailable: false },
  { id: 10, title: "Visible fixture", youtubeUrl: "https://youtu.be/visible0001", isAvailable: true },
].map(v => ({ ...v, userId: 2, language: "English", category: "Musical", description: "", imageUrl: "", lastCheckedAt: null }));
// Recover the first video, then leave enough time to observe intermediate UI.
if (process.env.PROGRESS_FIXTURE === "1") [videos[0], videos[2]] = [videos[2], videos[0]];
// Fail closed: any unimplemented storage operation is a test failure, not a DB call.
for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(storage))) {
  if (key !== "constructor") (storage as any)[key] = async () => { throw new Error(`Unimplemented fixture storage: ${key}`); };
}
Object.assign(storage, {
  getUserByUsername: async () => accounts[0], // suppress production supervisor seeding
  getUsers: async () => accounts,
  getUsersByUsername: async (name: string) => accounts.filter(u => u.username === name),
  getUser: async (id: number) => accounts.find(u => u.id === id),
  updateVideoHealthEmailSettings: async (id: number, data: object) => { Object.assign(accounts.find(u => u.id === id), data); },
  getAllowedIps: async () => [],
  getPmsEnabledUsers: async () => serviceFixture ? [accounts[1]] : [],
  getAccessCodeByCode: async () => undefined,
  getPmsGuestByRoomAndName: async (id: number, room: string, name: string) =>
    serviceFixture && id === 2 && room === pmsGuest.roomNumber && name === pmsGuest.guestLastName ? pmsGuest : undefined,
  getPmsGuestsByUserId: async (id: number) => serviceFixture && id === 2 ? [pmsGuest] : [],
  getServiceButtonsByUserId: async (id: number) => serviceButtons.filter(b => b.userId === id),
  updateUserWebrtc: async (id: number, data: object) => Object.assign(accounts.find(u => u.id === id)!, data),
  createServiceButton: async (data: object) => {
    const button = { id: Math.max(0, ...serviceButtons.map(b => b.id)) + 1, ...data };
    serviceButtons.push(button); return button;
  },
  updateServiceButton: async (id: number, data: object) => Object.assign(serviceButtons.find(b => b.id === id)!, data),
  deleteServiceButton: async (id: number) => { const index = serviceButtons.findIndex(b => b.id === id); if (index >= 0) serviceButtons.splice(index, 1); },
  getVideosByUserId: async () => videos, // owner and explicit shared recipient see same records
  getVideo: async (id: number) => videos.find(v => v.id === id),
  getUnavailableVideoCountsByUserIds: async (ids: number[]) => new Map(ids.map(id => [id, videos.filter(v => !v.isAvailable).length])),
  updateVideo: async (id: number, data: object) => Object.assign(videos.find(v => v.id === id)!, data),
  updateVideoAvailability: async (id: number, isAvailable: boolean) => Object.assign(videos.find(v => v.id === id)!, { isAvailable }),
});
global.fetch = async input => {
  if (process.env.PROGRESS_FIXTURE === "1") await new Promise(resolve => setTimeout(resolve, 700));
  const url = String(input);
  if (url.includes("googleapis.com")) return Response.json({ items: [{ id: { videoId: "replace0001" }, snippet: { title: "Approved candidate" } }] });
  const decoded = decodeURIComponent(url);
  if (decoded.includes("broken00001")) return new Response("", { status: 404 });
  if (decoded.includes("unknown0001")) return new Response("", { status: 403 });
  return Response.json({ title: "Fixture metadata" });
};
const app = express();
app.use(express.json());
const server = createServer(app);
const { runHealthCheckForUnavailableVideos } = await import("../../server/video-health");
const jobs: import("../../shared/video-health-progress").VideoRetryJob[] = [];
const retryJobs = {
  list: async () => [...jobs],
  start: async (userId: number, _actor: number) => {
    const existing = jobs.find(j => j.userId === userId && !j.finishedAt);
    if (existing) return existing;
    const job: import("../../shared/video-health-progress").VideoRetryJob = {
      id: crypto.randomUUID(), userId, status: "running", checked: 0,
      total: videos.filter(v => !v.isAvailable).length, recovered: 0,
      createdAt: new Date().toISOString(), finishedAt: null, error: null,
      result: { checked: 0, recovered: 0, stillBroken: 0, unknown: 0, results: [] },
    };
    jobs.splice(0, jobs.length, job);
    void runHealthCheckForUnavailableVideos(userId, p => Object.assign(job, p)).then(result => {
      job.result = result; job.status = "complete"; job.finishedAt = new Date().toISOString();
    });
    return job;
  },
};
// Browser fixtures never connect to a database; real shared guest limits are
// covered by the disposable-database multi-process suite. LIMIT_FIXTURE lets a
// test drive the injected (test-only) limiters over IPC: "open", a fixed wait
// window ending at an absolute time, or "down" (limiter storage unavailable).
type LimitMode = { kind: "open" } | { kind: "wait"; until: number } | { kind: "down" };
const limitModes: Record<"account" | "guest", LimitMode> = { account: { kind: "open" }, guest: { kind: "open" } };
const limiter = (name: "account" | "guest") => async () => {
  const mode = limitModes[name];
  if (mode.kind === "down") throw new Error("Fixture limiter unavailable");
  return mode.kind === "wait" ? Math.max(0, Math.ceil((mode.until - Date.now()) / 1000)) : 0;
};
if (process.env.LIMIT_FIXTURE === "1") {
  process.on("message", (m: any) => {
    if (m?.limit !== "account" && m?.limit !== "guest") return;
    limitModes[m.limit as "account" | "guest"] = m.mode.kind === "wait"
      ? { kind: "wait", until: Date.now() + m.mode.seconds * 1000 } : m.mode;
    process.send?.({ ack: m.id });
  });
}
const limitFixture = process.env.LIMIT_FIXTURE === "1";
await registerRoutes(server, app, sessionFixture(),
  limitFixture ? limiter("account") : accountLoginLimitFixture,
  limitFixture ? limiter("guest") : async () => 0, retryJobs);
const publicDir = path.resolve(process.env.FIXTURE_PUBLIC_DIR || "dist/public");
app.use(express.static(publicDir));
app.get("/{*path}", (_req, res) => res.sendFile(path.join(publicDir, "index.html")));
server.listen(0, "127.0.0.1", () => {
  process.send?.({ port: (server.address() as import("node:net").AddressInfo).port });
});
