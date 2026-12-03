import { pgTable, text, serial, timestamp, integer, boolean, unique, jsonb, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import type { UnavailableRetryResult } from "./video-health-progress";

// Job creation is serialized per library by a PostgreSQL advisory transaction
// lock. Workers use a separate session lock, including across server instances.
export const videoRetryJobs = pgTable("video_retry_jobs", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull(),
  requestedBy: integer("requested_by").notNull(),
  status: text("status").notNull().default("queued"),
  videos: jsonb("videos").$type<Video[]>().notNull(),
  result: jsonb("result").$type<UnavailableRetryResult>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  error: text("error"),
}, table => [index("video_retry_jobs_hotel_idx").on(table.userId)]);

export const appSessions = pgTable("app_sessions", {
  sid: text("sid").primaryKey(),
  userId: integer("user_id").notNull(),
  sess: jsonb("sess").notNull(),
  expire: timestamp("expire", { withTimezone: true }).notNull(),
}, table => [index("app_sessions_user_idx").on(table.userId), index("app_sessions_expire_idx").on(table.expire)]);

// IDs deliberately have no cascading foreign keys: deleting an account must not
// erase its security history. Never copy account names or credentials here.
export const passwordResetAudits = pgTable("password_reset_audits", {
  id: serial("id").primaryKey(),
  actorAccountId: integer("actor_account_id").notNull(),
  targetAccountId: integer("target_account_id").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  outcome: text("outcome").notNull().default("success"),
}, table => [index("password_reset_audits_time_idx").on(table.occurredAt)]);

export type PasswordResetAudit = typeof passwordResetAudits.$inferSelect;

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull(),
  password: text("password").notNull(),
  credentialVersion: integer("credential_version").notNull().default(0),
  role: text("role").notNull().default("hotel"),
  hotelName: text("hotel_name"),
  email: text("email"),
  videoHealthEmailsEnabled: boolean("video_health_emails_enabled").notNull().default(true),
  logoUrl: text("logo_url"),
  isActive: boolean("is_active").notNull().default(true),
  parentUserId: integer("parent_user_id"),
  landingPageEnabled: boolean("landing_page_enabled").notNull().default(false),
  landingImage1: text("landing_image_1"),
  landingImage2: text("landing_image_2"),
  landingImage3: text("landing_image_3"),
  webrtcButtonImage: text("webrtc_button_image"),
  webrtcUrl: text("webrtc_url"),
  pmsEnabled: boolean("pms_enabled").notNull().default(false),
  pmsHost: text("pms_host"),
  pmsPort: integer("pms_port"),
  pmsType: text("pms_type"),
  operaGatewayUrl: text("opera_gateway_url"),
  operaClientId: text("opera_client_id"),
  operaClientSecret: text("opera_client_secret"),
  operaEnterpriseId: text("opera_enterprise_id"),
  operaHotelId: text("opera_hotel_id"),
  operaAppKey: text("opera_app_key"),
  operaWebhookToken: text("opera_webhook_token"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const videos = pgTable("videos", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  youtubeUrl: text("youtube_url").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  language: text("language").notNull().default("English"),
  category: text("category").notNull().default("Action"),
  isAvailable: boolean("is_available").notNull().default(true),
  lastCheckedAt: timestamp("last_checked_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const videoShares = pgTable("video_shares", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id").notNull(),
  userId: integer("user_id").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  unique().on(table.videoId, table.userId),
]);

export type VideoHealthDigestItem = {
  hotelId: number;
  hotelName: string;
  videos: { id: number; title: string; youtubeUrl: string }[];
};

