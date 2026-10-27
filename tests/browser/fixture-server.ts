// Test-only entrypoint: never imports server/index or connects to a real database.
import express from "express";
import { createServer } from "node:http";
import path from "node:path";

process.env.DATABASE_URL = "postgresql://fixture:fixture@127.0.0.1:1/never_connect";
process.env.SESSION_SECRET = "disposable-browser-fixture-session";
process.env.YOUTUBE_API_KEY = "fixture-only";
const { storage } = await import("../../server/storage");
const { registerRoutes } = await import("../../server/routes");
const accounts = [
  { id: 1, username: "manager", role: "manager" },
  { id: 2, username: "owner", role: "hotel" },
  { id: 3, username: "shared", role: "hotel" },
  { id: 4, username: "room", role: "hotel", parentUserId: 2 },
].map(u => ({ parentUserId: null, ...u, password: "fixture-only", hotelName: `Fixture ${u.username}`, isActive: true }));
const videos = [
  { id: 7, title: "Unavailable fixture", youtubeUrl: "https://youtu.be/broken00001", isAvailable: false },
  { id: 8, title: "Unknown fixture", youtubeUrl: "https://youtu.be/unknown0001", isAvailable: false },
  { id: 9, title: "Recovered fixture", youtubeUrl: "https://youtu.be/recover0001", isAvailable: false },
  { id: 10, title: "Visible fixture", youtubeUrl: "https://youtu.be/visible0001", isAvailable: true },
].map(v => ({ ...v, userId: 2, language: "English", category: "Musical", description: "", imageUrl: "", lastCheckedAt: null }));
// Fail closed: any unimplemented storage operation is a test failure, not a DB call.
for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(storage))) {
  if (key !== "constructor") (storage as any)[key] = async () => { throw new Error(`Unimplemented fixture storage: ${key}`); };
}
Object.assign(storage, {
  getUserByUsername: async () => accounts[0], // suppress production supervisor seeding
  getUsers: async () => accounts,
  getUsersByUsername: async (name: string) => accounts.filter(u => u.username === name),
  getUser: async (id: number) => accounts.find(u => u.id === id),
  getAllowedIps: async () => [],
  getPmsEnabledUsers: async () => [],
  getServiceButtonsByUserId: async () => [],
  getVideosByUserId: async () => videos, // owner and explicit shared recipient see same records
  getVideo: async (id: number) => videos.find(v => v.id === id),
  getUnavailableVideoCountsByUserIds: async (ids: number[]) => new Map(ids.map(id => [id, videos.filter(v => !v.isAvailable).length])),
  updateVideo: async (id: number, data: object) => Object.assign(videos.find(v => v.id === id)!, data),
  updateVideoAvailability: async (id: number, isAvailable: boolean) => Object.assign(videos.find(v => v.id === id)!, { isAvailable }),
});
global.fetch = async input => {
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
await registerRoutes(server, app);
app.use(express.static(path.resolve("dist/public")));
app.get("/{*path}", (_req, res) => res.sendFile(path.resolve("dist/public/index.html")));
server.listen(0, "127.0.0.1", () => {
  process.send?.({ port: (server.address() as import("node:net").AddressInfo).port });
});
