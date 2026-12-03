import type { Express, Request, Response } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { isAccountPasswordHash, verifyAccountPassword } from "./account-password";
import { accountLoginSource, consumeAccountLogin } from "./account-login-limit";
import { consumeGuestLogin } from "./guest-login-limit";
import { insertVideoSchema, insertServiceButtonSchema, videoHealthEmailSettingsSchema } from "@shared/schema";
import { emailDeliveryConfigured } from "./video-health-email";
import session from "express-session";
import { sessionStore, admitSession, isEndedStay, MAX_GUEST_SESSIONS, CredentialsChangedError } from "./session-store";
import { pmsManager } from "./pms/manager";
import { parseWebhookEvent } from "./pms/opera-cloud";
import { randomUUID } from "crypto";
import { generateAccessCode } from "./access-code";
import { normalizeServiceUrl, validateGuestContact } from "@shared/service-links";
import { resolveGuestContact, stayReference, type StayReference } from "./guest-contact";
import { registerRoomAccessRoutes, resolveRoomPass } from "./room-access";
import { parseVideoUrl, probeVideo } from "./video-probe";
import { runManualHealthCheckForUser, runHealthCheckForVideo, searchYouTubeByTitle, runHealthCheckForAllUnavailable } from "./video-health";
import { listVideoRetryJobs, startVideoRetryJob } from "./video-retry-jobs";