// Durable outbox: availability changes and their digests commit together.
export const videoHealthDigests = pgTable("video_health_digests", {
  id: serial("id").primaryKey(),
  managerId: integer("manager_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  hotels: jsonb("hotels").$type<VideoHealthDigestItem[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
}, table => [index("video_health_digests_pending_idx").on(table.nextAttemptAt)]);

export const videoHealthEmailSettingsSchema = z.object({
  email: z.union([z.string().trim().email().max(254), z.literal(""), z.null()]),
  videoHealthEmailsEnabled: z.boolean(),
}).strict().transform(value => ({ ...value, email: value.email || null }));

export const allowedIps = pgTable("allowed_ips", {
  id: serial("id").primaryKey(),
  ip: text("ip").notNull().unique(),
  label: text("label"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const guestAccessCodes = pgTable("guest_access_codes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  userId: integer("user_id").notNull(),
  durationDays: integer("duration_days").notNull(),
  status: text("status").notNull().default("unused"),
  activatedAt: timestamp("activated_at"),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const serviceButtons = pgTable("service_buttons", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  label: text("label").notNull(),
  buttonImage: text("button_image"),
  buttonUrl: text("button_url"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertUserSchema = createInsertSchema(users).omit({
  credentialVersion: true,
  id: true,
  createdAt: true,
});

export const insertVideoSchema = createInsertSchema(videos).omit({
  id: true,
  createdAt: true,
});

export const insertVideoShareSchema = createInsertSchema(videoShares).omit({
  id: true,
  createdAt: true,
});

export const insertAllowedIpSchema = createInsertSchema(allowedIps).omit({
  id: true,
  createdAt: true,
});

export const insertGuestAccessCodeSchema = createInsertSchema(guestAccessCodes).omit({
  id: true,
  createdAt: true,
});

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type Video = typeof videos.$inferSelect;
export type InsertVideo = z.infer<typeof insertVideoSchema>;
export type VideoShare = typeof videoShares.$inferSelect;
export type InsertVideoShare = z.infer<typeof insertVideoShareSchema>;
export type AllowedIp = typeof allowedIps.$inferSelect;
export type InsertAllowedIp = z.infer<typeof insertAllowedIpSchema>;
export type GuestAccessCode = typeof guestAccessCodes.$inferSelect;
export type InsertGuestAccessCode = z.infer<typeof insertGuestAccessCodeSchema>;

export const insertServiceButtonSchema = createInsertSchema(serviceButtons).omit({
  id: true,
  createdAt: true,
});
export type ServiceButton = typeof serviceButtons.$inferSelect;
export type InsertServiceButton = z.infer<typeof insertServiceButtonSchema>;

export const pmsGuests = pgTable("pms_guests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  roomNumber: text("room_number").notNull(),
  guestLastName: text("guest_last_name").notNull(),
  guestFirstName: text("guest_first_name"),
  reservationId: text("reservation_id"),
  checkInDate: timestamp("check_in_date").defaultNow(),
  checkOutDate: timestamp("check_out_date"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertPmsGuestSchema = createInsertSchema(pmsGuests).omit({
  id: true,
  createdAt: true,
});
export type PmsGuest = typeof pmsGuests.$inferSelect;
export type InsertPmsGuest = z.infer<typeof insertPmsGuestSchema>;

// Permanent room identity; only the current stay's hashed credential is retained.
export const hotelRooms = pgTable("hotel_rooms", {
  id: serial("id").primaryKey(),
  hotelId: integer("hotel_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roomNumber: text("room_number").notNull(),
  guestName: text("guest_name"),
  passwordHash: text("password_hash"),
  version: text("version"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  pmsGuestId: integer("pms_guest_id"),
  pmsFingerprint: text("pms_fingerprint"),
}, table => [unique().on(table.hotelId, table.roomNumber)]);
export type HotelRoom = typeof hotelRooms.$inferSelect;

export const accountLoginLimits = pgTable("account_login_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, table => [index("account_login_limits_expiry_idx").on(table.expiresAt)]);

export const roomLoginLimits = pgTable("room_login_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const LANGUAGES = ["English", "中文", "Malay", "Tamil"] as const;
export const CATEGORIES = [
  "News",
  "Action",
  "Comedy",
  "Horror",
  "Sci-Fi",
  "Fantasy",
  "Romance",
  "Documentary",
  "Musical",
  "Kids",
] as const;
