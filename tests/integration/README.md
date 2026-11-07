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
