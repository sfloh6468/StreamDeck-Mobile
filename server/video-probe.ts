export type Health = { status: "available" | "unavailable" | "unknown"; reason: string };

export function parseVideoUrl(value: string): { provider: string; id: string; url: string } | null {
  try {
    const u = new URL(value);
    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password || u.port) return null;
    const host = u.hostname.replace(/^(www\.|m\.)/, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.pathname === "/watch" ? u.searchParams.get("v") : u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/)?.[1] || null;
    }
    if (id && /^[\w-]{11}$/.test(id)) return { provider: "youtube", id, url: `https://www.youtube.com/watch?v=${id}` };
    const dm = host === "dai.ly" ? u.pathname.slice(1) : host === "dailymotion.com" ? u.pathname.match(/^\/(?:embed\/)?video\/([^/]+)/)?.[1] : null;
    if (dm && /^[a-zA-Z0-9]+$/.test(dm)) return { provider: "dailymotion", id: dm, url: `https://www.dailymotion.com/video/${dm}` };
    return null;
  } catch { return null; }
}

export async function probeVideo(url: string): Promise<Health> {
  const parsed = parseVideoUrl(url);
  if (!parsed) return { status: "unavailable", reason: "Invalid or unsupported video URL. Enter a YouTube or Dailymotion video link." };
  const endpoint = parsed.provider === "youtube" ? "https://www.youtube.com/oembed" : "https://www.dailymotion.com/services/oembed";
  let reason = "The video provider could not be reached. Retry shortly.";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${endpoint}?url=${encodeURIComponent(parsed.url)}&format=json`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.title === "string") return { status: "available", reason: "Provider metadata check passed. Playback may still depend on region or account restrictions." };
        reason = "Provider returned an unexpected response. Retry shortly.";
      } else if (res.status === 404 || res.status === 410) {
        return { status: "unavailable", reason: "Provider reports this video unavailable (removed, private, or restricted)." };
      } else {
        reason = res.status === 429 ? "Provider rate limit reached. Retry later." : `Provider could not verify this video (HTTP ${res.status}). Retry later or check the link manually.`;
        if (res.status < 500 && res.status !== 429) break;
      }
    } catch { reason = "Provider request timed out or failed. Retry shortly."; }
    if (attempt === 0) await new Promise(r => setTimeout(r, 250));
  }
  return { status: "unknown", reason };
}
