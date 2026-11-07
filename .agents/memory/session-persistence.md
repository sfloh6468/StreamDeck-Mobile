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

Account password resets sign out the exact account, including self-reset and all
guest login methods, but leave child accounts and independently managed stay
credentials intact.

Apply the same exact-account boundary to sign-out-without-password-change.
Do not record that operation as a password reset.

**Why:** Ending sessions is not a password change or a hotel-wide checkout;
password-reset history must not falsely claim that a credential was changed.

**Why:** A reset is an account-level security boundary, not a hotel-wide checkout;
revoking a manager must not silently end unrelated guests' stays.

**How to apply:** Fence pre-reset login attempts as well as deleting existing
sessions. Use the lock-waiting pool for resets too, so queued resets cannot
starve an admission that is validating a stay.
