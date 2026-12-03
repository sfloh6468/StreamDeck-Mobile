import type { UnavailableRetryResult, VideoHealthProgress, VideoHealthStreamEvent, VideoRetryJob } from "@shared/video-health-progress";

export async function fetchVideoRetryJobs(): Promise<VideoRetryJob[]> {
  const response = await fetch("/api/videos/retry-jobs", { credentials: "include", cache: "no-store" });
  if (!response.ok) throw new Error("Cannot reconnect to retry progress. Jobs continue on the server; reconnect or refresh.");
  return response.json();
}

/** NDJSON frames can be split or combined arbitrarily by the network. */
export async function readVideoHealthProgress(
  response: Response,
  onProgress: (progress: VideoHealthProgress) => void,
): Promise<UnavailableRetryResult> {
  if (!response.ok) {
    throw new Error(`${response.status}: ${(await response.text()) || response.statusText}`);
  }
  if (!response.body || !response.headers.get("Content-Type")?.includes("application/x-ndjson")) {
    throw new Error("Live retry progress is unavailable. Refresh and try again.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const consume = (line: string) => {
    const event = JSON.parse(line) as VideoHealthStreamEvent;
    switch (event.type) {
      case "progress":
        onProgress(event.data);
        return;
      case "complete":
        return event.data;
      case "error":
        throw new Error(event.message);
      case "heartbeat":
        return;
      default:
        throw new Error("Unexpected retry progress response.");
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let newline: number;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const result = consume(line);
        if (result) return result;
      }
      if (done) {
        if (buffer.trim()) {
          const result = consume(buffer.trim());
          if (result) return result;
        }
        throw new Error("Retry connection ended before completion. Completed checks were saved; refresh and try again.");
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
