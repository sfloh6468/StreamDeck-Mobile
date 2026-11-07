---
name: Security audit privacy policy
description: Rationale for minimal account-reset evidence and limited retention
---
Keep reset evidence limited to stable account IDs rather than copied names or
request/session payloads. Use a 90-day retention window unless a specific
compliance requirement is supplied.

**Why:** No longer legal retention requirement was provided; this balances
recent incident investigation against accumulating identity data. Names can
also represent guest identities and should not be copied into security logs.

**How to apply:** Preserve this boundary when extending audit events or adding
supervisor views; do not expand captured identity fields merely for display.
