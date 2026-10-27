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
- Replacement selection and cancellation versus explicit save.
- Rendered owner, shared-recipient and room-sub-account libraries after reload.
- In-app iframe destination, no automatic popup, keyboard open/close, focus
  return, iframe removal on close, explicit external fallback and responsive fit.
- Hidden unknown replacements.
- Search errors/retry/empty results, invalid URLs, bulk/save failures, manual save.
- Horizontal fit of results actions, editor, error message and guest cards.

Provider metadata/search responses are deterministic fixtures. Selected error
responses are injected at the browser network boundary; all successful writes,
reads and login/session behavior use the real Express routes. Shared membership
is supplied by the storage fixture, not a real database join. Guest libraries are
reloaded after manager edits; this does not assert automatic cross-session push.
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
