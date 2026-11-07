import { DESTINATION_IDENTITY, DESTINATION_IDENTITY_PATH, publishedOrigin, type DestinationHealth } from "../shared/published-origin";

// Configuration only: neither request parameters nor headers may select a target.
export const configuredDestination = publishedOrigin(process.env.PUBLISHED_ORIGIN);
const TIMEOUT_MS = 5000;
const CACHE_MS = 30_000;

export async function probeDestination(
  origin: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = TIMEOUT_MS,
): Promise<DestinationHealth> {
  const controller = new AbortController();
  const result = (status: DestinationHealth["status"], message: string): DestinationHealth =>
    ({ origin, status, message, checkedAt: new Date().toISOString() });
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<DestinationHealth>(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(result("timeout", "Destination check timed out. The printed link may be unavailable."));
    }, timeoutMs);
  });
  const check = async (): Promise<DestinationHealth> => {
    try {
      const response = await fetcher(`${origin}${DESTINATION_IDENTITY_PATH}`, {
        signal: controller.signal, redirect: "manual",
        headers: { Accept: "application/json" },
      });
      if (response.status !== 200) {
        await response.body?.cancel();
        return result("http", `Destination returned HTTP ${response.status}. Redirects are not followed; check the published domain.`);
      }
      const reader = response.body?.getReader();
      if (!reader) return result("wrong-app", "Destination did not identify itself as the room-access app.");
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 4096) {
            await reader.cancel();
            return result("wrong-app", "Destination returned an unexpected response, not the room-access app.");
          }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      let identity;
      try { identity = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* wrong app */ }
      if (identity?.app !== DESTINATION_IDENTITY) {
        return result("wrong-app", "Destination is not recognized as the room-access app. It may serve another site or need an app update.");
      }
      return result("healthy", "Destination is reachable over HTTPS and identifies as the room-access app. This does not verify individual rooms or guest credentials.");
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      const code = e.cause?.code ?? e.code ?? "";
      if (controller.signal.aborted) return result("timeout", "Destination check timed out. The printed link may be unavailable.");
      if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return result("dns", "Destination DNS lookup failed. Check the published domain's DNS settings.");
      if (/CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) return result("tls", "Destination HTTPS certificate could not be verified. Check its certificate and expiry.");
      return result("network", "Could not connect to the destination. Check its availability and try again.");
    }
  };
  try { return await Promise.race([timeout, check()]); }
  finally { clearTimeout(timer!); controller.abort(); }
}

export function createDestinationChecker(probe = () => probeDestination(configuredDestination)) {
  let cached: DestinationHealth | undefined;
  let expiresAt = 0;
  let pending: Promise<DestinationHealth> | undefined;
  return () => {
    if (cached && Date.now() < expiresAt) return Promise.resolve(cached);
    if (!pending) pending = probe().then(value => {
      cached = value;
      expiresAt = Date.now() + CACHE_MS;
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}
export const checkDestination = createDestinationChecker();
