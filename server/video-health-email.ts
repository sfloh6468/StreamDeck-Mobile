import { z } from "zod";
import { and, eq, isNull, lte, sql } from "drizzle-orm";
import { db } from "./db";
import { users, videoHealthDigests, type VideoHealthDigestItem } from "@shared/schema";
import { publishedOrigin } from "@shared/published-origin";
import { parseVideoUrl } from "./video-probe";
import { emailTransportConfigured, sendResendRequest } from "./email-transport";

const RETRY_MS = 60 * 60 * 1000;
let delivering = false;

export function emailDeliveryConfigured(): boolean {
  return emailTransportConfigured() && z.string().email().safeParse(process.env.VIDEO_HEALTH_EMAIL_FROM).success;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export function buildVideoHealthEmail(hotels: VideoHealthDigestItem[], origin: string) {
  const managerUrl = `${publishedOrigin(origin)}/?view=manager`;
  const text = [
    "Scheduled checks found newly unavailable videos in your hotel libraries.",
    "Provider checks are not a guarantee of playback. Review these links before replacing them.",
    ...hotels.flatMap(hotel => [
      `\n${hotel.hotelName}`,
      ...hotel.videos.map(video => `${video.title}: ${parseVideoUrl(video.youtubeUrl)?.url || "(invalid video URL)"}`),
    ]),
    `\nOpen Manager: ${managerUrl}`,
    "To stop these emails, turn off Video health emails in Manager.",
  ].join("\n");
  const html = `<h1>Videos need attention</h1><p>Scheduled checks found newly unavailable videos. Review these links before replacing them. Provider checks are not a guarantee of playback.</p>${
    hotels.map(hotel => `<h2>${escapeHtml(hotel.hotelName)}</h2><ul>${hotel.videos.map(video => {
      const url = parseVideoUrl(video.youtubeUrl)?.url;
      return `<li>${url ? `<a href="${escapeHtml(url)}">${escapeHtml(video.title)}</a>` : `${escapeHtml(video.title)} (invalid video URL)`}</li>`;
    }).join("")}</ul>`).join("")
  }<p><a href="${escapeHtml(managerUrl)}">Open Manager</a></p><p>To stop these emails, turn off Video health emails in Manager.</p>`;
  return { subject: "StreamDeck: newly unavailable videos", text, html };
}

// Both transports keep credentials server-only; a missing sender never pretends to
// have delivered mail. Outbox rows remain pending until configuration is ready.
export async function sendVideoHealthEmail(to: string, hotels: VideoHealthDigestItem[], digestId: number) {
  if (!emailDeliveryConfigured()) throw new Error("Video health email sender is not configured");
  const content = buildVideoHealthEmail(hotels, publishedOrigin(process.env.PUBLISHED_ORIGIN));
  await sendResendRequest(
    { from: process.env.VIDEO_HEALTH_EMAIL_FROM, to: [to], ...content },
    `video-health-digest-${digestId}`,
  );
}

export async function deliverPendingVideoHealthEmails() {
  if (delivering || !emailDeliveryConfigured()) return;
  delivering = true;
  try {
    const pending = await db.select({ id: videoHealthDigests.id }).from(videoHealthDigests).where(and(
      isNull(videoHealthDigests.sentAt), isNull(videoHealthDigests.cancelledAt), lte(videoHealthDigests.nextAttemptAt, new Date()),
    )).orderBy(videoHealthDigests.id).limit(50);
    for (const { id } of pending) {
      try {
        await db.transaction(async tx => {
          // Cross-instance lock; do not hold an account/session lock while calling
          // a provider. The provider idempotency key also covers commit failures.
          const locked = await tx.execute(sql`SELECT pg_try_advisory_xact_lock(83412, ${id}) AS locked`);
          if (!locked.rows[0]?.locked) return;
          const [digest] = await tx.select().from(videoHealthDigests).where(eq(videoHealthDigests.id, id)).for("update");
          if (!digest || digest.sentAt || digest.cancelledAt || digest.nextAttemptAt > new Date()) return;
          const [manager] = await tx.select().from(users).where(eq(users.id, digest.managerId));
          if (!manager || !manager.isActive || manager.role !== "manager" || !manager.videoHealthEmailsEnabled || !manager.email) {
            await tx.update(videoHealthDigests).set({ cancelledAt: new Date() }).where(eq(videoHealthDigests.id, id));
            return;
          }
          try {
            await sendVideoHealthEmail(manager.email, digest.hotels, id);
            await tx.update(videoHealthDigests).set({ sentAt: new Date() }).where(eq(videoHealthDigests.id, id));
          } catch (error) {
            await tx.update(videoHealthDigests).set({ nextAttemptAt: new Date(Date.now() + RETRY_MS) }).where(eq(videoHealthDigests.id, id));
            // Do not log addresses, video metadata or provider response bodies.
            console.error(`[VideoHealthEmail] Digest ${id} failed; retained for retry`);
          }
        });
      } catch {
        console.error(`[VideoHealthEmail] Could not process digest ${id}; retained for retry`);
      }
    }
  } finally { delivering = false; }
}
