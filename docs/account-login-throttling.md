# Account login throttling

`POST /api/auth/login` reserves a database-backed budget before any account
password verification or legacy password upgrade. Each exact username gets 20
attempts per 15 minutes across all sources and all duplicate hotel accounts;
each source gets 100 attempts per 15 minutes across usernames. Unknown usernames
use identical budgets and responses, with a dummy scrypt check when admitted.
Successful requests also consume the budget: success cannot reset an attacker's
history. Blocked requests do not extend the window.

When blocked, account passwords are not checked, but the existing access-code
and PMS fallback paths remain available. Otherwise their order is unchanged.
Unsuccessful blocked requests return 429 with `Retry-After` and a JSON
`retryAfter` (seconds) and readable message. Database limiter failures return
503 with a 30-second retry, never an in-memory or unprotected fallback.
Room-login limits are separate and unchanged.

Apply the current Drizzle schema (`npm run db:push`, also run by the existing
post-merge script) before starting updated instances. The new table contains
only SHA-256 bucket identifiers, counters and expiry; expired entries are
removed in bounded batches during subsequent login requests.

Source identification uses Express's `req.ip`, not raw forwarding headers.
The app currently does not enable `trust proxy`, so proxied traffic may share
the proxy address's source budget. This is conservative and cannot be bypassed
with a forged X-Forwarded-For. Do not enable blanket proxy trust: any future
configuration must identify and verify the actual trusted proxy boundary.

Run `npm run test:storage` for disposable-database tests, including independent
server processes, concurrent reservations, restart persistence and recovery.
