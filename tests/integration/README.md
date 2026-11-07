# Disposable PostgreSQL storage tests

The runner also executes `room-access.test.ts` with real PostgreSQL, real Express
sessions and no external services. It covers staff authorization, public QR
metadata, same-number rooms in different hotels, password hashing and leading
zeroes, current-stay contact identity, atomic replacement, expiry, checkout,
deletion, PMS stay changes and extensions, and database-backed login throttling.
Earlier suites may leave an intentional IP allowlist in the disposable cluster;
the room suite explicitly authorizes its loopback test client.

Run `npm run test:storage`. Requires Node dependencies and PostgreSQL 16's
`initdb` / `pg_ctl` on PATH (already configured in this Replit project).
Run as a non-root user, as required by PostgreSQL.

The runner creates a private temporary cluster, disables TCP listening, and
connects only over its private Unix socket. It does not read or accept an
existing DATABASE_URL or inherit application secrets / PG settings. Drizzle
applies the current shared schema to this empty cluster before the real
DatabaseStorage methods run. No storage methods are mocked.

The runner stops PostgreSQL and removes only its newly created temporary
directory on success, failure, SIGINT, and SIGTERM. The pool is closed after
tests. As with any process, SIGKILL or machine failure cannot run cleanup.
No application database is connected to, reset, truncated, or dropped.
Parallel runs use independent directories and sockets.

Coverage includes ownership, explicit shares, self-share deduplication,
unavailable counts, owner-only retry queries, unrelated hotel isolation,
replacement preserving identity/shares, stale health checks, revocation,
and re-sharing.

The runner then executes `library-routes.test.ts` against the same disposable
cluster in a separate process. It starts Express on an ephemeral loopback port,
registers the real server routes, logs in through `/api/auth/login`, and sends
real session cookies. No session or storage methods are mocked. Owner, recipient,
unrelated hotel, and their sub-account sessions are checked against every video
management/sharing/health route using swapped hotel and video IDs. Denied
requests must return no private metadata and leave database rows unchanged.
Library reads verify parent resolution, unavailable filtering, and immediate
revocation/re-sharing using the same signed-in sessions. A manager session
provides positive read/share controls.

The application entry point is not started, so PMS and health schedulers stay
off. Provider fetch calls are blocked and counted; any attempt fails the suite.
The HTTP server and database pool are closed on completion. Both test files
refuse direct invocation without the disposable-cluster safety checks.
These tests complement browser tests (`npm run test:browser`).

`guest-login-limit.test.ts` starts independent real HTTP server processes against
the disposable cluster. It verifies shared legacy access-code/PMS limits, atomic
parallel reservations, restart persistence, automatic window recovery, duplicate
hotel usernames, independent fallback budgets, forged-header resistance,
identifier privacy, and fail-closed database errors. Browser fixtures inject a
test-only no-op guest limiter and never connect to application databases.

Legacy guest limits are separate from staff-password and room-QR limits. Each
fallback has a fixed 15-minute window: 30 checks per source/username pair, 300 per
username across sources, and 300 per source across usernames. Reservations count
every attempted fallback, including successes, before credential lookup; success
does not reset a budget. A single reservation covers all duplicate hotel
accounts. Account-password successes do not consume guest budgets. One blocked
fallback does not prevent another independently allowed method from succeeding.
Blocked checks return 429 with Retry-After and retryAfter seconds; unavailable
limiter storage returns 503 if no independent method authenticates. Active
sessions are not affected. Limits use trusted Express/socket source resolution,
not raw forwarding headers. Shared hotel/proxy addresses can share budgets; the
separate proxy-trust task must address visitor separation before raising trust.
The existing account_login_limits table holds domain-separated SHA-256 keys
for these counters, so this addition needs no schema migration and stores no
guest names, room strings, or credentials in rate-limit rows.

Finally, `deletion.test.ts` exercises real `deleteVideo` and `deleteUser`
operations for parents, shared-video recipients, and individual sub-accounts.
Whole-table before/after comparisons check that only the intended accounts,
owned videos, incoming/outgoing shares, guest codes, service buttons, and PMS
guests are removed. Other hotels, their sub-accounts, videos, shares, and the
global IP whitelist must remain unchanged. Orphan queries check all user/video
associations. Repeated/missing deletes are harmless. Temporary database triggers
force the final delete to fail and verify that all earlier cleanup rolls back.
These destructive tests use the same private-cluster guard, never an existing
application database.
