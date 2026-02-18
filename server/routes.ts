import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { insertVideoSchema } from "@shared/schema";
import session from "express-session";
import MemoryStore from "memorystore";

export async function registerRoutes(
  httpServer: Server,
  app: Express,
): Promise<Server> {
  const MemStore = MemoryStore(session);

  app.use(
    session({
      secret: process.env.SESSION_SECRET || "streamdeck-tv-secret",
      resave: false,
      saveUninitialized: false,
      store: new MemStore({ checkPeriod: 86400000 }),
      cookie: { maxAge: 24 * 60 * 60 * 1000 },
    }),
  );

  // Auth: Login
  app.post("/api/auth/login", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: "Username and password required" });
    }
    const user = await storage.getUserByUsername(username);
    if (!user || user.password !== password) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
    (req.session as any).userId = user.id;
    (req.session as any).role = user.role;
    return res.json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName });
  });

  // Auth: Logout
  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => {
      res.json({ message: "Logged out" });
    });
  });

  // Auth: Get current user
  app.get("/api/auth/me", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.json(null);
    const user = await storage.getUser(userId);
    if (!user) return res.json(null);
    return res.json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName });
  });

  // Supervisor: List all hotel users
  app.get("/api/users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const allUsers = await storage.getUsers();
    const hotelUsers = allUsers.filter((u) => u.role === "hotel").map((u) => ({
      id: u.id,
      username: u.username,
      hotelName: u.hotelName,
      createdAt: u.createdAt,
    }));
    return res.json(hotelUsers);
  });

  // Supervisor: Create hotel user
  app.post("/api/users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const { username, password, hotelName } = req.body;
    if (!username || !password || !hotelName) {
      return res.status(400).json({ message: "Username, password, and hotel name are required" });
    }
    const existing = await storage.getUserByUsername(username);
    if (existing) {
      return res.status(409).json({ message: "Username already exists" });
    }
    const user = await storage.createUser({ username, password, role: "hotel", hotelName });
    return res.status(201).json({ id: user.id, username: user.username, hotelName: user.hotelName });
  });

  // Supervisor: Delete hotel user
  app.delete("/api/users/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteUser(id);
    return res.status(204).send();
  });

  // Videos: Get videos for current user
  app.get("/api/videos", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.status(401).json({ message: "Not authenticated" });
    const vids = await storage.getVideosByUserId(userId);
    return res.json(vids);
  });

  // Videos: Create video for current user
  app.post("/api/videos", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.status(401).json({ message: "Not authenticated" });
    const result = insertVideoSchema.safeParse({ ...req.body, userId });
    if (!result.success) {
      return res.status(400).json({ message: "Invalid video data" });
    }
    const video = await storage.createVideo(result.data);
    return res.status(201).json(video);
  });

  // Videos: Delete video
  app.delete("/api/videos/:id", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.status(401).json({ message: "Not authenticated" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const video = await storage.getVideo(id);
    if (!video || video.userId !== userId) {
      return res.status(403).json({ message: "Not allowed" });
    }
    await storage.deleteVideo(id);
    return res.status(204).send();
  });

  // Seed supervisor account
  const supervisor = await storage.getUserByUsername("supervisor");
  if (!supervisor) {
    await storage.createUser({
      username: "supervisor",
      password: "Aa@1234567890",
      role: "supervisor",
      hotelName: "System Admin",
    });
  }

  return httpServer;
}
