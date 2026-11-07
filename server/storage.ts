import { users, videos, videoShares, allowedIps, guestAccessCodes, serviceButtons, pmsGuests, type User, type InsertUser, type Video, type InsertVideo, type VideoShare, type AllowedIp, type InsertAllowedIp, type GuestAccessCode, type InsertGuestAccessCode, type ServiceButton, type InsertServiceButton, type PmsGuest, type InsertPmsGuest } from "@shared/schema";
import { db } from "./db";
import { admissionPool, lockAccountSessions, revokeAccountSessions } from "./session-store";
import { eq, and, inArray, or } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { hashAccountPassword, isAccountPasswordHash, verifyAccountPassword } from "./account-password";
import { videoHealthDigests, type VideoHealthDigestItem } from "@shared/schema";
import type { Health } from "./video-probe";
import { passwordResetAudits, type PasswordResetAudit } from "@shared/schema";
import { desc, gt, lt } from "drizzle-orm";

export const PASSWORD_RESET_AUDIT_RETENTION_DAYS = 90;
const auditCutoff = sql`now() - interval '90 days'`;

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUsersByUsername(username: string): Promise<User[]>;
  getUsers(): Promise<User[]>;
  updateVideoHealthEmailSettings(id: number, data: { email: string | null; videoHealthEmailsEnabled: boolean }): Promise<void>;
  recordScheduledVideoHealth(checks: { video: Video; health: Health }[]): Promise<void>;
  createUser(user: InsertUser): Promise<User>;
  updateUserPassword(id: number, password: string, actorAccountId: number): Promise<boolean>;
  signOutAccount(id: number, actorAccountId: number): Promise<boolean>;
  listPasswordResetAudits(before?: number): Promise<PasswordResetAudit[]>;
  purgePasswordResetAudits(): Promise<void>;
  upgradeUserPassword(id: number, expected: string): Promise<boolean>;
  updateUserActiveStatus(id: number, isActive: boolean): Promise<void>;
  updateUserLogo(id: number, logoUrl: string | null): Promise<void>;
  updateUser(id: number, data: { username?: string; hotelName?: string }): Promise<User>;
  updateUserLandingPage(id: number, data: { landingPageEnabled?: boolean; landingImage1?: string | null; landingImage2?: string | null; landingImage3?: string | null }): Promise<User>;
  updateUserWebrtc(id: number, data: { webrtcButtonImage?: string | null; webrtcUrl?: string | null }): Promise<User>;
  deleteUser(id: number): Promise<void>;

  getVideos(): Promise<Video[]>;
  getVideosByUserId(userId: number): Promise<Video[]>;
  getVideo(id: number): Promise<Video | undefined>;
  updateVideo(id: number, data: Partial<InsertVideo>): Promise<Video>;
  createVideo(video: InsertVideo): Promise<Video>;
  deleteVideo(id: number): Promise<void>;
  updateVideoAvailability(id: number, isAvailable: boolean, expectedUrl?: string): Promise<void>;
  getVideosForHealthCheck(maxAgeMs: number): Promise<Video[]>;
  getUnavailableVideoCountsByUserIds(userIds: number[]): Promise<Map<number, number>>;
  getUnavailableVideosByUserIds(userIds: number[]): Promise<Video[]>;

  getSharesByVideoId(videoId: number): Promise<VideoShare[]>;
  getSharesByUserId(userId: number): Promise<VideoShare[]>;
  shareVideo(videoId: number, userId: number): Promise<VideoShare>;
  unshareVideo(videoId: number, userId: number): Promise<void>;
  deleteSharesByVideoId(videoId: number): Promise<void>;

  getAllowedIps(): Promise<AllowedIp[]>;
  addAllowedIp(ip: InsertAllowedIp): Promise<AllowedIp>;
  deleteAllowedIp(id: number): Promise<void>;

  getAccessCodesByUserId(userId: number): Promise<GuestAccessCode[]>;
  getAccessCodeByCode(code: string, userId: number): Promise<GuestAccessCode | undefined>;
  createAccessCodes(codes: InsertGuestAccessCode[]): Promise<GuestAccessCode[]>;
  activateAccessCode(id: number): Promise<GuestAccessCode>;
  deleteAccessCode(id: number): Promise<void>;
  deleteAccessCodesByUserId(userId: number): Promise<void>;

  getServiceButtonsByUserId(userId: number): Promise<ServiceButton[]>;
  getServiceButton(id: number): Promise<ServiceButton | undefined>;
  createServiceButton(button: InsertServiceButton): Promise<ServiceButton>;
  updateServiceButton(id: number, data: Partial<InsertServiceButton>): Promise<ServiceButton>;
  deleteServiceButton(id: number): Promise<void>;
  deleteServiceButtonsByUserId(userId: number): Promise<void>;

  getPmsGuestsByUserId(userId: number): Promise<PmsGuest[]>;
  getPmsGuestByRoomAndName(userId: number, roomNumber: string, lastName: string): Promise<PmsGuest | undefined>;
  getPmsGuestByRoom(userId: number, roomNumber: string): Promise<PmsGuest | undefined>;
  createPmsGuest(data: InsertPmsGuest): Promise<PmsGuest>;
  deactivatePmsGuestByRoom(userId: number, roomNumber: string): Promise<void>;
  updatePmsGuestByRoom(userId: number, roomNumber: string, data: Partial<InsertPmsGuest>): Promise<PmsGuest | undefined>;
  deletePmsGuestsByUserId(userId: number): Promise<void>;
  updateUserPms(id: number, data: {
    pmsEnabled?: boolean; pmsHost?: string | null; pmsPort?: number | null;
    pmsType?: string | null;
    operaGatewayUrl?: string | null; operaClientId?: string | null; operaClientSecret?: string | null;
    operaEnterpriseId?: string | null; operaHotelId?: string | null; operaAppKey?: string | null;
    operaWebhookToken?: string | null;
  }): Promise<User>;
  getUserByWebhookToken(token: string): Promise<User | undefined>;
  getPmsEnabledUsers(): Promise<User[]>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async getUsersByUsername(username: string): Promise<User[]> {
    return await db.select().from(users).where(eq(users.username, username));
  }

  async getUsers(): Promise<User[]> {
    return await db.select().from(users);
  }

  async updateVideoHealthEmailSettings(id: number, data: { email: string | null; videoHealthEmailsEnabled: boolean }): Promise<void> {
    await db.transaction(async tx => {
      await tx.update(users).set(data).where(eq(users.id, id));
      // Explicit opt-out or removing an address also cancels queued deliveries.
      if (!data.videoHealthEmailsEnabled || !data.email) {
        await tx.update(videoHealthDigests).set({ cancelledAt: new Date() })
          .where(and(eq(videoHealthDigests.managerId, id), sql`${videoHealthDigests.sentAt} IS NULL`));
      }
    });
  }

  async recordScheduledVideoHealth(checks: { video: Video; health: Health }[]): Promise<void> {
    await db.transaction(async tx => {
      const newlyUnavailable: Video[] = [];
      // Lock in a consistent order across scheduler instances. URL changes made
      // while probes were running must never generate stale alerts.
      for (const { video, health } of [...checks].sort((a, b) => a.video.id - b.video.id)) {
        if (health.status === "unknown") continue;
        const [current] = await tx.select().from(videos).where(eq(videos.id, video.id)).for("update");
        if (!current || current.youtubeUrl !== video.youtubeUrl) continue;
        await tx.update(videos).set({ isAvailable: health.status === "available", lastCheckedAt: new Date() })
          .where(eq(videos.id, current.id));
        if (current.isAvailable && health.status === "unavailable") newlyUnavailable.push(current);
      }
      if (!newlyUnavailable.length) return;
      const accounts = await tx.select().from(users);
      const managers = accounts.filter(u => u.role === "manager" && u.isActive && u.email && u.videoHealthEmailsEnabled);
      if (!managers.length) return;
      const shares = await tx.select().from(videoShares).where(inArray(videoShares.videoId, newlyUnavailable.map(v => v.id)));
      const hotels: VideoHealthDigestItem[] = [];
      for (const hotel of accounts.filter(u => u.role === "hotel" && !u.parentUserId && u.isActive)) {
        const affected = newlyUnavailable.filter(v => v.userId === hotel.id ||
          shares.some(s => s.videoId === v.id && s.userId === hotel.id));
        if (affected.length) hotels.push({
          hotelId: hotel.id, hotelName: hotel.hotelName || hotel.username,
          videos: affected.map(v => ({ id: v.id, title: v.title, youtubeUrl: v.youtubeUrl })),
        });
      }
      if (hotels.length) await tx.insert(videoHealthDigests).values(managers.map(manager => ({ managerId: manager.id, hotels })));
    });
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const password = await hashAccountPassword(insertUser.password);
    const [user] = await db.insert(users).values({ ...insertUser, password }).returning();
    return user;
  }

  async listPasswordResetAudits(before?: number): Promise<PasswordResetAudit[]> {
    return db.select().from(passwordResetAudits).where(and(
      gt(passwordResetAudits.occurredAt, auditCutoff),
      before === undefined ? undefined : lt(passwordResetAudits.id, before),
    )).orderBy(desc(passwordResetAudits.id)).limit(100);
  }

  async purgePasswordResetAudits(): Promise<void> {
    await db.delete(passwordResetAudits).where(lt(passwordResetAudits.occurredAt, auditCutoff));
  }

  async updateUserPassword(id: number, password: string, actorAccountId: number): Promise<boolean> {
    if (!Number.isSafeInteger(actorAccountId) || actorAccountId <= 0) throw new Error("Reset actor required");
    const hash = await hashAccountPassword(password);
    const client = await admissionPool.connect();
    try {
      await client.query("BEGIN");
      await lockAccountSessions(client, id);
      const actor = await client.query(
        "SELECT id FROM users WHERE id = $1 AND role = 'supervisor' AND is_active = true", [actorAccountId]);
      if (actor.rowCount !== 1) throw new Error("Supervisor reset actor required");
      const updated = await client.query(
        "UPDATE users SET password = $2, credential_version = credential_version + 1 WHERE id = $1 RETURNING id",
        [id, hash]);
      await revokeAccountSessions(client, id);
      if (updated.rowCount === 1) {
        await client.query(
          `INSERT INTO password_reset_audits (actor_account_id, target_account_id, outcome)
           VALUES ($1, $2, 'success')`, [actorAccountId, id]);
      }
      await client.query("COMMIT");
      return updated.rowCount === 1;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async signOutAccount(id: number, actorAccountId: number): Promise<boolean> {
    const client = await admissionPool.connect();
    try {
      await client.query("BEGIN");
      await lockAccountSessions(client, id);
      const actor = await client.query(
        "SELECT id FROM users WHERE id = $1 AND role = 'supervisor' AND is_active = true", [actorAccountId]);
      if (actor.rowCount !== 1) throw new Error("Active supervisor required");
      // Fence sign-ins verified before revocation without changing the password.
      const updated = await client.query(
        "UPDATE users SET credential_version = credential_version + 1 WHERE id = $1 RETURNING id", [id]);
      await revokeAccountSessions(client, id);
      await client.query("COMMIT");
      return updated.rowCount === 1;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async upgradeUserPassword(id: number, expected: string): Promise<boolean> {
    if (isAccountPasswordHash(expected) || expected.startsWith("$account$")) return false;
    const password = await hashAccountPassword(expected);
    const changed = await db.update(users).set({ password })
      .where(and(eq(users.id, id), eq(users.password, expected))).returning({ id: users.id });
    if (changed.length) return true;
    // A concurrent login may have upgraded it; a reset must not be overwritten
    // or grant a session using the old password.
    const current = await this.getUser(id);
    return !!current && verifyAccountPassword(expected, current.password);
  }

  async updateUserActiveStatus(id: number, isActive: boolean): Promise<void> {
    await db.update(users).set({ isActive }).where(eq(users.id, id));
  }

  async updateUserLogo(id: number, logoUrl: string | null): Promise<void> {
    await db.update(users).set({ logoUrl }).where(eq(users.id, id));
  }

  async updateUser(id: number, data: { username?: string; hotelName?: string }): Promise<User> {
    const updateData: Record<string, string> = {};
    if (data.username !== undefined) updateData.username = data.username;
    if (data.hotelName !== undefined) updateData.hotelName = data.hotelName;
    const [updated] = await db.update(users).set(updateData).where(eq(users.id, id)).returning();
    return updated;
  }

  async updateUserLandingPage(id: number, data: { landingPageEnabled?: boolean; landingImage1?: string | null; landingImage2?: string | null; landingImage3?: string | null }): Promise<User> {
    const updateData: Record<string, any> = {};
    if (data.landingPageEnabled !== undefined) updateData.landingPageEnabled = data.landingPageEnabled;
    if (data.landingImage1 !== undefined) updateData.landingImage1 = data.landingImage1;
    if (data.landingImage2 !== undefined) updateData.landingImage2 = data.landingImage2;
    if (data.landingImage3 !== undefined) updateData.landingImage3 = data.landingImage3;
    const [updated] = await db.update(users).set(updateData).where(eq(users.id, id)).returning();
    return updated;
  }

  async updateUserWebrtc(id: number, data: { webrtcButtonImage?: string | null; webrtcUrl?: string | null }): Promise<User> {
    const updateData: Record<string, any> = {};
    if (data.webrtcButtonImage !== undefined) updateData.webrtcButtonImage = data.webrtcButtonImage;
    if (data.webrtcUrl !== undefined) updateData.webrtcUrl = data.webrtcUrl;
    const [updated] = await db.update(users).set(updateData).where(eq(users.id, id)).returning();
    return updated;
  }

  async deleteUser(id: number): Promise<void> {
    await db.transaction(async (tx) => {
      const subAccounts = await tx.select({ id: users.id }).from(users).where(eq(users.parentUserId, id));
      const userIds = [id, ...subAccounts.map(user => user.id)];
      const ownedVideoIds = tx.select({ id: videos.id }).from(videos).where(inArray(videos.userId, userIds));
      // Remove incoming shares, plus every recipient's share of deleted videos.
      // Never delete a different hotel's video just because it was shared here.
      await tx.delete(videoShares).where(or(
        inArray(videoShares.userId, userIds),
        inArray(videoShares.videoId, ownedVideoIds),
      ));
      await tx.delete(guestAccessCodes).where(inArray(guestAccessCodes.userId, userIds));
      await tx.delete(serviceButtons).where(inArray(serviceButtons.userId, userIds));
      await tx.delete(pmsGuests).where(inArray(pmsGuests.userId, userIds));
      await tx.delete(videos).where(inArray(videos.userId, userIds));
      await tx.delete(users).where(inArray(users.id, userIds));
    });
  }

  async getVideos(): Promise<Video[]> {
    return await db.select().from(videos);
  }

  async getVideosByUserId(userId: number): Promise<Video[]> {
    const ownedVideos = await db.select().from(videos).where(eq(videos.userId, userId));
    const shares = await db.select().from(videoShares).where(eq(videoShares.userId, userId));
    if (shares.length === 0) return ownedVideos;
    const sharedVideoIds = shares.map((s) => s.videoId);
    const sharedVideos = await db.select().from(videos).where(inArray(videos.id, sharedVideoIds));
    const ownedIds = new Set(ownedVideos.map((v) => v.id));
    const uniqueShared = sharedVideos.filter((v) => !ownedIds.has(v.id));
    return [...ownedVideos, ...uniqueShared];
  }

  async getVideo(id: number): Promise<Video | undefined> {
    const [video] = await db.select().from(videos).where(eq(videos.id, id));
    return video;
  }

  async createVideo(insertVideo: InsertVideo): Promise<Video> {
    const [video] = await db.insert(videos).values(insertVideo).returning();
    return video;
  }

  async updateVideo(id: number, data: Partial<InsertVideo>): Promise<Video> {
    const [video] = await db.update(videos).set(data).where(eq(videos.id, id)).returning();
    return video;
  }

  async deleteVideo(id: number): Promise<void> {
    await db.transaction(async (tx) => {
      await tx.delete(videoShares).where(eq(videoShares.videoId, id));
      await tx.delete(videos).where(eq(videos.id, id));
    });
  }

  async updateVideoAvailability(id: number, isAvailable: boolean, expectedUrl?: string): Promise<void> {
    await db.update(videos).set({ isAvailable, lastCheckedAt: new Date() }).where(and(eq(videos.id, id), expectedUrl ? eq(videos.youtubeUrl, expectedUrl) : undefined));
  }

  async getVideosForHealthCheck(maxAgeMs: number): Promise<Video[]> {
    const cutoff = new Date(Date.now() - maxAgeMs);
    return await db.select().from(videos).where(
      or(sql`${videos.lastCheckedAt} IS NULL`, sql`${videos.lastCheckedAt} < ${cutoff}`)
    );
  }

  async getUnavailableVideoCountsByUserIds(userIds: number[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    if (userIds.length === 0) return counts;
    const rows = await db.execute(sql`
      SELECT library.user_id, count(DISTINCT v.id)::int AS count
      FROM (
        SELECT id AS video_id, user_id FROM videos
        UNION SELECT video_id, user_id FROM video_shares
      ) library JOIN videos v ON v.id = library.video_id
      WHERE v.is_available = false
      GROUP BY library.user_id`);
    for (const row of rows.rows) if (userIds.includes(Number(row.user_id))) counts.set(Number(row.user_id), Number(row.count));
    return counts;
  }

  async getUnavailableVideosByUserIds(userIds: number[]): Promise<Video[]> {
    if (userIds.length === 0) return [];
    return await db
      .select()
      .from(videos)
      .where(and(inArray(videos.userId, userIds), eq(videos.isAvailable, false)));
  }

  async getSharesByVideoId(videoId: number): Promise<VideoShare[]> {
    return await db.select().from(videoShares).where(eq(videoShares.videoId, videoId));
  }

  async getSharesByUserId(userId: number): Promise<VideoShare[]> {
    return await db.select().from(videoShares).where(eq(videoShares.userId, userId));
  }

  async shareVideo(videoId: number, userId: number): Promise<VideoShare> {
    const existing = await db.select().from(videoShares).where(
      and(eq(videoShares.videoId, videoId), eq(videoShares.userId, userId))
    );
    if (existing.length > 0) return existing[0];
    const [share] = await db.insert(videoShares).values({ videoId, userId }).returning();
    return share;
  }

  async unshareVideo(videoId: number, userId: number): Promise<void> {
    await db.delete(videoShares).where(
      and(eq(videoShares.videoId, videoId), eq(videoShares.userId, userId))
    );
  }

  async deleteSharesByVideoId(videoId: number): Promise<void> {
    await db.delete(videoShares).where(eq(videoShares.videoId, videoId));
  }

  async getAllowedIps(): Promise<AllowedIp[]> {
    return await db.select().from(allowedIps);
  }

  async addAllowedIp(ip: InsertAllowedIp): Promise<AllowedIp> {
    const [result] = await db.insert(allowedIps).values(ip).returning();
    return result;
  }

  async deleteAllowedIp(id: number): Promise<void> {
    await db.delete(allowedIps).where(eq(allowedIps.id, id));
  }

  async getAccessCodesByUserId(userId: number): Promise<GuestAccessCode[]> {
    return await db.select().from(guestAccessCodes).where(eq(guestAccessCodes.userId, userId));
  }

  async getAccessCodeByCode(code: string, userId: number): Promise<GuestAccessCode | undefined> {
    const [result] = await db.select().from(guestAccessCodes).where(
      and(eq(guestAccessCodes.code, code), eq(guestAccessCodes.userId, userId))
    );
    return result;
  }

  async createAccessCodes(codes: InsertGuestAccessCode[]): Promise<GuestAccessCode[]> {
    if (!codes.length) return [];
    return db.transaction(async tx => {
      // Serialize generation for the same hotel across server instances.
      const ids = Array.from(new Set(codes.map(code => code.userId))).sort((a, b) => a - b);
      for (const id of ids) await tx.execute(sql`SELECT pg_advisory_xact_lock(7392, ${id})`);
      const seen = new Set<string>();
      for (const code of codes) {
        const key = JSON.stringify([code.userId, code.code]);
        if (seen.has(key)) throw new Error("Duplicate access code; please retry generation.");
        seen.add(key);
      }
      const existing = await tx.select().from(guestAccessCodes).where(inArray(guestAccessCodes.userId, ids));
      if (existing.some(code => seen.has(JSON.stringify([code.userId, code.code])))) {
        throw new Error("Duplicate access code; please retry generation.");
      }
      return tx.insert(guestAccessCodes).values(codes).returning();
    });
  }

  async activateAccessCode(id: number): Promise<GuestAccessCode> {
    const [code] = await db.select().from(guestAccessCodes).where(eq(guestAccessCodes.id, id));
    if (!code) throw new Error("Access code not found");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + code.durationDays * 24 * 60 * 60 * 1000);
    const [updated] = await db.update(guestAccessCodes).set({
      status: "active",
      activatedAt: now,
      expiresAt,
    }).where(eq(guestAccessCodes.id, id)).returning();
    return updated;
  }

  async deleteAccessCode(id: number): Promise<void> {
    await db.delete(guestAccessCodes).where(eq(guestAccessCodes.id, id));
  }

  async deleteAccessCodesByUserId(userId: number): Promise<void> {
    await db.delete(guestAccessCodes).where(eq(guestAccessCodes.userId, userId));
  }

  async getServiceButtonsByUserId(userId: number): Promise<ServiceButton[]> {
    return await db.select().from(serviceButtons).where(eq(serviceButtons.userId, userId));
  }

  async getServiceButton(id: number): Promise<ServiceButton | undefined> {
    const [button] = await db.select().from(serviceButtons).where(eq(serviceButtons.id, id));
    return button;
  }

  async createServiceButton(button: InsertServiceButton): Promise<ServiceButton> {
    const [created] = await db.insert(serviceButtons).values(button).returning();
    return created;
  }

  async updateServiceButton(id: number, data: Partial<InsertServiceButton>): Promise<ServiceButton> {
    const [updated] = await db.update(serviceButtons).set(data).where(eq(serviceButtons.id, id)).returning();
    return updated;
  }

  async deleteServiceButton(id: number): Promise<void> {
    await db.delete(serviceButtons).where(eq(serviceButtons.id, id));
  }

  async deleteServiceButtonsByUserId(userId: number): Promise<void> {
    await db.delete(serviceButtons).where(eq(serviceButtons.userId, userId));
  }

  async getPmsGuestsByUserId(userId: number): Promise<PmsGuest[]> {
    return await db.select().from(pmsGuests).where(and(eq(pmsGuests.userId, userId), eq(pmsGuests.isActive, true)));
  }

  async getPmsGuestByRoomAndName(userId: number, roomNumber: string, lastName: string): Promise<PmsGuest | undefined> {
    const [guest] = await db.select().from(pmsGuests).where(
      and(
        eq(pmsGuests.userId, userId),
        eq(pmsGuests.roomNumber, roomNumber),
        sql`LOWER(${pmsGuests.guestLastName}) = LOWER(${lastName})`,
        eq(pmsGuests.isActive, true)
      )
    );
    return guest;
  }

  async getPmsGuestByRoom(userId: number, roomNumber: string): Promise<PmsGuest | undefined> {
    const [guest] = await db.select().from(pmsGuests).where(
      and(eq(pmsGuests.userId, userId), eq(pmsGuests.roomNumber, roomNumber), eq(pmsGuests.isActive, true))
    );
    return guest;
  }

  async createPmsGuest(data: InsertPmsGuest): Promise<PmsGuest> {
    const [guest] = await db.insert(pmsGuests).values(data).returning();
    return guest;
  }

  async deactivatePmsGuestByRoom(userId: number, roomNumber: string): Promise<void> {
    await db.update(pmsGuests).set({ isActive: false }).where(
      and(eq(pmsGuests.userId, userId), eq(pmsGuests.roomNumber, roomNumber), eq(pmsGuests.isActive, true))
    );
  }

  async updatePmsGuestByRoom(userId: number, roomNumber: string, data: Partial<InsertPmsGuest>): Promise<PmsGuest | undefined> {
    const [updated] = await db.update(pmsGuests).set(data).where(
      and(eq(pmsGuests.userId, userId), eq(pmsGuests.roomNumber, roomNumber), eq(pmsGuests.isActive, true))
    ).returning();
    return updated;
  }

  async deletePmsGuestsByUserId(userId: number): Promise<void> {
    await db.delete(pmsGuests).where(eq(pmsGuests.userId, userId));
  }

  async updateUserPms(id: number, data: {
    pmsEnabled?: boolean; pmsHost?: string | null; pmsPort?: number | null;
    pmsType?: string | null;
    operaGatewayUrl?: string | null; operaClientId?: string | null; operaClientSecret?: string | null;
    operaEnterpriseId?: string | null; operaHotelId?: string | null; operaAppKey?: string | null;
    operaWebhookToken?: string | null;
  }): Promise<User> {
    const updateData: Record<string, any> = {};
    if (data.pmsEnabled !== undefined) updateData.pmsEnabled = data.pmsEnabled;
    if (data.pmsHost !== undefined) updateData.pmsHost = data.pmsHost;
    if (data.pmsPort !== undefined) updateData.pmsPort = data.pmsPort;
    if (data.pmsType !== undefined) updateData.pmsType = data.pmsType;
    if (data.operaGatewayUrl !== undefined) updateData.operaGatewayUrl = data.operaGatewayUrl;
    if (data.operaClientId !== undefined) updateData.operaClientId = data.operaClientId;
    if (data.operaClientSecret !== undefined) updateData.operaClientSecret = data.operaClientSecret;
    if (data.operaEnterpriseId !== undefined) updateData.operaEnterpriseId = data.operaEnterpriseId;
    if (data.operaHotelId !== undefined) updateData.operaHotelId = data.operaHotelId;
    if (data.operaAppKey !== undefined) updateData.operaAppKey = data.operaAppKey;
    if (data.operaWebhookToken !== undefined) updateData.operaWebhookToken = data.operaWebhookToken;
    const [updated] = await db.update(users).set(updateData).where(eq(users.id, id)).returning();
    return updated;
  }

  async getUserByWebhookToken(token: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.operaWebhookToken, token));
    return user;
  }

  async getPmsEnabledUsers(): Promise<User[]> {
    return await db.select().from(users).where(and(eq(users.pmsEnabled, true), eq(users.role, "hotel")));
  }
}

export const storage = new DatabaseStorage();
