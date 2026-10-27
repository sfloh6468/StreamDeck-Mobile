# Disposable PostgreSQL storage tests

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
and re-sharing. Sub-account tests explicitly exercise the route contract:
resolve the persisted parent ID before querying storage. They do not replace
HTTP authorization or browser tests (`npm run test:browser`).
