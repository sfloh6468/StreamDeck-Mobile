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
    const matchingUsers = await storage.getUsersByUsername(username);
    const user = matchingUsers.find((u) => u.password === password);
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
    if (!user.isActive && user.role === "hotel") {
      return res.status(403).json({ message: "This account has been deactivated. Please contact the administrator." });
    }
    (req.session as any).userId = user.id;
    (req.session as any).role = user.role;
    let logoUrl = user.logoUrl;
    if (!logoUrl && user.parentUserId) {
      const parent = await storage.getUser(user.parentUserId);
      if (parent) logoUrl = parent.logoUrl;
    }
    return res.json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName, logoUrl });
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
    let logoUrl = user.logoUrl;
    if (!logoUrl && user.parentUserId) {
      const parent = await storage.getUser(user.parentUserId);
      if (parent) logoUrl = parent.logoUrl;
    }
    return res.json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName, logoUrl });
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
      logoUrl: u.logoUrl,
      isActive: u.isActive,
      parentUserId: u.parentUserId,
      createdAt: u.createdAt,
    }));
    return res.json(filtered);
  });

  // Supervisor: Create manager or hotel user
  app.post("/api/users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const { username, password, hotelName, role: newRole, logoUrl } = req.body;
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
    if (targetRole !== "hotel") {
      const existing = await storage.getUserByUsername(username);
      if (existing) {
        return res.status(409).json({ message: "Username already exists" });
      }
    }
    const user = await storage.createUser({ username, password, role: targetRole, hotelName, logoUrl: logoUrl || null });
    return res.status(201).json({ id: user.id, username: user.username, role: user.role, hotelName: user.hotelName, logoUrl: user.logoUrl, isActive: user.isActive, parentUserId: user.parentUserId });
  });

  // Supervisor or Manager: Create sub-account for a hotel user (shared library)
  app.post("/api/users/:id/sub-account", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor" && role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const parentId = parseInt(req.params.id);
    if (isNaN(parentId)) return res.status(400).json({ message: "Invalid ID" });
    const parentUser = await storage.getUser(parentId);
    if (!parentUser || parentUser.role !== "hotel") {
      return res.status(400).json({ message: "Parent must be a hotel guest account" });
    }
    if (parentUser.parentUserId) {
      return res.status(400).json({ message: "Cannot create sub-account from another sub-account" });
    }
    const { password } = req.body;
    if (!password) return res.status(400).json({ message: "Password is required" });
    const allMatching = await storage.getUsersByUsername(parentUser.username);
    if (allMatching.some((u) => u.password === password)) {
      return res.status(409).json({ message: "A user with this username and password already exists" });
    }
    const sub = await storage.createUser({
      username: parentUser.username,
      password,
      role: "hotel",
      hotelName: parentUser.hotelName,
      parentUserId: parentId,
    });
    return res.status(201).json({ id: sub.id, username: sub.username, role: sub.role, hotelName: sub.hotelName, isActive: sub.isActive, parentUserId: sub.parentUserId });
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

  // Supervisor: Update user details (username, hotelName)
  app.patch("/api/users/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const targetUser = await storage.getUser(id);
    if (!targetUser) return res.status(404).json({ message: "User not found" });
    if (targetUser.role === "supervisor") return res.status(403).json({ message: "Cannot edit supervisor account" });
    const { username, hotelName } = req.body;
    if (!username && !hotelName) return res.status(400).json({ message: "Nothing to update" });
    const updateData: { username?: string; hotelName?: string } = {};
    if (username) updateData.username = username;
    if (hotelName) updateData.hotelName = hotelName;
    if (username && targetUser.role !== "hotel") {
      const existing = await storage.getUserByUsername(username);
      if (existing && existing.id !== id) {
        return res.status(409).json({ message: "Username already exists" });
      }
    }
    const updated = await storage.updateUser(id, updateData);
    if (targetUser.role === "hotel" && !targetUser.parentUserId) {
      const allUsers = await storage.getUsers();
      const subs = allUsers.filter((u) => u.parentUserId === id);
      if (subs.length > 0) {
        const subUpdate: { username?: string; hotelName?: string } = {};
        if (updateData.username) subUpdate.username = updateData.username;
        if (updateData.hotelName) subUpdate.hotelName = updateData.hotelName;
        for (const sub of subs) {
          await storage.updateUser(sub.id, subUpdate);
        }
      }
    }
    return res.json({ id: updated.id, username: updated.username, role: updated.role, hotelName: updated.hotelName, logoUrl: updated.logoUrl, isActive: updated.isActive, parentUserId: updated.parentUserId });
  });

  // Supervisor: Update logo for any user
  app.patch("/api/users/:id/logo", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const { logoUrl } = req.body;
    await storage.updateUserLogo(id, logoUrl || null);
    return res.json({ message: "Logo updated" });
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
      parentUserId: u.parentUserId,
    }));
    return res.json(hotelUsers);
  });

  // Manager: Get videos for a specific hotel user (resolves to parent library)
  app.get("/api/videos/user/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser || targetUser.role !== "hotel") {
      return res.status(400).json({ message: "Target user must be a hotel guest account" });
    }
    const libraryOwnerId = targetUser.parentUserId || targetUser.id;
    const vids = await storage.getVideosByUserId(libraryOwnerId);
    return res.json(vids);
  });

  // Manager: Add video for a specific hotel user (resolves to parent library)
  app.post("/api/videos/user/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser || targetUser.role !== "hotel") {
      return res.status(400).json({ message: "Target user must be a hotel guest account" });
    }
    const libraryOwnerId = targetUser.parentUserId || targetUser.id;
    const result = insertVideoSchema.safeParse({ ...req.body, userId: libraryOwnerId });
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

  // Manager: Get shares for a specific video
  app.get("/api/videos/:videoId/shares", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const videoId = parseInt(req.params.videoId);
    if (isNaN(videoId)) return res.status(400).json({ message: "Invalid video ID" });
    const video = await storage.getVideo(videoId);
    if (!video) return res.status(404).json({ message: "Video not found" });
    const videoOwner = await storage.getUser(video.userId);
    if (!videoOwner || videoOwner.role !== "hotel") return res.status(403).json({ message: "Cannot manage shares for this video" });
    const shares = await storage.getSharesByVideoId(videoId);
    return res.json(shares);
  });

  // Manager: Bulk update shares for a video (set exact list of shared user IDs)
  app.put("/api/videos/:videoId/shares", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const videoId = parseInt(req.params.videoId);
    if (isNaN(videoId)) return res.status(400).json({ message: "Invalid video ID" });
    const { userIds } = req.body;
    if (!Array.isArray(userIds)) return res.status(400).json({ message: "userIds must be an array" });
    const video = await storage.getVideo(videoId);
    if (!video) return res.status(404).json({ message: "Video not found" });
    const videoOwner = await storage.getUser(video.userId);
    if (!videoOwner || videoOwner.role !== "hotel") return res.status(403).json({ message: "Cannot manage shares for this video" });
    await storage.deleteSharesByVideoId(videoId);
    const shares = [];
    for (const uid of userIds) {
      const parsedUid = parseInt(uid);
      if (isNaN(parsedUid)) continue;
      if (parsedUid === video.userId) continue;
      const targetUser = await storage.getUser(parsedUid);
      if (!targetUser || targetUser.role !== "hotel") continue;
      const share = await storage.shareVideo(videoId, parsedUid);
      shares.push(share);
    }
    return res.json(shares);
  });

  // Hotel guest: Get own videos (read-only) - sub-accounts see parent's library
  app.get("/api/videos", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.status(401).json({ message: "Not authenticated" });
    const user = await storage.getUser(userId);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const libraryOwnerId = user.parentUserId || user.id;
    const vids = await storage.getVideosByUserId(libraryOwnerId);
    return res.json(vids);
  });

  // Seed superuser account
  const superuser = await storage.getUserByUsername("Superuser");
  if (!superuser) {
    const superuserPassword = process.env.SUPERVISOR_PASSWORD;
    if (!superuserPassword) {
      console.error("SUPERVISOR_PASSWORD environment variable is not set. Superuser account will not be created.");
    } else {
      await storage.createUser({
        username: "Superuser",
        password: superuserPassword,
        role: "supervisor",
        hotelName: "System Admin",
      });
    }
  }

  return httpServer;
}
