---
name: Video verification limits
description: Why video recovery must distinguish provider uncertainty from removal.
---
Treat metadata checks as evidence, not a guarantee of playback. Preserve known availability when an existing URL cannot be checked; a different unverified URL should not inherit the old URL's healthy status. Require manager approval before substituting content.

**Why:** During recovery investigation, the six reported broken links produced mixed unavailable and access-restriction responses. Collapsing them into one broken count misled the user. Search results can also be unrelated to the curated content.

**How to apply:** Keep uncertainty explicit in checks, summaries, and replacement actions. Do not promise browser or regional playback based only on successful metadata retrieval.

Keep deterministic browser regressions separate from live regional acceptance.

**Why:** A local browser with fixture metadata can prove login, explicit approval and guest navigation, but cannot establish playback rights in a hotel's country or behavior on physical guest devices.

**How to apply:** Report those checks separately; require target-country/device evidence before calling regional playback verified.
