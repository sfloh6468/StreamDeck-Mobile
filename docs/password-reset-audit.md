# Password-reset security audit

Apply `migrations/0002_password_reset_audits.sql` to an existing database before
running this version (or use the project's normal reviewed schema-push process).
No existing account data is changed by this additive migration.

Every successful supervisor account-password reset records the acting account ID,
target account ID, database timestamp, and `success` outcome. The entry commits
in the same transaction as the password change, credential-version increment,
and session revocation. An audit insertion failure fails the reset closed.
Rejected requests, missing targets, and rolled-back resets produce no success
entry. Self-resets record the supervisor as both actor and target.

There are no names, passwords, hashes, session IDs, guest contact details, or
free-form request payloads in this table. Account IDs survive account deletion
without cascading away historical evidence.

## Access and retention

Authenticated supervisors may read `GET /api/users/password-reset-audits`.
Other roles and unauthenticated callers receive 403. Results contain at most
100 entries, newest ID first; pass the returned `nextBefore` as `?before=...`
for the next page. Responses are not cacheable. No public write/delete API exists.
Database operators still have their ordinary administrative access.

The retention window is 90 days. Older records are excluded from reads
immediately, and physically removed at server startup and every 24 hours while
the server is running. An offline server performs cleanup when it next starts.
Cleanup failure is logged without row contents and retried on the next scheduled
run. Backups follow the database operator's separate backup-retention policy.
