---
name: Account password rollout
description: Operational safety boundaries for legacy-account hashing and rollback
---
Rollbacks must preserve hash-aware credential handling; do not retain plaintext
shadow credentials or attempt reversible migration.

**Why:** Keeping recoverable passwords would defeat the account-data exposure
protection. Old plaintext-only instances cannot authenticate upgraded accounts.

**How to apply:** Coordinate replacement of old instances before hash writes.
Use the explicit batch migration for dormant accounts rather than assuming login
upgrades cover everyone. Do not run it automatically on startup or merge against
an unverified database. Follow `docs/account-password-migration.md` for rollout
and recovery. Room/stay passwords, guest access codes and PMS secrets are separate
credential systems, not part of this migration.
