---
name: QR destination checks
description: Advisory health checks and deployment compatibility expectations.
---
Destination health is advisory, not a requirement for printing or guest login.

**Why:** A transient network failure from the application server does not prove that a guest's device cannot reach the published site. Staff still need to prepare sheets during outages.

**How to apply:** Show explicit uncertainty, check time, and retry controls. Do not turn the health check into a guest authentication dependency.

Older published versions without the identity response should warn, not be accepted merely because they return HTTP 200.

**Why:** A successful response could come from an unrelated site or an HTML fallback. An identity warning during rollout is preferable to a false healthy result.

**How to apply:** Explain that the published version needs the identity endpoint. The check confirms app identity and connectivity, not a particular hotel's rooms or credentials.
