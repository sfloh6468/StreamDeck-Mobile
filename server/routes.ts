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

  app.post("/api/auth/login", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: "Username and password required" });
    }
    const user = await storage.getUserByUsername(username);
    if (!user || user.password !== password) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
    if (!user.isActive && user.role === "hotel") {
      return res.status(403).json({ message: "This account has been deactivated. Please contact the administrator." });
    }
    (req.session as any).userId = user.id;
    (req.session as any).role = user.role;
    return res.json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName });
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => {
      res.json({ message: "Logged out" });
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.json(null);
    const user = await storage.getUser(userId);
    if (!user) return res.json(null);
    return res.json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName });
  });

  // Supervisor: List all non-supervisor users
  app.get("/api/users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const allUsers = await storage.getUsers();
    const filtered = allUsers.filter((u) => u.role !== "supervisor").map((u) => ({
      id: u.id,
      username: u.username,
      role: u.role,
      hotelName: u.hotelName,
      isActive: u.isActive,
      createdAt: u.createdAt,
    }));
    return res.json(filtered);
  });

  // Supervisor: Create manager or hotel user
  app.post("/api/users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const { username, password, hotelName, role: newRole } = req.body;
    if (!username || !password || !hotelName) {
      return res.status(400).json({ message: "Username, password, and hotel name are required" });
    }
    const targetRole = newRole === "manager" ? "manager" : "hotel";
    if (targetRole === "manager") {
      const allUsers = await storage.getUsers();
      const existingManager = allUsers.find((u) => u.role === "manager");
      if (existingManager) {
        return res.status(409).json({ message: "A Manager account already exists. Only one is allowed." });
      }
    }
    const existing = await storage.getUserByUsername(username);
    if (existing) {
      return res.status(409).json({ message: "Username already exists" });
    }
    const user = await storage.createUser({ username, password, role: targetRole, hotelName });
    return res.status(201).json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName, isActive: user.isActive });
  });

  // Supervisor: Change password for any user
  app.patch("/api/users/:id/password", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const { password } = req.body;
    if (!password) return res.status(400).json({ message: "Password is required" });
    await storage.updateUserPassword(id, password);
    return res.json({ message: "Password updated" });
  });

  // Supervisor or Manager: Toggle active status of a hotel user
  app.patch("/api/users/:id/toggle-active", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor" && role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const targetUser = await storage.getUser(id);
    if (!targetUser || targetUser.role !== "hotel") {
      return res.status(400).json({ message: "Can only toggle active status for hotel guest accounts" });
    }
    const newStatus = !targetUser.isActive;
    await storage.updateUserActiveStatus(id, newStatus);
    return res.json({ id, isActive: newStatus });
  });

  // Supervisor: Delete user
  app.delete("/api/users/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteUser(id);
    return res.status(204).send();
  });

  // Manager: List hotel (guest) users for video management
  app.get("/api/hotel-users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const allUsers = await storage.getUsers();
    const hotelUsers = allUsers.filter((u) => u.role === "hotel").map((u) => ({
      id: u.id,
      username: u.username,
      hotelName: u.hotelName,
      isActive: u.isActive,
    }));
    return res.json(hotelUsers);
  });

  // Manager: Get videos for a specific hotel user
  app.get("/api/videos/user/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser || targetUser.role !== "hotel") {
      return res.status(400).json({ message: "Target user must be a hotel guest account" });
    }
    const vids = await storage.getVideosByUserId(userId);
    return res.json(vids);
  });

  // Manager: Add video for a specific hotel user
  app.post("/api/videos/user/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser || targetUser.role !== "hotel") {
      return res.status(400).json({ message: "Target user must be a hotel guest account" });
    }
    const result = insertVideoSchema.safeParse({ ...req.body, userId });
    if (!result.success) {
      return res.status(400).json({ message: "Invalid video data" });
    }
    const video = await storage.createVideo(result.data);
    return res.status(201).json(video);
  });

  // Manager: Delete video (verify it belongs to a hotel user)
  app.delete("/api/videos/manage/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const video = await storage.getVideo(id);
    if (!video) return res.status(404).json({ message: "Video not found" });
    const videoOwner = await storage.getUser(video.userId);
    if (!videoOwner || videoOwner.role !== "hotel") {
      return res.status(403).json({ message: "Cannot delete this video" });
    }
    await storage.deleteVideo(id);
    return res.status(204).send();
  });

  // Hotel guest: Get own videos (read-only)
  app.get("/api/videos", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.status(401).json({ message: "Not authenticated" });
    const vids = await storage.getVideosByUserId(userId);
    return res.json(vids);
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
