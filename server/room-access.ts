import { createHash, randomBytes, randomInt, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Express, Request, Response, NextFunction } from "express";
import { z } from "zod";
import type { HotelRoom, User, PmsGuest } from "@shared/schema";
import { validateGuestContact } from "@shared/service-links";
import { storage } from "./storage";
import { roomStore } from "./room-access-store";
import { stayReference } from "./guest-contact";
import { previewRoomImport } from "@shared/room-import";
import { checkDestination } from "./destination-health";
import { DESTINATION_IDENTITY, DESTINATION_IDENTITY_PATH } from "@shared/published-origin";

const scrypt = promisify(scryptCallback);
export type RoomPass = { roomId: number; version: string };
const normalizedName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const positiveId = z.coerce.number().int().positive();
const versionBody = z.object({ expectedVersion: z.string().uuid().nullable() });
function roomNumber(value: unknown) {
  return validateGuestContact({ guestName: "Guest", roomNumber: value }).roomNumber;
}
export async function hashRoomPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}
export async function verifyRoomPassword(password: string, encoded: string) {
  const [salt, value] = encoded.split(":");
  if (!salt || !value || value.length !== 128) return false;
  const actual = await scrypt(password, salt, 64) as Buffer;
  return timingSafeEqual(actual, Buffer.from(value, "hex"));
}

function occupancyIndex(guests: PmsGuest[]) {
  const byId = new Map(guests.map(guest => [guest.id, guest]));
  const byRoom = new Map<string, PmsGuest[]>();
  for (const guest of guests) {
    if (!guest.isActive) continue;
    const occupants = byRoom.get(guest.roomNumber) ?? [];
    occupants.push(guest);
    byRoom.set(guest.roomNumber, occupants);
  }
  return { byId, byRoom };
}

function hasReservationConflict(guest: PmsGuest, occupancy: ReturnType<typeof occupancyIndex>) {
  return !!guest.reservationId && Array.from(occupancy.byId.values()).some(other =>
    other.isActive && other.id !== guest.id && other.reservationId === guest.reservationId &&
    other.roomNumber !== guest.roomNumber);
}

export async function roomState(room: HotelRoom, hotel: User, occupancy?: ReturnType<typeof occupancyIndex>) {
  const guests = occupancy ?? occupancyIndex(hotel.pmsEnabled || room.pmsGuestId ? await storage.getPmsGuestsByUserId(hotel.id) : []);
  const candidates = guests.byRoom.get(room.roomNumber) ?? [];
  // Ambiguous PMS occupancy must be resolved at reception, not guessed.
  const candidate = candidates.length === 1 ? candidates[0] : null;
  const guest = room.pmsGuestId ? guests.byId.get(room.pmsGuestId) : null;
  const expiresAt = guest?.checkOutDate ?? room.expiresAt;
  let status: "vacant" | "active" | "expired" | "invalid" = room.passwordHash ? "active" : "vacant";
  if (status === "active" && (!hotel.isActive ||
      !!hotel.pmsEnabled !== !!room.pmsGuestId ||
      (room.pmsGuestId && (!guest?.isActive || candidate?.id !== guest.id || guest.roomNumber !== room.roomNumber ||
        // A move can arrive before the old-room checkout. A reservation active
        // in another room is not trustworthy evidence of continued occupancy.
        hasReservationConflict(guest, guests) ||
        stayReference(guest).fingerprint !== room.pmsFingerprint)))) status = "invalid";
  if (status === "active" && (!expiresAt || expiresAt.getTime() <= Date.now())) status = "expired";
  return {
    id: room.id, hotelId: room.hotelId, roomNumber: room.roomNumber,
    guestName: room.guestName, version: room.version, expiresAt, status,
    pmsGuest: candidate ? { id: candidate.id, guestLastName: candidate.guestLastName, checkOutDate: candidate.checkOutDate ?? null } : null,
  };
}

export async function resolveRoomPass(userId: number | undefined, pass: RoomPass) {
  const room = await roomStore.get(pass.roomId);
  if (!room || room.hotelId !== userId || !pass.version || room.version !== pass.version) throw new Error("Stay ended");
  const hotel = await storage.getUser(room.hotelId);
  if (!hotel || (await roomState(room, hotel)).status !== "active") throw new Error("Stay ended");
  return {
    guestContact: { guestName: room.guestName!, roomNumber: room.roomNumber },
    guestContactSource: room.pmsGuestId ? "pms" as const : "stay" as const,
    roomAccess: { hotelId: room.hotelId, roomNumber: room.roomNumber },
  };
}

