import { ReplitConnectors } from "@replit/connectors-sdk";

// Explicit opt-in: attaching a connector must not flush the pending outbox.
export function emailTransportConfigured(): boolean {
  const mode = process.env.VIDEO_HEALTH_EMAIL_TRANSPORT;
  return mode === "connector" || ((!mode || mode === "direct") && !!process.env.RESEND_API_KEY);
}

export async function sendResendRequest(payload: unknown, idempotencyKey: string) {
  if (!emailTransportConfigured()) throw new Error("Email transport is not configured");
  const options = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  };
  const response = process.env.VIDEO_HEALTH_EMAIL_TRANSPORT === "connector"
    ? await new ReplitConnectors().proxy("resend", "/emails", options)
    : await fetch("https://api.resend.com/emails", {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
  const result = await response.json();
  if (typeof result.id !== "string" || !result.id) throw new Error("Email provider did not acknowledge delivery");
}
