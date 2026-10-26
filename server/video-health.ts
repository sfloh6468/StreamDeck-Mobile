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

export async function runHealthCheckForAllUnavailable(parentUserIds: number[]): Promise<{
  totalChecked: number;
  totalRecovered: number;
  totalStillUnavailable: number;
  perHotel: { userId: number; checked: number; recovered: number; stillUnavailable: number }[];
}> {
  const perHotel: { userId: number; checked: number; recovered: number; stillUnavailable: number }[] = [];
  let totalChecked = 0;
  let totalRecovered = 0;
  let totalStillUnavailable = 0;
  for (const userId of parentUserIds) {
    const vids = await storage.getUnavailableVideosByUserIds([userId]);
    if (vids.length === 0) continue;
    let recovered = 0;
    let stillUnavailable = 0;
    for (const video of vids) {
      try {
        await checkVideo(video);
        const updated = await storage.getVideo(video.id);
        if (updated?.isAvailable) recovered++;
        else stillUnavailable++;
      } catch (err: any) {
        console.error(`[VideoHealth] Error checking video ${video.id}:`, err.message);
        stillUnavailable++;
      }
      await new Promise((r) => setTimeout(r, REQUEST_DELAY_MS));
    }
    perHotel.push({ userId, checked: vids.length, recovered, stillUnavailable });
    totalChecked += vids.length;
    totalRecovered += recovered;
    totalStillUnavailable += stillUnavailable;
  }
  return { totalChecked, totalRecovered, totalStillUnavailable, perHotel };
}

export async function runHealthCheckForUnavailableVideos(userId: number): Promise<{ checked: number; recovered: number; stillBroken: number }> {
  const videos = await storage.getVideosByUserId(userId);
  const broken = videos.filter((v) => v.isAvailable === false);
  if (broken.length === 0) return { checked: 0, recovered: 0, stillBroken: 0 };
  let recovered = 0;
  let stillBroken = 0;
  for (const video of broken) {
    try {
      await checkVideo(video);
      const updated = await storage.getVideo(video.id);
      if (updated?.isAvailable) recovered++;
      else stillBroken++;
    } catch (err: any) {
      console.error(`[VideoHealth] Error checking video ${video.id}:`, err.message);
      stillBroken++;
    }
    await new Promise((r) => setTimeout(r, REQUEST_DELAY_MS));
  }
  return { checked: broken.length, recovered, stillBroken };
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

export type ReplacementSuggestion = {
  videoId: string;
  url: string;
  title: string;
  thumbnail: string;
};

export async function searchYouTubeByTitle(title: string, limit = 3): Promise<ReplacementSuggestion[]> {
  const query = title.trim();
  if (!query) return [];
  const encoded = encodeURIComponent(query);
  const searchUrl = `https://www.youtube.com/results?search_query=${encoded}&hl=en`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData\s*=\s*(\{[\s\S]+?\});\s*<\/script>/);
    if (!match) return [];
    let data: any;
    try {
      data = JSON.parse(match[1]);
    } catch {
      return [];
    }
    const results: ReplacementSuggestion[] = [];
    const seen = new Set<string>();
    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const it of items) {
        const v = it?.videoRenderer;
        if (!v?.videoId || seen.has(v.videoId)) continue;
        const titleText: string =
          v.title?.runs?.[0]?.text || v.title?.simpleText || "";
        if (!titleText) continue;
        const thumbs = v.thumbnail?.thumbnails || [];
        const thumbnail =
          thumbs[thumbs.length - 1]?.url ||
          `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`;
        seen.add(v.videoId);
        results.push({
          videoId: v.videoId,
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
          title: titleText,
          thumbnail,
        });
        if (results.length >= limit) return results;
      }
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export function startHealthCheckScheduler(): void {
  setTimeout(() => {
    runScheduledHealthCheck().catch((e) => console.error("[VideoHealth] Initial run error:", e));
  }, 30_000);
  setInterval(() => {
    runScheduledHealthCheck().catch((e) => console.error("[VideoHealth] Interval error:", e));
  }, CHECK_INTERVAL_MS);
}
