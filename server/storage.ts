import { users, videos, videoShares, type User, type InsertUser, type Video, type InsertVideo, type VideoShare } from "@shared/schema";
import { db } from "./db";
import { eq, and, inArray, or } from "drizzle-orm";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUsersByUsername(username: string): Promise<User[]>;
  getUsers(): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;
  updateUserPassword(id: number, password: string): Promise<void>;
  updateUserActiveStatus(id: number, isActive: boolean): Promise<void>;
  updateUserLogo(id: number, logoUrl: string | null): Promise<void>;
  updateUser(id: number, data: { username?: string; hotelName?: string }): Promise<User>;
  deleteUser(id: number): Promise<void>;

  getVideos(): Promise<Video[]>;
  getVideosByUserId(userId: number): Promise<Video[]>;
  getVideo(id: number): Promise<Video | undefined>;
  createVideo(video: InsertVideo): Promise<Video>;
  deleteVideo(id: number): Promise<void>;

  getSharesByVideoId(videoId: number): Promise<VideoShare[]>;
  getSharesByUserId(userId: number): Promise<VideoShare[]>;
  shareVideo(videoId: number, userId: number): Promise<VideoShare>;
  unshareVideo(videoId: number, userId: number): Promise<void>;
  deleteSharesByVideoId(videoId: number): Promise<void>;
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

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async updateUserPassword(id: number, password: string): Promise<void> {
    await db.update(users).set({ password }).where(eq(users.id, id));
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

  async deleteUser(id: number): Promise<void> {
    const allUsers = await db.select().from(users).where(eq(users.parentUserId, id));
    for (const sub of allUsers) {
      await db.delete(users).where(eq(users.id, sub.id));
    }
    await db.delete(videos).where(eq(videos.userId, id));
    await db.delete(users).where(eq(users.id, id));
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

  async deleteVideo(id: number): Promise<void> {
    await db.delete(videoShares).where(eq(videoShares.videoId, id));
    await db.delete(videos).where(eq(videos.id, id));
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
}

export const storage = new DatabaseStorage();
