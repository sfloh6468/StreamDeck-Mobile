# Room QR access coverage

## Real PostgreSQL browser sessions

Run `npm run test:browser:sessions` for the separate desktop/mobile suite in
`tests/browser-sessions/`. It builds the frontend and uses the same owned-cluster
runner and socket guard as storage integration tests. Requires local `initdb`,
`pg_ctl` and Chromium (the configured system binary or Playwright installation).
The runner does not inherit application secrets, database URLs, PG settings or
NODE_OPTIONS; there is no option to reuse an existing database.

Two independent servers use the real routes, storage and PostgreSQL session store
behind a loopback proxy with one stable browser origin. Coverage includes a hard
process kill/restart followed by refresh, unchanged-cookie reuse on the second
instance, persisted manual contact details, and logout/expiry followed by another
hotel login without navigation. Expiry waits for the real auth poll and checks
that old library/contact data is absent. No auth responses or storage methods are
mocked. Provider calls are disabled, and no WhatsApp message is sent.

The runner removes its disposable cluster on success, test failure and handled
interrupts; server children also exit when their test worker disconnects. Direct
Playwright invocation without the runner fails the database guard. Traces and
failure screenshots are retained in `generated-artifacts/browser-sessions/`.
This supplements, rather than replaces, the fast in-memory browser fixtures and
the storage suite's capacity/race tests.

`npx playwright test tests/browser/room-access.spec.ts` runs the desktop/mobile
room-access journeys against the already built frontend (`npm run build` first).
The fixture's room store is isolated in memory and all database access is blocked.
Checks include manager/supervisor entry, QR image/download, one-time password
issuance and clearing, room login, verified WhatsApp details, logout/refresh,
checkout polling, replacement, hotel switching and deletion.
Screenshots are under the ignored `generated-artifacts/browser/` directory.
Physical scanners, printer output and WhatsApp delivery are outside these tests.

The decoded QR cases use the independent `jsqr` decoder on original PNG pixels
from the browser canvas, comparing the payload byte-for-byte with visible links
and independently expected room URLs. They cover `001` and `東翼-零二`, active
guest passes, absence of credentials/query/fragment, and the download image.
Both the unset default origin and `PUBLISHED_ORIGIN=https://rooms.example.com`
are compiled into isolated temporary Vite builds under `generated-artifacts/`,
served by separate fixture processes, and removed after the worker finishes.
Neither build overwrites `dist` or changes workspace environment settings.
The existing A4/Letter batch-print journey also decodes every printed PNG.
Run only the isolated cases with
`npx playwright test tests/browser/room-access.spec.ts --grep 'decoded QR'`.

# Authenticated replacement regressions

Run `npm run test:browser`. This builds the current client and runs desktop
(1440×1000) and touch/mobile (390×844) Chromium projects. On machines without
Chromium, run `npx playwright install chromium`; optionally set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a system Chromium binary.

Each test starts a separate loopback-only Express process with the real routes,
session middleware and login form. Temporary accounts and libraries live only
in that process. Teardown kills it even after assertion failures; no cleanup
queries or real database writes are needed. The child receives no inherited
application secrets, sets a deliberately unusable database URL before importing
storage, and replaces every storage method with either a fixture or an explicit
failure. This entrypoint is never imported by the application.

Coverage:
- Unauthorized/guest mutation rejection; real manager and guest form logins.
- Deduplicated bulk results for available, unavailable and unknown outcomes.
- Live per-hotel retry counts before completion, recovered counts, duplicate-click
  prevention, responsive banner fit, interrupted streams and retry recovery.
- Stream authorization, parent-library resolution, empty retries and compatibility
  with existing JSON callers.
- Replacement selection and cancellation versus explicit save.
- Rendered owner, shared-recipient and room-sub-account libraries after reload.
- In-app iframe destination, no automatic popup, keyboard open/close, focus
  return, iframe removal on close, explicit external fallback and responsive fit.
- Hidden unknown replacements.
- Search errors/retry/empty results, invalid URLs, bulk/save failures, manual save.
- Horizontal fit of results actions, editor, error message and guest cards.

Provider metadata/search responses are deterministic fixtures. Selected error
responses are injected at the browser network boundary; all successful writes,
reads and login behavior use the real Express routes with a test-only in-memory
session backend. PostgreSQL persistence, capacity and restart recovery are tested
with two independent processes by `npm run test:storage`. Shared membership
is supplied by the storage fixture, not a real database join. Guest libraries are
reloaded after manager edits; this does not assert automatic cross-session push.

`npx tsx --test tests/video-health-progress.test.ts` separately checks progress
parsing across every two-chunk boundary, updates while the connection remains
open, heartbeats, empty retries and missing/error completion frames.
Failures retain screenshots/traces under ignored `generated-artifacts/browser`.

## Live playback boundary

Regional playback acceptance is not a product requirement. The user wants
periodic broken-URL checks and replacement suggestions for explicit selection,
without country specification or mandatory manual playback tests. The optional
live checklist below applies only if separately requested; historical results
and the scope change are recorded in `malaysia-acceptance.md`.

Player tests intercept provider pages and verify embedding/navigation only.
Neither a successful metadata check nor this suite proves a video actually plays
in a hotel country. A local Chromium mobile viewport is not physical iOS/Safari.
Do not report these as regional/device playback passes.

For a live acceptance run, use approved disposable accounts and known replacement
content, log in from each target country/device, save explicitly, open the video
as each guest type, press Play on the provider site, and verify playback advances
with audio. Record country, browser/device, time, URL and any restriction message;
remove only the disposable records created for that run. This requires target
regions/devices and an approved live test environment, which this isolated suite
does not provision.

## WhatsApp service regressions

`guest-services.spec.ts` uses the same isolated server with service fixtures enabled.
Desktop and mobile checks cover supervisor create/edit persistence, malformed
phone numbers, all three department destinations, PMS read-only guest details,
manual name/room entry, refresh persistence, logout clearing, and explicit link
navigation. WhatsApp and external-service destinations are intercepted: no real
messages are sent. These checks do not prove native WhatsApp launching or delivery.

Run focused shared validation and signed-in API checks with:

```sh
npx tsx --test shared/service-links.test.ts server/guest-services.test.ts
```

The API fixture replaces every storage method with an in-memory fixture or a
failure and uses a deliberately unusable database URL. It checks hotel isolation,
sub-account inheritance, session switching, PMS stay changes/checkout, safe
configuration normalization and password exclusion without touching hotel data.

## Temporary sign-in limits

`npx playwright test tests/browser/login-limits.spec.ts` (after `npm run build`)
checks the legacy login form on desktop and mobile when sign-in is limited.
The fixture runs with `LIMIT_FIXTURE=1`, which replaces the account and legacy
guest limiters with test-only functions controlled over IPC (open, a short wait
window, or unavailable). `registerRoutes` rejects limiter overrides outside
`NODE_ENV=test`, so production limits are unchanged and no database is used.

Coverage for both an account password and a PMS room/last-name guest:
- 429 with `Retry-After` and `retryAfter`: an inline alert with a live countdown,
  a disabled button (Enter does not resend), no raw status/JSON, no navigation
  or session, then a successful sign-in once the real window expires.
- 503 limiter outage: "temporarily unavailable" guidance, still signed out after
  reload, and recovery after the 30-second wait (browser clock fast-forwarded).
- Responses altered at the browser boundary: header-only, body-only, HTTP-date
  `Retry-After`, and a 503 with no wait value.
- Ordinary wrong-password errors still show a readable message.
