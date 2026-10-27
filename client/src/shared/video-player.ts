export interface VideoPlayerSource {
  provider: "YouTube" | "Dailymotion";
  videoId: string;
  embedUrl: string;
  externalUrl: string;
  thumbnailUrl: string;
}

/**
 * Only recognized provider URLs become player sources. Never forward arbitrary
 * input, query parameters, credentials, or fragments into an iframe or link.
 */
export function getVideoPlayerSource(input: string): VideoPlayerSource | null {
  if (typeof input !== "string" || /[\u0000-\u0020\u007f\\]/.test(input)) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username || url.password || url.port
  ) return null;

  const host = url.hostname.toLowerCase();
  let id: string | undefined;
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(host)) {
    if (url.pathname === "/watch") {
      if (url.searchParams.getAll("v").length !== 1) return null;
      id = url.searchParams.get("v") ?? undefined;
    } else {
      id = url.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
    }
  } else if (host === "youtu.be" || host === "www.youtu.be") {
    id = url.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
  }
  if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) {
    return {
      provider: "YouTube",
      videoId: id,
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&controls=1&fs=1`,
      externalUrl: `https://www.youtube.com/watch?v=${id}`,
      thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
    };
  }

  if (["dailymotion.com", "www.dailymotion.com", "m.dailymotion.com"].includes(host)) {
    id = url.pathname.match(/^\/(?:embed\/)?video\/([A-Za-z0-9]{1,32})(?:_[A-Za-z0-9_-]+)?\/?$/)?.[1];
  } else if (host === "dai.ly" || host === "www.dai.ly") {
    id = url.pathname.match(/^\/([A-Za-z0-9]{1,32})\/?$/)?.[1];
  } else {
    return null;
  }
  if (!id) return null;
  return {
    provider: "Dailymotion",
    videoId: id,
    embedUrl: `https://www.dailymotion.com/embed/video/${id}?playsinline=1&controls=1`,
    externalUrl: `https://www.dailymotion.com/video/${id}`,
    thumbnailUrl: `https://www.dailymotion.com/thumbnail/video/${id}`,
  };
}
