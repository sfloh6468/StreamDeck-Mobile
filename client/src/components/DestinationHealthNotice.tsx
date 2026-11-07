import { useState } from "react";
import type { DestinationHealth } from "@shared/published-origin";
import { PUBLISHED_ORIGIN } from "@/lib/published-origin";

export function DestinationHealthNotice() {
  const [health, setHealth] = useState<DestinationHealth>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const mismatch = health && health.origin !== PUBLISHED_ORIGIN;
  return <div className="space-y-2" aria-label="QR destination health">
    <p className="ra-note">Check the published destination before printing. Results are shared for 30 seconds and are a point-in-time check, not a guarantee of future availability.</p>
    <button type="button" className="ra-button" disabled={pending} onClick={async () => {
      setPending(true); setError(""); setHealth(undefined);
      try {
        const response = await fetch("/api/room-access/destination-health", {
          credentials: "include", signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error(response.status === 403 ? "Staff access required. Sign in again to check the destination." : "Destination check could not be completed. Try again.");
        setHealth(await response.json());
      } catch (e) {
        setError(e instanceof Error && e.name === "TimeoutError" ? "Destination check request timed out. Try again." : e instanceof Error ? e.message : "Destination check failed. Try again.");
      } finally { setPending(false); }
    }}>{pending ? "Checking destination…" : "Check QR destination"}</button>
    <div role="status" aria-live="polite">
      {pending && <p className="ra-note">Checking HTTPS connectivity and app identity…</p>}
      {!pending && !health && !error && <p className="ra-note">Destination has not been checked. Printed links may be unavailable.</p>}
      {health && <p className={mismatch || health.status !== "healthy" ? "ra-error" : "ra-note"}>
        {mismatch ? "Warning: the server checked a different origin than these QR links. Reload the app and check the published-origin configuration before printing." : `${health.status === "healthy" ? "" : "Warning: "}${health.message}`}
        {" "}Checked {health.origin} at {new Date(health.checkedAt).toLocaleString()}.
      </p>}
    </div>
    {error && <p role="alert" className="ra-error">{error} Destination availability is unknown.</p>}
  </div>;
}
