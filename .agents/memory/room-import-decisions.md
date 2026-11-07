---
name: Room import decisions
description: Additive import and published QR destination constraints.
---
Keep batch imports additive: skip malformed and duplicate rows with explicit review, never replace an existing room or pass. Preserve case-sensitive identifiers to match individual creation; changing that rule requires a deliberate migration rather than import-only normalization.

**Why:** A room may already have a printed permanent QR and an active guest pass. Bulk setup must not silently change either.

**How to apply:** Keep writes atomic and re-preview after an unknown network outcome so staff can distinguish already-saved rooms from new ones before retrying.

Permanent QR links must not use the browser's current origin in a development preview.

**Why:** Printed codes outlive a workspace URL and must send guests to the published site, without credentials. The published domain was verified through deployment metadata when choosing the destination.

**How to apply:** Recheck deployment metadata if changing the domain; never infer the destination from development environment variables.
