// Verified deployment default. Override with PUBLISHED_ORIGIN at build time.
export const DEFAULT_PUBLISHED_ORIGIN = "https://streamdeck.tv";
export const DESTINATION_IDENTITY_PATH = "/api/qr-destination-identity";
export const DESTINATION_IDENTITY = "streamdeck-room-access-v1";
export type DestinationHealth = {
  origin: string;
  status: "healthy" | "timeout" | "dns" | "tls" | "network" | "http" | "wrong-app";
  message: string;
  checkedAt: string;
};

export function publishedOrigin(value: string | undefined): string {
  const input = value === undefined ? DEFAULT_PUBLISHED_ORIGIN : value;
  const invalid = () => new Error("PUBLISHED_ORIGIN must be an HTTPS public domain origin without credentials, port, path, query, or fragment; development and local hosts are not allowed.");
  // Check raw syntax too: URL parsing otherwise silently repairs backslashes,
  // whitespace, empty credentials, dot paths, and empty query/fragment markers.
  if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(input)) throw invalid();
  let url: URL;
  try { url = new URL(input); } catch { throw invalid(); }
  const host = url.hostname;
  const labels = host.split(".");
  if (
    url.protocol !== "https:" || url.username || url.password || url.port ||
    url.pathname !== "/" || url.search || url.hash ||
    labels.length < 2 || host.length > 253 ||
    labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
    /^\d+$/.test(labels.at(-1)!) ||
    /(?:^|\.)(?:localhost|local|internal|test|invalid|lan|home|replit\.dev|repl\.co)$/i.test(host)
  ) throw invalid();
  return url.origin;
}

export function roomStayLink(origin: string, hotelId: number, roomNumber: string) {
  return `${origin}/stay/${hotelId}/${encodeURIComponent(roomNumber)}`;
}
