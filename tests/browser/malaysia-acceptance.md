# Malaysia live playback acceptance

## Status

**Closed by user scope change, not a full acceptance pass.** The user no longer
wants country specification or manual video testing. The requested product flow
is periodic broken-URL checks followed by replacement links for user selection.
The test-copy setup and authenticated live acceptance below are withdrawn scope,
not pending requirements. Retain the checklist only as historical reference.

**Partial evidence: the user confirms all three direct links play with picture
and sound in Chrome on both a computer and a physical phone in Malaysia.
Authenticated guest-library acceptance has not run.**

The user confirmed Malaysia as the hotel country and approved a separate test
copy with separate test data. No live-record changes are authorized by this plan.
The test copy has not yet been provisioned.

The user volunteered to test on both a computer and a physical phone in Malaysia
and requested candidate links first. This direct-provider check precedes, and
does not replace, the authenticated guest-library acceptance run.

## Candidate shortlist — not approved replacements

These are category alternatives, not verified matches for specific broken titles.
Read-only checks found no records flagged unavailable in development or production.
Public YouTube oEmbed returned HTTP 200 and the following titles/authors:

| Candidate | Channel | URL | Malaysia desktop / phone |
| --- | --- | --- | --- |
| Fire and Ice (Full Episode), Wild Yellowstone | Nat Geo Animals | https://www.youtube.com/watch?v=UHlfTBs5THI | User-confirmed picture and sound OK, Chrome on both |
| Tracking Yellowstone's Animal Kingdom, Wild Yellowstone MEGA Episode | Nat Geo Animals | https://www.youtube.com/watch?v=5YoGaAKOATw | User-confirmed picture and sound OK, Chrome on both |
| Taylor Swift - Anti-Hero (Official Music Video) | Taylor Swift | https://www.youtube.com/watch?v=b1kbLwvqugk | User-confirmed picture and sound OK, Chrome on both |

The user's exact result was: “all video tested ok”, in response to instructions
to test advancing playback and audio on a computer and physical phone in Malaysia.
This is user-reported direct-provider evidence, not agent-observed playback.
In a follow-up, the user explicitly answered “Yes, all three on both” to whether
picture and sound worked on computer and phone, and identified the browser as
“chrome”. Browser/device versions, phone OS/model, test time, network and
restriction details were not supplied. No restrictions were reported;
that does not establish that every device/network combination is unrestricted.

Metadata confirms title/channel only, not playback, regional availability,
content suitability or permission for hotel exhibition. No candidates have been
saved to any library and no test records have been created.

The existing fixture server is not a live acceptance environment: its provider
responses and video IDs are synthetic. Do not use its results as playback evidence.

## Historical prerequisites (not required under revised scope)

- Identify approved replacement video URLs.
- Confirm an in-country tester with a desktop browser and a physical phone.
- Record browser/OS versions and phone model; use Safari on physical iOS if iOS
  is in scope. Mobile Chromium emulation is not a substitute.
- Provision an independently isolated test data store and application session
  store. Verify isolation before starting the app or creating accounts.
- Use disposable manager, owner hotel, shared-recipient hotel and room accounts.
  Do not copy real guest data, PMS connections or production credentials.
- Keep test access authenticated; share credentials privately, never in reports.
- Use real provider requests and real external player pages, not interception.

## Historical run checklist (not executed)

For every approved replacement, on both desktop and physical mobile:

1. Connect from Malaysia, preferably hotel Wi-Fi. Record the network type and
   country, without recording the public IP. Note any VPN/proxy.
2. Sign in as the temporary manager and explicitly save the approved replacement.
3. Reload the owner, shared-recipient and room guest libraries in separate
   authenticated sessions; verify each sees the saved replacement.
4. Open the player through each guest library and record the final provider URL.
5. Press Play, unmute and confirm sound is audible. Observe at least 30 seconds
   of advancing content, not just an advertisement, spinner or preview.
6. Record starting and ending playback times, audio result, and exact restriction
   messages. Note provider sign-in, age restrictions and consent prompts.
7. A blocked, unavailable or inconclusive result is not a pass. If hotel Wi-Fi
   fails, optionally compare Malaysian mobile data and record both separately.

## Evidence

Use one row per replacement, guest role, device/browser and network combination.
Do not include passwords, guest identities or session cookies.

| Time (MYT, UTC+8) | Video URL | Guest role | Device / OS / browser | Country / network | Playback start → end | Audio heard | Restriction / sign-in message | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |

Empty evidence means **not tested**, never passed.

## Cleanup

Current result: not applicable. No test accounts or video records were created,
and no hotel library records were modified or deleted.

Maintain a manifest of only the test-created records and their relationships in
the isolated test store. After collecting evidence, remove those records only,
then verify their absence and stop the temporary service. Do not run broad
deletes, delete by guessed IDs, or clean up records in the live hotel database.
Record cleanup outcome separately from playback outcome.
