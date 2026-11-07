import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "./db";
import { hotelRooms, roomLoginLimits, type HotelRoom } from "@shared/schema";

// Compare-and-swap prevents two front desks from issuing valid competing passes.
export const roomStore = {
  async list(hotelId: number) {
    return db.select().from(hotelRooms).where(eq(hotelRooms.hotelId, hotelId)).orderBy(hotelRooms.roomNumber);
  },
  async get(id: number) {
    return (await db.select().from(hotelRooms).where(eq(hotelRooms.id, id)))[0];
  },
  async find(hotelId: number, roomNumber: string) {
    return (await db.select().from(hotelRooms).where(and(eq(hotelRooms.hotelId, hotelId), eq(hotelRooms.roomNumber, roomNumber))))[0];
  },
  async create(hotelId: number, roomNumber: string) {
    return (await db.insert(hotelRooms).values({ hotelId, roomNumber }).onConflictDoNothing().returning())[0];
  },
  async createBatch(hotelId: number, numbers: string[]) {
    // A single statement is atomic: failures cannot leave half an import saved.
    if (!numbers.length) return [];
    return db.insert(hotelRooms).values(numbers.map(roomNumber => ({ hotelId, roomNumber })))
      .onConflictDoNothing().returning({ roomNumber: hotelRooms.roomNumber });
  },
  async change(id: number, expectedVersion: string | null, values: Partial<HotelRoom>) {
    return (await db.update(hotelRooms).set(values).where(and(eq(hotelRooms.id, id),
      expectedVersion === null ? isNull(hotelRooms.version) : eq(hotelRooms.version, expectedVersion))).returning())[0];
  },
  async remove(id: number, expectedVersion: string | null) {
    return (await db.delete(hotelRooms).where(and(eq(hotelRooms.id, id),
      expectedVersion === null ? isNull(hotelRooms.version) : eq(hotelRooms.version, expectedVersion))).returning())[0];
  },
  async attempt(key: string) {
    // Atomic, shared by all server instances. Expired buckets do not accumulate.
    await db.delete(roomLoginLimits).where(lt(roomLoginLimits.expiresAt, new Date()));
    const [bucket] = await db.insert(roomLoginLimits).values({
      key, attempts: 1, expiresAt: new Date(Date.now() + 15 * 60_000),
    }).onConflictDoUpdate({ target: roomLoginLimits.key,
      set: { attempts: sql`${roomLoginLimits.attempts} + 1` } }).returning();
    return bucket.attempts;
  },
};
