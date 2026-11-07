import { createHash } from "node:crypto";
import type { PmsGuest } from "@shared/schema";
import type { GuestContact } from "@shared/service-links";
import { storage } from "./storage";
import { resolveRoomPass, type RoomPass } from "./room-access";

export type StayReference = { hotelId: number; guestId: number; fingerprint: string };
export function stayReference(guest: PmsGuest): StayReference {
  return {
    hotelId: guest.userId, guestId: guest.id,
    fingerprint: createHash("sha256").update(JSON.stringify([
      guest.id, guest.userId, guest.reservationId, guest.checkInDate,
      guest.roomNumber, guest.guestLastName,
    ])).digest("hex"),
  };
}

export async function resolveGuestContact(session: {
  userId?: number; pmsStay?: StayReference; guestContact?: GuestContact; roomPass?: RoomPass;
}) {
  if (session.roomPass) return resolveRoomPass(session.userId, session.roomPass);
  if (session.pmsStay) {
    const ref = session.pmsStay;
    if (session.userId !== ref.hotelId) throw new Error("Your stay has changed. Please sign in again.");
    const guests = await storage.getPmsGuestsByUserId(ref.hotelId);
    const guest = guests.find(g => g.id === ref.guestId && g.isActive);
    if (!guest || stayReference(guest).fingerprint !== ref.fingerprint) {
      throw new Error("Your stay has changed. Please sign in again.");
    }
    return { guestContact: { guestName: guest.guestLastName, roomNumber: guest.roomNumber }, guestContactSource: "pms" as const };
  }
  return {
    guestContact: session.guestContact ?? null,
    guestContactSource: session.guestContact ? "manual" as const : null,
  };
}
