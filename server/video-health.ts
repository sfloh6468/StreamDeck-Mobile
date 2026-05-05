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
  if (!videoId) return true;
  const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(oembedUrl, { signal: controller.signal });
    if (res.status === 200) return true;
    if (res.status === 401 || res.status === 404) return false;
    return true;
  } catch {
    return true;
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
      const wasAvailable = video.isAvailable;
      await checkVideo(video);
      const updated = await storage.getVideo(video.id);
      if (updated && !updated.isAvailable) unavailable++;
      if (wasAvailable !== updated?.isAvailable) {
        // changed
      }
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
  const videos = await storage.getAllVideosForUserCheck(userId);
  return await runHealthCheck(videos);
}

export function startHealthCheckScheduler(): void {
  setTimeout(() => {
    runScheduledHealthCheck().catch((e) => console.error("[VideoHealth] Initial run error:", e));
  }, 30_000);
  setInterval(() => {
    runScheduledHealthCheck().catch((e) => console.error("[VideoHealth] Interval error:", e));
  }, 6 * 60 * 60 * 1000);
}