type SessionHooks = {
  login: (req: Request, res: Response, hotel: User, pass: RoomPass) => Promise<void>;
};
export function registerRoomAccessRoutes(app: Express, hooks: SessionHooks) {
  const safe = (fn: (req: Request, res: Response) => Promise<any>) =>
    async (req: Request, res: Response, next: NextFunction) => {
      res.set("Cache-Control", "no-store");
      try { await fn(req, res); }
      catch (error) {
        if (error instanceof z.ZodError) return res.status(400).json({ message: "Check the supplied room and stay details." });
        next(error);
      }
    };
  async function staff(req: Request, res: Response) {
    const id = (req.session as any)?.userId;
    const actor = id ? await storage.getUser(id) : null;
    if (!actor?.isActive || !["manager", "supervisor"].includes(actor.role)) {
      res.status(403).json({ message: "Staff access required." });
      return false;
    }
    // Existing manager/supervisor roles are global, not hotel-assigned.
    return true;
  }
  async function hotelById(id: number) {
    const hotel = await storage.getUser(id);
    return hotel?.role === "hotel" && !hotel.parentUserId ? hotel : null;
  }
  // Public, static identity only. This never probes anything or touches guest login.
  app.get(DESTINATION_IDENTITY_PATH, (_req, res) => {
    res.set("Cache-Control", "no-store").json({ app: DESTINATION_IDENTITY });
  });
  app.get("/api/room-access/destination-health", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    if (Object.keys(req.query).length) return res.status(400).json({ message: "This check accepts no target or query parameters." });
    res.json(await checkDestination());
  }));
  app.get("/api/room-access/hotels", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    res.json((await storage.getUsers()).filter(u => u.role === "hotel" && !u.parentUserId)
      .map(u => ({ id: u.id, hotelName: u.hotelName, pmsEnabled: u.pmsEnabled })));
  }));
  app.get("/api/room-access/hotels/:id/rooms", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    const hotel = await hotelById(positiveId.parse(req.params.id));
    if (!hotel) return res.status(404).json({ message: "Hotel not found." });
    const rooms = await roomStore.list(hotel.id);
    const occupancy = occupancyIndex(hotel.pmsEnabled || rooms.some(room => room.pmsGuestId)
      ? await storage.getPmsGuestsByUserId(hotel.id) : []);
    res.json({ hotel: { id: hotel.id, hotelName: hotel.hotelName, pmsEnabled: hotel.pmsEnabled },
      rooms: await Promise.all(rooms.map(r => roomState(r, hotel, occupancy))) });
  }));
  app.post("/api/room-access/hotels/:id/rooms/import", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    const hotel = await hotelById(positiveId.parse(req.params.id));
    if (!hotel) return res.status(404).json({ message: "Hotel not found." });
    const input = z.object({ text: z.string().min(1).max(25000), save: z.boolean().default(false) }).parse(req.body);
    let rows;
    try { rows = previewRoomImport(input.text, (await roomStore.list(hotel.id)).map(r => r.roomNumber)); }
    catch { return res.status(400).json({ message: "Import at most 500 rooms at a time." }); }
    if (!input.save) return res.json({ rows });
    const created = await roomStore.createBatch(hotel.id, rows.filter(r => r.status === "ready").map(r => r.roomNumber));
    res.json({ rows, created: created.map(r => r.roomNumber),
      skipped: rows.length - created.length });
  }));
  app.post("/api/room-access/hotels/:id/rooms", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    const hotel = await hotelById(positiveId.parse(req.params.id));
    if (!hotel) return res.status(404).json({ message: "Hotel not found." });
    let number;
    try { number = roomNumber(req.body.roomNumber); }
    catch { return res.status(400).json({ message: "Enter a room number using letters, digits, spaces or hyphens (maximum 40 characters)." }); }
    const room = await roomStore.create(hotel.id, number);
    if (!room) return res.status(409).json({ message: "This room already exists." });
    res.status(201).json(await roomState(room, hotel));
  }));
  app.post("/api/room-access/rooms/:id/issue", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    const { expectedVersion } = versionBody.parse(req.body);
    const room = await roomStore.get(positiveId.parse(req.params.id));
    const hotel = room && await hotelById(room.hotelId);
    if (!room || !hotel?.isActive) return res.status(404).json({ message: "Active hotel room not found." });
    let name: string;
    try { name = validateGuestContact({ guestName: req.body.guestName, roomNumber: room.roomNumber }).guestName; }
    catch { return res.status(400).json({ message: "Enter a guest name (1–100 characters)." }); }
    const occupancy = occupancyIndex(hotel.pmsEnabled || room.pmsGuestId ? await storage.getPmsGuestsByUserId(hotel.id) : []);
    const state = await roomState(room, hotel, occupancy);
    const candidate = state.pmsGuest;
    if (hotel.pmsEnabled && (!candidate || normalizedName(name) !== normalizedName(candidate.guestLastName))) {
      return res.status(400).json({ message: "A single matching active PMS stay is required. Refresh the room list." });
    }
    const pms = hotel.pmsEnabled ? occupancy.byId.get(candidate!.id) : null;
    if (pms && hasReservationConflict(pms, occupancy)) {
      return res.status(400).json({ message: "This PMS reservation is active in multiple rooms. Resolve the room assignment in PMS and refresh before issuing a pass." });
    }
    const expiresAt = hotel.pmsEnabled && candidate?.checkOutDate
      ? new Date(candidate.checkOutDate) : new Date(req.body.expiresAt);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now() ||
        expiresAt.getTime() > Date.now() + 366 * 86400_000) {
      return res.status(400).json({ message: "Choose a future expiry within one year. A PMS stay without departure time needs an explicit expiry." });
    }
    const password = String(randomInt(0, 100_000_000)).padStart(8, "0");
    const saved = await roomStore.change(room.id, expectedVersion, {
      guestName: pms?.guestLastName ?? name, passwordHash: await hashRoomPassword(password),
      version: randomUUID(), expiresAt, pmsGuestId: pms?.id ?? null,
      pmsFingerprint: pms ? stayReference(pms).fingerprint : null,
    });
    if (!saved) return res.status(409).json({ message: "This stay changed. Refresh before issuing another password." });
    res.json({ password, room: await roomState(saved, hotel, occupancy) });
  }));
  app.post("/api/room-access/rooms/:id/checkout", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    const { expectedVersion } = versionBody.parse(req.body);
    const room = await roomStore.change(positiveId.parse(req.params.id), expectedVersion, {
      guestName: null, passwordHash: null, version: randomUUID(), expiresAt: null, pmsGuestId: null, pmsFingerprint: null,
    });
    if (!room) return res.status(409).json({ message: "This room changed or no longer exists. Refresh the list." });
    res.json({ message: "Stay ended. Old credentials and sessions are revoked." });
  }));
  app.delete("/api/room-access/rooms/:id", safe(async (req, res) => {
    if (!await staff(req, res)) return;
    const { expectedVersion } = versionBody.parse(req.body);
    const room = await roomStore.remove(positiveId.parse(req.params.id), expectedVersion);
    if (!room) return res.status(409).json({ message: "This room changed or no longer exists. Refresh the list." });
    res.json({ message: "Room removed." });
  }));
  app.get("/api/room-access/context/:hotelId/:roomNumber", safe(async (req, res) => {
    const hotel = await hotelById(positiveId.parse(req.params.hotelId));
    const room = hotel?.isActive && await roomStore.find(hotel.id, String(req.params.roomNumber));
    if (!room || !hotel) return res.status(404).json({ message: "Room unavailable. Please contact reception." });
    res.json({ hotelId: hotel.id, hotelName: hotel.hotelName, roomNumber: room.roomNumber });
  }));
  app.post("/api/auth/room-login", safe(async (req, res) => {
    const input = z.object({ hotelId: positiveId, roomNumber: z.string().min(1).max(40),
      guestName: z.string().min(1).max(100), password: z.string().regex(/^\d{8}$/) }).parse(req.body);
    // Do not trust arbitrary forwarded-for headers. req.ip follows Express trust-proxy configuration.
    const digest = (key: string) => createHash("sha256").update(key).digest("hex");
    const [ipAttempts, roomAttempts] = await Promise.all([
      roomStore.attempt(digest(`ip:${req.ip}`)),
      roomStore.attempt(digest(`room:${input.hotelId}:${input.roomNumber}`)),
    ]);
    if (ipAttempts > 100 || roomAttempts > 30) {
      res.set("Retry-After", "900");
      return res.status(429).json({ message: "Too many attempts. Wait 15 minutes or contact reception." });
    }
    const room = await roomStore.find(input.hotelId, input.roomNumber);
    const hotel = await hotelById(input.hotelId);
    if (!room?.passwordHash || !hotel || (await roomState(room, hotel)).status !== "active" ||
        normalizedName(input.guestName) !== normalizedName(room.guestName!) ||
        !await verifyRoomPassword(input.password, room.passwordHash)) {
      return res.status(401).json({ message: "Invalid credentials or expired stay. Please contact reception." });
    }
    // Revalidate after the slow password hash so a concurrent checkout cannot grant access.
    const pass = { roomId: room.id, version: room.version! };
    try { await resolveRoomPass(hotel.id, pass); }
    catch { return res.status(401).json({ message: "This stay has ended. Please contact reception." }); }
    await hooks.login(req, res, hotel, pass);
  }));
}
