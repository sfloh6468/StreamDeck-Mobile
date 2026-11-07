# Account password migration

## Scope and plan

Hash only `users.password` (supervisor, manager, hotel and sub-account logins).
Room/stay passwords, access codes and Opera/PMS credentials are unchanged.
No schema change is required; the existing text column holds a versioned salted
scrypt hash. New accounts, first-run supervisor seeding, and supervisor password
updates always hash their input. There is no separate forgotten-password flow.

Login accepts legacy plaintext and versioned hashes. Successful legacy password
verification upgrades the row before admitting a session. A conditional write
prevents a concurrent password reset from being overwritten. Failed writes fail
the login rather than pretending the upgrade succeeded. Duplicate sub-account
password checks verify hashes rather than comparing encoded strings.

The `$account$` prefix is reserved. Invalid/unsupported values fail closed.
If a pre-migration plaintext password used that prefix, a supervisor must reset
it (or use an audited administrative recovery procedure for the supervisor).
Never copy a stored hash into a password input: inputs are always hashed anew.

## Rollout

1. Test with `npm run check`, `node --import tsx --test server/account-password.test.ts`,
   and `npm run test:storage`. Storage tests own a disposable cluster and never
   use the application database.
2. Coordinate replacement of **all** old server instances with this hash-aware
   release. Do not allow old plaintext-only code to run alongside hash writers.
3. On the intended database, run `npx tsx scripts/migrate-account-passwords.ts`.
   This is an explicit operational step, not a startup or post-merge hook.
   It protects dormant accounts too; login-only upgrades do not.
4. The command processes small batches, never prints passwords/hashes, skips
   existing hashes, and uses compare-and-swap writes. Retry after interruption:
   completed rows stay hashed and are not double-hashed. Concurrent resets win.
   Invalid reserved-prefix data causes failure; reset affected accounts before
   retrying. Investigate using account IDs, never exporting credentials.
5. Verify representative supervisor, manager and hotel logins and password
   updates. Retire plaintext-bearing backups under the existing retention policy.

## Rollback and recovery

Hashing is intentionally irreversible. **Do not roll back to a plaintext-only
release, restore plaintext columns, or keep a plaintext shadow copy.** A rollback
must retain this release's password reader/writer and conditional-upgrade logic.
If unrelated code must be reverted, backport these components first. Stop mixed
old/new instances during recovery. A supervisor reset supplies a new password;
the old password cannot be recovered from its hash.

The test suite covers mixed records, repeat migration, duplicate usernames,
reset versus migration races, failed write rollback and retry, and real HTTP
login/create/sub-account/reset paths. Database write failures leave the original
credential intact; no session is granted by a failed upgrade.
