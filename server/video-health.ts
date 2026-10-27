import { storage } from "./storage";
import type { Video } from "@shared/schema";
import { parseVideoUrl, probeVideo, type Health } from "./video-probe";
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

export async function runHealthCheck(videos: Video[]) {
  const results: CheckResult[] = [];
  for (const video of videos) {
    results.push(await checkVideo(video));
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
export async function runHealthCheckForUnavailableVideos(userId: number) {
  const result = await runHealthCheck((await storage.getVideosByUserId(userId)).filter(v => !v.isAvailable));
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
export type ReplacementSuggestion = { videoId: string; url: string; title: string; thumbnail: string };
export async function searchYouTubeByTitle(title: string, limit = 3, originalUrl = ""): Promise<ReplacementSuggestion[]> {
  const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(title)}&hl=en`, {
    signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en-US,en;q=0.9" },
  });
  if (!res.ok) throw new Error(`YouTube search is unavailable (HTTP ${res.status}). Retry or enter a URL manually.`);
  const html = await res.text();
  const match = html.match(/(?:var\s+ytInitialData|window\["ytInitialData"\])\s*=\s*(\{[^\n]+?\});/);
  if (!match) throw new Error("YouTube search could not be read. Retry or enter a URL manually.");
  let data;
  try { data = JSON.parse(match[1]); } catch { throw new Error("YouTube search returned an unexpected response. Enter a URL manually."); }
  const candidates: ReplacementSuggestion[] = [];
  const seen = new Set([parseVideoUrl(originalUrl)?.id]);
  function walk(node: any) {
    if (!node || typeof node !== "object" || candidates.length >= 9) return;
    const v = node.videoRenderer;
    if (v?.videoId && /^[\w-]{11}$/.test(v.videoId) && !seen.has(v.videoId)) {
      seen.add(v.videoId);
      candidates.push({ videoId: v.videoId, url: `https://www.youtube.com/watch?v=${v.videoId}`, title: v.title?.runs?.map((r: any) => r.text).join("") || v.title?.simpleText || "Video", thumbnail: `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg` });
    }
    for (const value of Object.values(node)) walk(value);
  }
  walk(data);
  const checked = await Promise.all(candidates.map(async c => ({ c, h: await probeVideo(c.url) })));
  const valid = checked.filter(v => v.h.status === "available").map(v => v.c).slice(0, limit);
  if (!valid.length && checked.some(v => v.h.status === "unknown")) throw new Error("Could not verify replacement candidates. Retry later or enter a URL manually.");
  return valid;
}
export async function runScheduledHealthCheck() {
  if (isRunning) return;
  isRunning = true;
  try { await runHealthCheck(await storage.getVideosForHealthCheck(CHECK_INTERVAL_MS)); }
  catch (err) { console.error("[VideoHealth] Scheduled check failed", err); }
  finally { isRunning = false; }
}
export function startHealthCheckScheduler() {
  setTimeout(() => void runScheduledHealthCheck(), 30_000);
  setInterval(() => void runScheduledHealthCheck(), CHECK_INTERVAL_MS);
}
