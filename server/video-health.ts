import { storage } from "./storage";
import type { Video } from "@shared/schema";

const CHECK_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
const REQUEST_DELAY_MS = 500;
const FETCH_TIMEOUT_MS = 8000;

let isRunning = false;

function extractYouTubeId(url: string): string | null {
  const m = url.match(/(?:v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}

function isYouTubeUrl(url: string): boolean {
  return /youtube\.com|youtu\.be/.test(url);
}

async function checkYouTubeAvailability(url: string): Promise<boolean> {
  const videoId = extractYouTubeId(url);
  if (!videoId) return false;
  const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(oembedUrl, { signal: controller.signal });
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function checkVideo(video: Video): Promise<void> {
  if (!isYouTubeUrl(video.youtubeUrl)) {
    await storage.updateVideoAvailability(video.id, true);
    return;
  }
  const available = await checkYouTubeAvailability(video.youtubeUrl);
  await storage.updateVideoAvailability(video.id, available);
  if (!available) {
    console.log(`[VideoHealth] Video ${video.id} unavailable: ${video.youtubeUrl}`);
  }
}

export async function runHealthCheck(videos: Video[]): Promise<{ checked: number; unavailable: number }> {
  let unavailable = 0;
  for (const video of videos) {
    try {
      await checkVideo(video);
      const updated = await storage.getVideo(video.id);
      if (updated && !updated.isAvailable) unavailable++;
    } catch (err: any) {
      console.error(`[VideoHealth] Error checking video ${video.id}:`, err.message);
    }
    await new Promise((r) => setTimeout(r, REQUEST_DELAY_MS));
  }
  return { checked: videos.length, unavailable };
}

export async function runScheduledHealthCheck(): Promise<void> {
  if (isRunning) {
    console.log("[VideoHealth] Skipping scheduled run, previous still in progress");
    return;
  }
  isRunning = true;
  try {
    const videos = await storage.getVideosForHealthCheck(CHECK_INTERVAL_MS);
    if (videos.length === 0) {
      console.log("[VideoHealth] No videos due for check");
      return;
    }
    console.log(`[VideoHealth] Starting scheduled check of ${videos.length} videos`);
    const result = await runHealthCheck(videos);
    console.log(`[VideoHealth] Done: ${result.checked} checked, ${result.unavailable} unavailable`);
  } catch (err: any) {
    console.error("[VideoHealth] Scheduled run failed:", err.message);
  } finally {
    isRunning = false;
  }
}

export async function runManualHealthCheckForUser(userId: number): Promise<{ checked: number; unavailable: number }> {
  const videos = await storage.getVideosByUserId(userId);
  return await runHealthCheck(videos);
}

export async function runHealthCheckForVideo(videoId: number): Promise<{ id: number; isAvailable: boolean; lastCheckedAt: string | null } | null> {
  const video = await storage.getVideo(videoId);
  if (!video) return null;
  try {
    await checkVideo(video);
  } catch (err: any) {
    console.error(`[VideoHealth] Error checking video ${video.id}:`, err.message);
  }
  const updated = await storage.getVideo(videoId);
  if (!updated) return null;
  const lastChecked: Date | string | null = updated.lastCheckedAt;
  let lastCheckedAt: string | null = null;
  if (lastChecked instanceof Date) {
    lastCheckedAt = lastChecked.toISOString();
  } else if (typeof lastChecked === "string") {
    lastCheckedAt = lastChecked;
  }
  return {
    id: updated.id,
    isAvailable: updated.isAvailable,
    lastCheckedAt,
  };
}

export function startHealthCheckScheduler(): void {
  setTimeout(() => {
    runScheduledHealthCheck().catch((e) => console.error("[VideoHealth] Initial run error:", e));
  }, 30_000);
  setInterval(() => {
    runScheduledHealthCheck().catch((e) => console.error("[VideoHealth] Interval error:", e));
  }, CHECK_INTERVAL_MS);
}