export async function registerRoutes(
  httpServer: Server,
  app: Express,
  sessions: { store: session.Store; admit: typeof admitSession } = { store: sessionStore, admit: admitSession },
  accountLoginLimiter: typeof consumeAccountLogin = consumeAccountLogin,
  guestLoginLimiter: typeof consumeGuestLogin = consumeGuestLogin,
  retryJobs = { list: listVideoRetryJobs, start: startVideoRetryJob },
): Promise<Server> {
  if ((retryJobs.list !== listVideoRetryJobs || retryJobs.start !== startVideoRetryJob) && process.env.NODE_ENV !== "test") {
    throw new Error("Retry job overrides are only permitted in tests");
  }
  async function admitAccountSession(req: Request, res: Response, identity: Parameters<typeof admitSession>[1], version: number) {
    try {
      return await sessions.admit(req, identity, version);
    } catch (error) {
      if (!(error instanceof CredentialsChangedError)) throw error;
      res.status(401).json({ message: error.message });
      return false;
    }
  }
  if (accountLoginLimiter !== consumeAccountLogin && process.env.NODE_ENV !== "test") {
    throw new Error("Account login limiter overrides are only permitted in tests");
  }
  if (guestLoginLimiter !== consumeGuestLogin && process.env.NODE_ENV !== "test") {
    throw new Error("Guest login limiter overrides are only permitted in tests");
  }
  const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET || "streamdeck-tv-secret",
    resave: false,
    saveUninitialized: false,
    store: sessions.store,
    cookie: { maxAge: 24 * 60 * 60 * 1000 },
  });

  app.use(sessionMiddleware);

  // Re-check current stay on every API request, not only the login screen.
  app.use(async (req, res, next) => {
    const current = req.session as any;
    if (!req.path.startsWith("/api/") || (!current.roomPass && !current.pmsStay) ||
        ["/api/auth/logout", "/api/auth/login", "/api/auth/room-login"].includes(req.path)) return next();
    try {
      await resolveGuestContact(current);
      return next();
    } catch (error) {
      if (!isEndedStay(error)) return next(error);
      await new Promise<void>((resolve, reject) => req.session.destroy(err => err ? reject(err) : resolve()));
      return res.status(401).json({ message: "Your stay has ended or changed. Please sign in again." });
    }
  });

  app.use(async (req, res, next) => {
    if (req.path.startsWith("/api/auth/login") || req.path.startsWith("/api/auth/me") || req.path.startsWith("/api/ip-check") || req.path.startsWith("/api/webhooks/opera/")) {
      return next();
    }
    const role = (req.session as any)?.role;
    if (role === "supervisor" || role === "manager") {
      return next();
    }
    const ips = await storage.getAllowedIps();
    if (ips.length === 0) {
      return next();
    }
    const clientIp = req.headers["x-forwarded-for"]
      ? (req.headers["x-forwarded-for"] as string).split(",")[0].trim()
      : req.ip || req.socket.remoteAddress || "";
    const normalizedIp = clientIp.replace(/^::ffff:/, "");
    const allowed = ips.some((entry) => entry.ip === normalizedIp || entry.ip === clientIp);
    if (!allowed && role) {
      return next();
    }
    if (!allowed && !role) {
      if (req.path.startsWith("/api/")) {
        return res.status(403).json({ message: "Access denied. Your IP is not authorized." });
      }
    }
    return next();
  });

  app.get("/api/ip-check", async (req, res) => {
    const ips = await storage.getAllowedIps();
    if (ips.length === 0) {
      return res.json({ allowed: true, ip: "" });
    }
    const clientIp = req.headers["x-forwarded-for"]
      ? (req.headers["x-forwarded-for"] as string).split(",")[0].trim()
      : req.ip || req.socket.remoteAddress || "";
    const normalizedIp = clientIp.replace(/^::ffff:/, "");
    const allowed = ips.some((entry) => entry.ip === normalizedIp || entry.ip === clientIp);
    return res.json({ allowed, ip: normalizedIp });
  });

  registerRoomAccessRoutes(app, {
    async login(req, res, hotel, pass) {
      if (!await admitAccountSession(req, res, { userId: hotel.id, role: "hotel", roomPass: pass }, hotel.credentialVersion)) {
        if (res.headersSent) return;
        res.status(429).json({ message: "Too many active guest sessions. Please contact reception." });
        return;
      }
      res.json({
        id: hotel.id, username: hotel.username, role: "hotel", hotelName: hotel.hotelName,
        logoUrl: hotel.logoUrl, landingPageEnabled: hotel.landingPageEnabled,
        landingImage1: hotel.landingImage1, landingImage2: hotel.landingImage2, landingImage3: hotel.landingImage3,
        webrtcButtonImage: hotel.webrtcButtonImage, webrtcUrl: hotel.webrtcUrl,
        ...await resolveRoomPass(hotel.id, pass),
      });
    },
  });

  app.post("/api/auth/login", async (req, res) => {
    const { username, password } = req.body;
    if (typeof username !== "string" || !username || typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Username and password required" });
    }

    let retryAfter: number;
    try {
      retryAfter = await accountLoginLimiter(accountLoginSource(req), username);
    } catch {
      // Never fall back to unprotected, expensive password checks.
      return res.status(503).set("Retry-After", "30").json({
        message: "Sign-in is temporarily unavailable. Please try again in 30 seconds.",
        retryAfter: 30,
      });
    }
    let pmsStay: StayReference | undefined;
    const matchingUsers = await storage.getUsersByUsername(username);
    if (!retryAfter && matchingUsers.length === 0) {
      // Do equivalent password work for unknown names; do not expose existence
      // through a fast rejection. This is never run after the shared limit.
      await verifyAccountPassword(password, `$account$scrypt$v1$${"0".repeat(32)}$${"0".repeat(128)}`);
    }
    let user;
    for (const candidate of retryAfter ? [] : matchingUsers) {
      if (!await verifyAccountPassword(password, candidate.password)) continue;
      if (!isAccountPasswordHash(candidate.password) &&
          !await storage.upgradeUserPassword(candidate.id, candidate.password)) continue;
      user = candidate;
      break;
    }

    let guestRetryAfter = 0;
    let guestLimiterUnavailable = false;
    const allowGuestFallback = async (kind: Parameters<typeof consumeGuestLogin>[0]) => {
      try {
        const wait = await guestLoginLimiter(kind, accountLoginSource(req), username);
        guestRetryAfter = Math.max(guestRetryAfter, wait);
        return wait === 0;
      } catch {
        guestLimiterUnavailable = true;
        return false;
      }
    };
    if (!user && await allowGuestFallback("access-code")) {
      for (const u of matchingUsers) {
        if (u.role !== "hotel") continue;
        const parentId = u.parentUserId || u.id;
        const accessCode = await storage.getAccessCodeByCode(password, parentId);
        if (accessCode) {
          if (accessCode.status === "expired") {
            return res.status(401).json({ message: "This access code has expired." });
          }
          if (accessCode.status === "active" && accessCode.expiresAt && new Date() > accessCode.expiresAt) {
            return res.status(401).json({ message: "This access code has expired." });
          }
          if (accessCode.status === "unused") {
            await storage.activateAccessCode(accessCode.id);
          }
          user = u;
          break;
        }
      }
    }

    if (!user && await allowGuestFallback("pms")) {
      const pmsEnabledUsers = await storage.getPmsEnabledUsers();
      for (const pmsUser of pmsEnabledUsers) {
        if (pmsUser.role !== "hotel" || pmsUser.parentUserId) continue;
        const pmsGuest = await storage.getPmsGuestByRoomAndName(pmsUser.id, username, password);
        if (pmsGuest) {
          user = pmsUser;
          pmsStay = stayReference(pmsGuest);
          break;
        }
      }
    }

    if (!user) {
      if (guestLimiterUnavailable) {
        return res.status(503).set("Retry-After", "30").json({
          message: "Sign-in is temporarily unavailable. Please try again in 30 seconds.",
          retryAfter: 30,
        });
      }
      retryAfter = Math.max(retryAfter, guestRetryAfter);
      if (retryAfter) {
        return res.status(429).set("Retry-After", String(retryAfter)).json({
          message: `Too many sign-in attempts. Please try again in ${retryAfter} seconds.`,
          retryAfter,
        });
      }
      return res.status(401).json({ message: "Invalid credentials" });
    }
    if (!user.isActive && user.role === "hotel") {
      return res.status(403).json({ message: "This account has been deactivated. Please contact the administrator." });
    }

    if (!await admitAccountSession(req, res, { userId: user.id, role: user.role, pmsStay }, user.credentialVersion)) {
        if (res.headersSent) return;
        return res.status(429).json({ message: `Too many active sessions (max ${MAX_GUEST_SESSIONS}). Please try again later or ask another device to log out.` });
    }

    let logoUrl = user.logoUrl;
    let landingPageEnabled = user.landingPageEnabled;
    let landingImage1 = user.landingImage1;
    let landingImage2 = user.landingImage2;
    let landingImage3 = user.landingImage3;
    let webrtcButtonImage = user.webrtcButtonImage;
    let webrtcUrl = user.webrtcUrl;
    if (user.parentUserId) {
      const parent = await storage.getUser(user.parentUserId);
      if (parent) {
        if (!logoUrl) logoUrl = parent.logoUrl;
        landingPageEnabled = parent.landingPageEnabled;
        landingImage1 = parent.landingImage1;
        landingImage2 = parent.landingImage2;
        landingImage3 = parent.landingImage3;
        webrtcButtonImage = parent.webrtcButtonImage;
        webrtcUrl = parent.webrtcUrl;
      }
    }
    return res.json({
      id: user.id, username: user.username, role: user.role, hotelName: user.hotelName, logoUrl,
      landingPageEnabled, landingImage1, landingImage2, landingImage3,
      webrtcButtonImage, webrtcUrl,
      ...await resolveGuestContact(req.session as any),
    });
  });

  app.post("/api/auth/logout", (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie("connect.sid");
      res.json({ message: "Logged out" });
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.json(null);
    const user = await storage.getUser(userId);
    if (!user || !user.isActive) return res.json(null);
    let contact;
    try { contact = await resolveGuestContact(req.session as any); }
    catch { return res.status(401).json({ message: "Your stay has changed. Please sign in again." }); }
    let logoUrl = user.logoUrl;
    let landingPageEnabled = user.landingPageEnabled;
    let landingImage1 = user.landingImage1;
    let landingImage2 = user.landingImage2;
    let landingImage3 = user.landingImage3;
    let webrtcButtonImage = user.webrtcButtonImage;
    let webrtcUrl = user.webrtcUrl;
    if (user.parentUserId) {
      const parent = await storage.getUser(user.parentUserId);
      if (parent) {
        if (!logoUrl) logoUrl = parent.logoUrl;
        landingPageEnabled = parent.landingPageEnabled;
        landingImage1 = parent.landingImage1;
        landingImage2 = parent.landingImage2;
        landingImage3 = parent.landingImage3;
        webrtcButtonImage = parent.webrtcButtonImage;
        webrtcUrl = parent.webrtcUrl;
      }
    }
    return res.json({
      id: user.id, username: user.username, role: user.role, hotelName: user.hotelName, logoUrl,
      landingPageEnabled, landingImage1, landingImage2, landingImage3,
      webrtcButtonImage, webrtcUrl,
      ...contact,
    });
  });

  app.get("/api/auth/guest-contact", async (req, res) => {
    const user = await storage.getUser((req.session as any).userId);
    if (!user || !user.isActive || user.role !== "hotel") return res.status(401).json({ message: "Please sign in as a guest." });
    res.set("Cache-Control", "no-store");
    try { return res.json(await resolveGuestContact(req.session as any)); }
    catch { return res.status(401).json({ message: "Your stay has changed. Please sign in again." }); }
  });

  app.post("/api/auth/guest-contact", async (req, res) => {
    const user = await storage.getUser((req.session as any).userId);
    if (!user || !user.isActive || user.role !== "hotel") return res.status(401).json({ message: "Please sign in as a guest." });
    if ((req.session as any).pmsStay || (req.session as any).roomPass) return res.status(403).json({ message: "Guest details are supplied by your verified stay." });
    try {
      (req.session as any).guestContact = validateGuestContact(req.body);
      return res.json(await resolveGuestContact(req.session as any));
    } catch (err) { return res.status(400).json({ message: (err as Error).message }); }
  });

  app.get("/api/manager/video-health-emails", async (req, res) => {
    const manager = await storage.getUser((req.session as any)?.userId);
    if (!manager || manager.role !== "manager" || !manager.isActive) return res.status(403).json({ message: "Forbidden" });
    res.set("Cache-Control", "no-store");
    return res.json({
      email: manager.email, videoHealthEmailsEnabled: manager.videoHealthEmailsEnabled,
      deliveryConfigured: emailDeliveryConfigured(),
    });
  });

  app.patch("/api/manager/video-health-emails", async (req, res) => {
    const manager = await storage.getUser((req.session as any)?.userId);
    if (!manager || manager.role !== "manager" || !manager.isActive) return res.status(403).json({ message: "Forbidden" });
    const parsed = videoHealthEmailSettingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Enter a valid email address and notification preference." });
    await storage.updateVideoHealthEmailSettings(manager.id, parsed.data);
    res.set("Cache-Control", "no-store");
    return res.json({ ...parsed.data, deliveryConfigured: emailDeliveryConfigured() });
  });

  app.get("/api/users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const allUsers = await storage.getUsers();
    const filtered = allUsers.filter((u) => u.role !== "supervisor").map((u) => ({
      id: u.id, username: u.username, role: u.role, hotelName: u.hotelName, logoUrl: u.logoUrl,
      isActive: u.isActive, parentUserId: u.parentUserId, createdAt: u.createdAt,
      landingPageEnabled: u.landingPageEnabled, landingImage1: u.landingImage1, landingImage2: u.landingImage2, landingImage3: u.landingImage3,
      webrtcButtonImage: u.webrtcButtonImage, webrtcUrl: u.webrtcUrl,
      pmsEnabled: u.pmsEnabled, pmsHost: u.pmsHost, pmsPort: u.pmsPort,
      pmsType: u.pmsType, operaGatewayUrl: u.operaGatewayUrl, operaClientId: u.operaClientId,
      operaClientSecret: u.operaClientSecret ? "••••••••" : null, operaEnterpriseId: u.operaEnterpriseId,
      operaHotelId: u.operaHotelId, operaAppKey: u.operaAppKey, operaWebhookToken: u.operaWebhookToken,
    }));
    return res.json(filtered);
  });

  app.post("/api/users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const { username, password, hotelName, role: newRole, logoUrl, landingPageEnabled, landingImage1, landingImage2, landingImage3 } = req.body;
    if (typeof username !== "string" || !username || typeof password !== "string" || !password || !hotelName) {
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
    const user = await storage.createUser({
      username, password, role: targetRole, hotelName, logoUrl: logoUrl || null,
      landingPageEnabled: landingPageEnabled || false,
      landingImage1: landingImage1 || null, landingImage2: landingImage2 || null, landingImage3: landingImage3 || null,
    });
    return res.status(201).json({
      id: user.id, username: user.username, role: user.role, hotelName: user.hotelName,
      logoUrl: user.logoUrl, isActive: user.isActive, parentUserId: user.parentUserId,
      landingPageEnabled: user.landingPageEnabled, landingImage1: user.landingImage1, landingImage2: user.landingImage2, landingImage3: user.landingImage3,
    });
  });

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
    if (typeof password !== "string" || !password) return res.status(400).json({ message: "Password is required" });
    const allMatching = await storage.getUsersByUsername(parentUser.username);
    for (const candidate of allMatching) {
      if (await verifyAccountPassword(password, candidate.password)) {
        return res.status(409).json({ message: "A user with this username and password already exists" });
      }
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

  app.post("/api/users/:id/sign-out", async (req, res) => {
    const actor = (req.session as any)?.userId;
    if ((req.session as any)?.role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) return res.status(400).json({ message: "Invalid account ID" });
    const currentActor = await storage.getUser(actor);
    if (!currentActor?.isActive || currentActor.role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    if (!await storage.signOutAccount(id, actor)) return res.status(404).json({ message: "Account not found" });
    if (id === actor) {
      req.session = null as any;
      res.clearCookie("connect.sid", { path: "/" });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.json({ signedOut: id === actor, message: "Existing sessions signed out. Password unchanged." });
  });

  app.get("/api/users/password-reset-audits", async (req, res) => {
    if ((req.session as any)?.role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const before = req.query.before === undefined ? undefined : Number(req.query.before);
    if (before !== undefined && (!Number.isSafeInteger(before) || before <= 0 || before > 2147483647)) {
      return res.status(400).json({ message: "Invalid cursor" });
    }
    res.setHeader("Cache-Control", "no-store");
    const entries = await storage.listPasswordResetAudits(before);
    return res.json({ entries, nextBefore: entries.length === 100 ? entries[99].id : null });
  });

  app.patch("/api/users/:id/password", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const { password } = req.body;
    if (typeof password !== "string" || !password) return res.status(400).json({ message: "Password is required" });
    // Capture the actor before a self-reset revokes their session.
    const actorAccountId = (req.session as any).userId;
    if (!await storage.updateUserPassword(id, password, actorAccountId)) return res.status(404).json({ message: "Account not found" });
    const signedOut = actorAccountId === id;
    if (signedOut) {
      // The row is already gone atomically; do not issue another session write.
      req.session = null as any;
      res.clearCookie("connect.sid", { path: "/" });
    }
    return res.json({ message: "Password updated. Existing sessions signed out.", signedOut });
  });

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

  app.patch("/api/users/:id/logo", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const { logoUrl } = req.body;
    await storage.updateUserLogo(id, logoUrl || null);
    return res.json({ message: "Logo updated" });
  });

  app.patch("/api/users/:id/landing-page", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const { landingPageEnabled, landingImage1, landingImage2, landingImage3 } = req.body;
    const updated = await storage.updateUserLandingPage(id, { landingPageEnabled, landingImage1, landingImage2, landingImage3 });
    return res.json({
      id: updated.id, landingPageEnabled: updated.landingPageEnabled,
      landingImage1: updated.landingImage1, landingImage2: updated.landingImage2, landingImage3: updated.landingImage3,
    });
  });

  app.patch("/api/users/:id/webrtc", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const { webrtcButtonImage } = req.body;
    let webrtcUrl;
    try { webrtcUrl = normalizeServiceUrl(req.body.webrtcUrl); }
    catch { return res.status(400).json({ message: "Enter a valid HTTP(S) service URL or https://wa.me/ international number." }); }
    const updated = await storage.updateUserWebrtc(id, { webrtcButtonImage, webrtcUrl });
    return res.json({
      id: updated.id, webrtcButtonImage: updated.webrtcButtonImage, webrtcUrl: updated.webrtcUrl,
    });
  });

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

  app.delete("/api/users/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteUser(id);
    return res.status(204).send();
  });

  app.get("/api/allowed-ips", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const ips = await storage.getAllowedIps();
    return res.json(ips);
  });

  app.post("/api/allowed-ips", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const { ip, label } = req.body;
    if (!ip) return res.status(400).json({ message: "IP address is required" });
    try {
      const result = await storage.addAllowedIp({ ip, label: label || null });
      return res.status(201).json(result);
    } catch (err: any) {
      if (err.message?.includes("unique") || err.code === "23505") {
        return res.status(409).json({ message: "This IP is already in the whitelist" });
      }
      throw err;
    }
  });

  app.delete("/api/allowed-ips/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteAllowedIp(id);
    return res.status(204).send();
  });

  app.get("/api/hotel-users", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const allUsers = await storage.getUsers();
    const hotels = allUsers.filter((u) => u.role === "hotel");
    const parentIds = Array.from(new Set(hotels.map((u) => u.parentUserId || u.id)));
    const unavailableCounts = await storage.getUnavailableVideoCountsByUserIds(parentIds);
    const hotelUsers = hotels.map((u) => ({
      id: u.id,
      username: u.username,
      hotelName: u.hotelName,
      isActive: u.isActive,
      parentUserId: u.parentUserId,
      unavailableVideoCount: unavailableCounts.get(u.parentUserId || u.id) || 0,
    }));
    return res.json(hotelUsers);
  });

  app.get("/api/access-codes/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const codes = await storage.getAccessCodesByUserId(userId);
    const now = new Date();
    const enriched = codes.map((c) => {
      let computedStatus = c.status;
      if (c.status === "active" && c.expiresAt && now > c.expiresAt) {
        computedStatus = "expired";
      }
      return { ...c, computedStatus };
    });
    return res.json(enriched);
  });

  app.post("/api/access-codes/:userId/generate", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser || targetUser.role !== "hotel") {
      return res.status(400).json({ message: "Target must be a hotel guest account" });
    }
    const parentId = targetUser.parentUserId || targetUser.id;
    const { count, durationDays } = req.body;
    const codeCount = Math.min(Math.max(parseInt(count) || 1, 1), 500);
    const duration = [1, 2, 3].includes(parseInt(durationDays)) ? parseInt(durationDays) : 1;

    const existingCodes = await storage.getAccessCodesByUserId(parentId);
    const existingSet = new Set(existingCodes.map((c) => c.code));

    const newCodes: { code: string; userId: number; durationDays: number; status: string }[] = [];
    let attempts = 0;
    while (newCodes.length < codeCount && attempts < codeCount * 10) {
      attempts++;
      const code = generateAccessCode();
      if (!existingSet.has(code) && !newCodes.some((c) => c.code === code)) {
        newCodes.push({ code, userId: parentId, durationDays: duration, status: "unused" });
      }
    }

    if (newCodes.length !== codeCount) return res.status(503).json({ message: "Unable to generate the requested codes. Please retry." });
    const created = await storage.createAccessCodes(newCodes);
    return res.status(201).json(created);
  });

  app.delete("/api/access-codes/user/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    await storage.deleteAccessCodesByUserId(userId);
    return res.status(204).send();
  });

  app.delete("/api/access-codes/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteAccessCode(id);
    return res.status(204).send();
  });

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

  app.patch("/api/videos/manage/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const video = await storage.getVideo(id);
    if (!video) return res.status(404).json({ message: "Video not found" });
    const videoOwner = await storage.getUser(video.userId);
    if (!videoOwner || videoOwner.role !== "hotel") {
      return res.status(403).json({ message: "Cannot edit this video" });
    }
    const updateSchema = insertVideoSchema.partial().omit({ userId: true });
    const result = updateSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ message: "Invalid data", errors: result.error.flatten() });
    }
    const { isAvailable: _availability, lastCheckedAt: _checked, ...data } = result.data;
    let health;
    if (data.youtubeUrl !== undefined && data.youtubeUrl !== video.youtubeUrl) {
      const parsed = parseVideoUrl(data.youtubeUrl);
      if (!parsed) return res.status(400).json({ message: "Enter a valid YouTube or Dailymotion video URL." });
      data.youtubeUrl = parsed.url;
      health = await probeVideo(parsed.url);
    }
    const updated = await storage.updateVideo(id, {
      ...data,
      ...(health ? { isAvailable: health.status === "available", lastCheckedAt: health.status === "unknown" ? null : new Date() } : {}),
    });
    return res.json({ ...updated, health });
  });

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

  app.get("/api/videos", async (req, res) => {
    const userId = (req.session as any)?.userId;
    if (!userId) return res.status(401).json({ message: "Not authenticated" });
    const user = await storage.getUser(userId);
    if (!user) return res.status(401).json({ message: "Not authenticated" });
    const libraryOwnerId = user.parentUserId || user.id;
    const vids = await storage.getVideosByUserId(libraryOwnerId);
    const visible = vids.filter((v) => v.isAvailable !== false);
    return res.json(visible);
  });

  app.get("/api/videos/availability/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser) return res.status(404).json({ message: "User not found" });
    const libraryOwnerId = targetUser.parentUserId || targetUser.id;
    const vids = await storage.getVideosByUserId(libraryOwnerId);
    return res.json(vids.map((v) => ({ id: v.id, isAvailable: v.isAvailable, lastCheckedAt: v.lastCheckedAt })));
  });

  app.post("/api/videos/manage/:id/health-check", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const video = await storage.getVideo(id);
    if (!video) return res.status(404).json({ message: "Video not found" });
    const videoOwner = await storage.getUser(video.userId);
    if (!videoOwner || videoOwner.role !== "hotel") {
      return res.status(403).json({ message: "Cannot check this video" });
    }
    const result = await runHealthCheckForVideo(id);
    if (!result) return res.status(404).json({ message: "Video not found" });
    return res.json(result);
  });

  app.get("/api/videos/manage/:id/url-suggestions", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const video = await storage.getVideo(id);
    if (!video) return res.status(404).json({ message: "Video not found" });
    const videoOwner = await storage.getUser(video.userId);
    if (!videoOwner || videoOwner.role !== "hotel") {
      return res.status(403).json({ message: "Cannot access this video" });
    }
    try {
      return res.json(await searchYouTubeByTitle(video.title, 3, video.youtubeUrl));
    } catch (err) {
      return res.status(502).json({ message: err instanceof Error ? err.message : "Replacement search failed. Retry or enter a URL manually." });
    }
  });

  app.post("/api/videos/health-check-all-unavailable", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const actor = await storage.getUser((req.session as any)?.userId);
    if (!actor?.isActive || !["manager", "supervisor"].includes(actor.role)) return res.status(403).json({ message: "Forbidden" });
    res.set("Cache-Control", "no-store");
    const allUsers = await storage.getUsers();
    const hotels = allUsers.filter((u) => u.role === "hotel");
    const parentIds = Array.from(new Set(hotels.map((u) => u.parentUserId || u.id)));
    const counts = await storage.getUnavailableVideoCountsByUserIds(parentIds);
    const idsWithUnavailable = parentIds.filter((id) => (counts.get(id) || 0) > 0);
    const result = await runHealthCheckForAllUnavailable(idsWithUnavailable);
    const hotelMap = new Map(hotels.map((h) => [h.id, h]));
    const enriched = result.perHotel.map((p) => {
      const u = hotelMap.get(p.userId);
      return { ...p, hotelName: u?.hotelName || `User ${p.userId}`, username: u?.username || "" };
    });
    return res.json({ ...result, perHotel: enriched });
  });

  app.get("/api/videos/retry-jobs", async (req, res) => {
    if (!(req.session as any)?.userId) return res.status(403).json({ message: "Forbidden" });
    const actor = await storage.getUser((req.session as any).userId);
    if (!actor?.isActive || !["manager", "supervisor"].includes(actor.role)) return res.status(403).json({ message: "Forbidden" });
    res.set("Cache-Control", "no-store");
    return res.json(await retryJobs.list());
  });

  app.post("/api/videos/health-check/:userId/unavailable", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const actor = await storage.getUser((req.session as any)?.userId);
    if (!actor?.isActive || !["manager", "supervisor"].includes(actor.role)) return res.status(403).json({ message: "Forbidden" });
    const userId = Number(req.params.userId);
    if (!Number.isSafeInteger(userId) || userId <= 0) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser) return res.status(404).json({ message: "User not found" });
    if (targetUser.role !== "hotel") return res.status(400).json({ message: "A hotel library is required" });
    const libraryOwnerId = targetUser.parentUserId || targetUser.id;
    res.set("Cache-Control", "no-store");
    return res.status(202).json(await retryJobs.start(libraryOwnerId, actor.id));
  });

  app.post("/api/videos/health-check/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "manager" && role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser) return res.status(404).json({ message: "User not found" });
    const libraryOwnerId = targetUser.parentUserId || targetUser.id;
    const result = await runManualHealthCheckForUser(libraryOwnerId);
    return res.json(result);
  });

  app.get("/api/service-buttons/:userId", async (req, res) => {
    const sessionUserId = (req.session as any)?.userId;
    if (!sessionUserId) return res.status(401).json({ message: "Unauthorized" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid ID" });
    const targetUser = await storage.getUser(userId);
    const actor = await storage.getUser(sessionUserId);
    if (!actor || !actor.isActive) return res.status(401).json({ message: "Unauthorized" });
    if (!targetUser) return res.status(404).json({ message: "Hotel not found" });
    if (!["supervisor", "manager"].includes(actor.role) &&
      (actor.parentUserId || actor.id) !== (targetUser.parentUserId || targetUser.id)) {
      return res.status(403).json({ message: "Forbidden" });
    }
    const resolvedUserId = targetUser?.parentUserId || userId;
    const buttons = await storage.getServiceButtonsByUserId(resolvedUserId);
    buttons.sort((a, b) => a.sortOrder - b.sortOrder);
    return res.json(buttons);
  });

  app.post("/api/service-buttons/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid ID" });
    const target = await storage.getUser(userId);
    if (!target || target.role !== "hotel") return res.status(400).json({ message: "Select a hotel account." });
    let buttonUrl;
    try { buttonUrl = normalizeServiceUrl(req.body.buttonUrl ?? null); }
    catch { return res.status(400).json({ message: "Enter a valid HTTP(S) service URL or https://wa.me/ international number." }); }
    const parsed = insertServiceButtonSchema.safeParse({ ...req.body, buttonUrl, userId: target.parentUserId || target.id });
    if (!parsed.success) return res.status(400).json({ message: "Validation failed", errors: parsed.error.errors });
    const button = await storage.createServiceButton(parsed.data);
    return res.json(button);
  });

  app.patch("/api/service-buttons/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const data = { ...req.body };
    if ("buttonUrl" in data) {
      try { data.buttonUrl = normalizeServiceUrl(data.buttonUrl); }
      catch { return res.status(400).json({ message: "Enter a valid HTTP(S) service URL or https://wa.me/ international number." }); }
    }
    const partial = insertServiceButtonSchema.omit({ userId: true }).partial().safeParse(data);
    if (!partial.success) return res.status(400).json({ message: "Validation failed", errors: partial.error.errors });
    const updated = await storage.updateServiceButton(id, partial.data);
    return res.json(updated);
  });

  app.delete("/api/service-buttons/:id", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteServiceButton(id);
    return res.json({ message: "Deleted" });
  });

  app.patch("/api/users/:id/pms", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const targetUser = await storage.getUser(id);
    if (!targetUser || targetUser.role !== "hotel") {
      return res.status(400).json({ message: "PMS can only be configured for hotel accounts" });
    }
    if (targetUser.parentUserId) {
      return res.status(400).json({ message: "PMS can only be configured on parent hotel accounts, not sub-accounts" });
    }
    const { pmsEnabled, pmsType, pmsHost, pmsPort, operaGatewayUrl, operaClientId, operaClientSecret, operaEnterpriseId, operaHotelId, operaAppKey } = req.body;

    if (pmsType === "fias") {
      const parsedPort = pmsPort ? parseInt(pmsPort) : null;
      if (pmsEnabled && parsedPort !== null && (isNaN(parsedPort) || parsedPort < 1 || parsedPort > 65535)) {
        return res.status(400).json({ message: "Port must be between 1 and 65535" });
      }
      if (pmsEnabled && pmsHost && typeof pmsHost !== "string") {
        return res.status(400).json({ message: "Host must be a valid string" });
      }
    }

    let webhookToken = targetUser.operaWebhookToken;
    if (pmsType === "opera_cloud" && !webhookToken) {
      webhookToken = randomUUID();
    }

    const updated = await storage.updateUserPms(id, {
      pmsEnabled: pmsEnabled ?? false,
      pmsType: pmsEnabled ? (pmsType || null) : null,
      pmsHost: pmsType === "fias" ? (pmsHost || null) : targetUser.pmsHost,
      pmsPort: pmsType === "fias" ? (pmsPort ? parseInt(pmsPort) : null) : targetUser.pmsPort,
      operaGatewayUrl: pmsType === "opera_cloud" ? (operaGatewayUrl || null) : targetUser.operaGatewayUrl,
      operaClientId: pmsType === "opera_cloud" ? (operaClientId || null) : targetUser.operaClientId,
      operaClientSecret: pmsType === "opera_cloud" ? (operaClientSecret || targetUser.operaClientSecret || null) : targetUser.operaClientSecret,
      operaEnterpriseId: pmsType === "opera_cloud" ? (operaEnterpriseId || null) : targetUser.operaEnterpriseId,
      operaHotelId: pmsType === "opera_cloud" ? (operaHotelId || null) : targetUser.operaHotelId,
      operaAppKey: pmsType === "opera_cloud" ? (operaAppKey || null) : targetUser.operaAppKey,
      operaWebhookToken: webhookToken || null,
    });

    const operaConfig = updated.pmsType === "opera_cloud" && updated.operaGatewayUrl && updated.operaClientId && updated.operaClientSecret && updated.operaHotelId && updated.operaAppKey
      ? {
          gatewayUrl: updated.operaGatewayUrl,
          clientId: updated.operaClientId,
          clientSecret: updated.operaClientSecret,
          enterpriseId: updated.operaEnterpriseId || "",
          hotelId: updated.operaHotelId,
          appKey: updated.operaAppKey,
        }
      : null;

    await pmsManager.handlePmsSettingsChange(
      id,
      updated.pmsEnabled,
      updated.pmsType || null,
      updated.pmsHost,
      updated.pmsPort,
      operaConfig
    );

    return res.json({
      id: updated.id, pmsEnabled: updated.pmsEnabled, pmsType: updated.pmsType,
      pmsHost: updated.pmsHost, pmsPort: updated.pmsPort,
      operaGatewayUrl: updated.operaGatewayUrl, operaClientId: updated.operaClientId,
      operaClientSecret: updated.operaClientSecret ? "••••••••" : null, operaEnterpriseId: updated.operaEnterpriseId,
      operaHotelId: updated.operaHotelId, operaAppKey: updated.operaAppKey,
      operaWebhookToken: updated.operaWebhookToken,
    });
  });

  app.get("/api/pms-guests/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor" && role !== "manager") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const guests = await storage.getPmsGuestsByUserId(userId);
    return res.json(guests);
  });

  app.post("/api/pms/reconnect/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const targetUser = await storage.getUser(userId);
    if (!targetUser || !targetUser.pmsEnabled) {
      return res.status(400).json({ message: "PMS not configured for this hotel" });
    }
    const pmsType = targetUser.pmsType || "fias";
    if (pmsType === "fias") {
      if (!targetUser.pmsHost || !targetUser.pmsPort) {
        return res.status(400).json({ message: "FIAS host/port not configured" });
      }
      pmsManager.startFiasConnection(userId, targetUser.pmsHost, targetUser.pmsPort);
    } else if (pmsType === "opera_cloud") {
      if (!targetUser.operaGatewayUrl || !targetUser.operaClientId || !targetUser.operaClientSecret || !targetUser.operaHotelId || !targetUser.operaAppKey) {
        return res.status(400).json({ message: "Opera Cloud credentials not fully configured" });
      }
      pmsManager.startOperaCloudPolling(userId, {
        gatewayUrl: targetUser.operaGatewayUrl,
        clientId: targetUser.operaClientId,
        clientSecret: targetUser.operaClientSecret,
        enterpriseId: targetUser.operaEnterpriseId || "",
        hotelId: targetUser.operaHotelId,
        appKey: targetUser.operaAppKey,
      });
    }
    return res.json({ message: "Reconnecting..." });
  });

  app.get("/api/pms/status/:userId", async (req, res) => {
    const role = (req.session as any)?.role;
    if (role !== "supervisor") return res.status(403).json({ message: "Forbidden" });
    const userId = parseInt(req.params.userId);
    if (isNaN(userId)) return res.status(400).json({ message: "Invalid user ID" });
    const status = pmsManager.getStatus(userId);
    return res.json(status);
  });

  app.post("/api/webhooks/opera/:webhookToken", async (req, res) => {
    const { webhookToken } = req.params;
    if (!webhookToken) return res.status(400).json({ message: "Missing token" });

    const user = await storage.getUserByWebhookToken(webhookToken);
    if (!user || !user.pmsEnabled || user.pmsType !== "opera_cloud") {
      return res.status(200).json({ message: "OK" });
    }

    const event = parseWebhookEvent(req.body);
    if (!event) {
      console.log(`[PMS] Hotel ${user.id}: Received unrecognized Opera webhook event`);
      return res.status(200).json({ message: "OK" });
    }

    try {
      await pmsManager.handleWebhookEvent(user.id, event);
    } catch (err: any) {
      console.error(`[PMS] Hotel ${user.id}: Webhook processing error:`, err.message);
    }

    return res.status(200).json({ message: "OK" });
  });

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
