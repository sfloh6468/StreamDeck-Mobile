---
name: Video retry guarantees
description: Why retry recovery promises saved progress rather than exactly-once provider calls
---
Do not promise exactly-once external video checks after a server crash.
Saved checkpoints should not be repeated; a check interrupted between the provider
response and its database checkpoint may be repeated.

**Why:** The external provider cannot participate in the database transaction.
Durable recovery must favor completing the library over silently skipping a check
whose result might never have been saved.

**How to apply:** Preserve cross-instance worker exclusion and explicit saved-result
recovery. Distinguish browser disconnection (work continues) from server downtime
(work resumes when a server is running); do not claim a database-backed job alone
creates an always-on worker.
