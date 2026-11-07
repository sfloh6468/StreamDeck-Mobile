---
name: Shared session persistence
description: Why session admission and replacement need stronger semantics than ordinary store writes
---
Treat session replacement as an atomic operation, and never let a late ordinary
save recreate a destroyed session.

**Why:** With autoscaling, logout and an already-running request can reach
different servers. A conventional session-store upsert can revive a logged-out
session. Separately committed deletion during login also loses the old session
if admission fails, and can wait on locks held by its own admission transaction.

**How to apply:** Preserve create-only-on-admission and transactional replacement
when changing session libraries. Keep lock-waiting admission connections separate
from the connections needed to validate stays, to avoid pool starvation.
