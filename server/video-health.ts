import { storage } from "./storage";
import type { Video } from "@shared/schema";
import { probeVideo, type Health } from "./video-probe";
import { deliverPendingVideoHealthEmails } from "./video-health-email";
import type { VideoHealthProgress } from "@shared/video-health-progress";
export { searchYouTubeByTitle, type ReplacementSuggestion } from "./youtube-search";
const CHECK_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
let isRunning = false;
export type CheckResult = Health & { id: number; userId: number; title: string };

async function checkVideo(video: Video): Promise<CheckResult> {
  let health: Health;
  try {
    health = await probeVideo(video.youtubeUrl);
    // Unknown is not evidence of removal; preserve last known availability.
    if (health.status !== "unknown") await storage.updateVideoAvailability(video.id, health.status === "available", video.youtubeUrl);
  } catch {
    health = { status: "unknown", reason: "Could not save the check result. Retry shortly." };
  }
  return { ...health, id: video.id, userId: video.userId, title: video.title };
}

export async function runHealthCheck(
  videos: Video[],
  onProgress?: (progress: VideoHealthProgress) => void,
  signal?: AbortSignal,
) {
  const results: CheckResult[] = [];
  let recovered = 0;
  onProgress?.({ checked: 0, total: videos.length, recovered });
  for (const video of videos) {
    if (signal?.aborted) break;
    const result = await checkVideo(video);
    results.push(result);
    if (result.status === "available") recovered++;
    onProgress?.({ checked: results.length, total: videos.length, recovered });
    await new Promise(r => setTimeout(r, 100));
  }
  return {
    checked: results.length,
    unavailable: results.filter(r => r.status === "unavailable").length,
    unknown: results.filter(r => r.status === "unknown").length,
    results,
  };
}
export async function runManualHealthCheckForUser(userId: number) {
  return runHealthCheck(await storage.getVideosByUserId(userId));
}
export async function runHealthCheckForUnavailableVideos(
  userId: number,
  onProgress?: (progress: VideoHealthProgress) => void,
  signal?: AbortSignal,
) {
  const result = await runHealthCheck((await storage.getVideosByUserId(userId)).filter(v => !v.isAvailable), onProgress, signal);
  return { ...result, recovered: result.results.filter(r => r.status === "available").length, stillBroken: result.unavailable };
}
export async function runHealthCheckForAllUnavailable(parentUserIds: number[]) {
  const perHotel = [];
  const seen = new Map<number, CheckResult>();
  for (const userId of parentUserIds) {
    const videos = (await storage.getVideosByUserId(userId)).filter(v => !v.isAvailable || seen.has(v.id));
    if (!videos.length) continue;
    const results = [];
    for (const video of videos) {
      const result = seen.get(video.id) || await checkVideo(video);
      seen.set(video.id, result);
      results.push(result);
    }
    perHotel.push({ userId, checked: results.length, recovered: results.filter(r => r.status === "available").length,
      stillUnavailable: results.filter(r => r.status === "unavailable").length, unknown: results.filter(r => r.status === "unknown").length, results });
  }
  const results = Array.from(seen.values());
  return { totalChecked: results.length, totalRecovered: results.filter(r => r.status === "available").length,
    totalStillUnavailable: results.filter(r => r.status === "unavailable").length, totalUnknown: results.filter(r => r.status === "unknown").length, perHotel };
}
export async function runHealthCheckForVideo(id: number) {
  const video = await storage.getVideo(id);
  if (!video) return null;
  const result = await checkVideo(video);
  const updated = await storage.getVideo(id);
  return { ...result, isAvailable: updated?.isAvailable ?? video.isAvailable, lastCheckedAt: updated?.lastCheckedAt ?? null };
}
export async function runScheduledHealthCheck() {
  if (isRunning) return;
  isRunning = true;
  try {
    const checks: { video: Video; health: Health }[] = [];
    for (const video of await storage.getVideosForHealthCheck(CHECK_INTERVAL_MS)) {
      checks.push({ video, health: await probeVideo(video.youtubeUrl) });
      await new Promise(r => setTimeout(r, 100));
    }
    await storage.recordScheduledVideoHealth(checks);
    await deliverPendingVideoHealthEmails();
  }
  catch (err) { console.error("[VideoHealth] Scheduled check failed", err); }
  finally { isRunning = false; }
}
export function startHealthCheckScheduler() {
  setTimeout(() => void runScheduledHealthCheck(), 30_000);
  setInterval(() => void runScheduledHealthCheck(), CHECK_INTERVAL_MS);
  setInterval(() => void deliverPendingVideoHealthEmails().catch(() => {
    console.error("[VideoHealthEmail] Pending delivery check failed");
  }), 60 * 60 * 1000);
}
