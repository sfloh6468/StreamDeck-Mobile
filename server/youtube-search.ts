import { parseVideoUrl, probeVideo } from "./video-probe";

export type ReplacementSuggestion = { videoId: string; url: string; title: string; thumbnail: string };

export async function searchYouTubeByTitle(title: string, limit = 3, originalUrl = ""): Promise<ReplacementSuggestion[]> {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) throw new Error("YouTube search is not configured. Ask the administrator to set YOUTUBE_API_KEY with YouTube Data API v3 enabled. You can enter a URL manually.");
  const endpoint = new URL("https://www.googleapis.com/youtube/v3/search");
  endpoint.search = new URLSearchParams({
    part: "snippet", type: "video", q: title, maxResults: "10",
    videoEmbeddable: "true", videoSyndicated: "true",
  }).toString();
  let res: Response;
  let data: any;
  try {
    // Keep the credential out of URLs and never forward provider errors or request headers.
    res = await fetch(endpoint, { headers: { "X-Goog-Api-Key": key }, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new Error("YouTube search timed out or could not connect. Retry later or enter a URL manually.");
  }
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const reasons = Array.isArray(data?.error?.errors) ? data.error.errors.map((e: any) => e?.reason) : [];
    if (res.status === 429 || reasons.some((r: string) => ["quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded", "userRateLimitExceeded"].includes(r))) {
      throw new Error("YouTube search quota or rate limit reached. Ask the administrator to check the Google Cloud quota, retry later, or enter a URL manually.");
    }
    if ([400, 401, 403].includes(res.status)) {
      throw new Error("YouTube search configuration was rejected. Ask the administrator to check YOUTUBE_API_KEY, its restrictions, and that YouTube Data API v3 is enabled. You can enter a URL manually.");
    }
    throw new Error(`YouTube search is unavailable (HTTP ${res.status}). Retry later or enter a URL manually.`);
  }
  if (!Array.isArray(data?.items)) throw new Error("YouTube search returned an unexpected response. Retry later or enter a URL manually.");
  const candidates: ReplacementSuggestion[] = [];
  const original = parseVideoUrl(originalUrl);
  const seen = new Set(original?.provider === "youtube" ? [original.id] : []);
  for (const item of data.items.slice(0, 10)) {
    const id = item?.id?.videoId;
    if (typeof id !== "string" || !/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    candidates.push({
      videoId: id, url: `https://www.youtube.com/watch?v=${id}`,
      title: typeof item.snippet?.title === "string" ? item.snippet.title : "Video",
      thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
    });
  }
  const checked = await Promise.all(candidates.map(async c => ({ c, h: await probeVideo(c.url) })));
  const valid = checked.filter(v => v.h.status === "available").map(v => v.c).slice(0, Math.max(0, Math.min(10, limit)));
  if (!valid.length && checked.some(v => v.h.status === "unknown")) throw new Error("Could not verify replacement candidates. Retry later or enter a URL manually.");
  return valid;
}
