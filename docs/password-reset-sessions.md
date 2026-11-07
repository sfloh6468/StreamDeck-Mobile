# Password reset and sessions

Supervisor password resets revoke all sessions for the target account only,
including manager, supervisor, legacy hotel, room-pass and PMS sessions. They do
not revoke child accounts or invalidate independently managed room passes, PMS
stays or access codes. Those credentials can sign in again after the reset.

Self-reset returns success, clears the current cookie and client cache, and
requires a fresh login. Other supervisors remain signed in. Missing targets
return 404; failed transactions leave both credentials and sessions unchanged.

The password hash, incremented credential version and session deletion commit
in one transaction. Admission takes the same per-account advisory lock and
checks the version captured before authentication. A pre-reset login either
commits first (and is deleted by the reset), or fails admission with 401.
Ordinary session saves/touches update existing rows only, so late writes cannot
recreate deleted sessions. Requests already authorized before the reset may
finish; this does not cancel in-flight business operations.

Apply the shared schema to development with the normal schema push before
starting updated servers. Replit's managed production schema follows its Publish
flow; do not run a custom production migration. Replace all older instances before relying on
revocation: old admission code does not enforce the version fence. The migration
is additive and defaults existing accounts to zero. Do not roll back to an
instance without this fence while promising reset revocation.

Run `npm run test:storage` for disposable-cluster rollback and cross-process
coverage. Tests never use an application database.
