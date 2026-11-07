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

## Proxy verification status (2026-11-07)

The deployed target was confirmed as Replit Autoscale. Official documentation
searches for client-IP resolution, trusted proxy ranges, and sanitization of
X-Forwarded-For / X-Real-IP returned no relevant guidance. Read-only requests to
the published `/api/ip-check` endpoint, both normally and with forged forwarding
headers, returned `{"allowed":true,"ip":""}`. That route intentionally returns
an empty address when the allowlist is empty, so these responses prove nothing
about header sanitization or the actual proxy chain.

Do not infer production trust from a development-preview probe, a numeric hop
count, private-address ranges, or the presence of a particular header. Visitor
separation remains unresolved until the hosting boundary can be verified.
No Express trust-proxy setting has been enabled.

Required evidence before changing the policy:

- The production socket peer/proxy identity and supported ingress paths,
  including whether clients can reach the application without that proxy.
- A hosting guarantee or controlled production observations establishing which
  client-IP header is overwritten or appended, and by which trusted hop.
- Forged single/multiple forwarding-header tests and direct-request tests.
- Independent visitors produce different source buckets through the production
  proxy while forged headers from one visitor cannot create extra buckets.

Use a dedicated login-source resolver rather than changing global Express
`trust proxy`, which would also alter room-login throttling. Collect any needed
production diagnostics through a restricted, temporary mechanism; do not add a
public header-dump endpoint or log authorization/cookie headers.

Run `npm run test:storage` for disposable-database tests, including independent
server processes, concurrent reservations, restart persistence and recovery.
