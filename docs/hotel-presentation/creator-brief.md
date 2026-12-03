# StreamDeck Mobile — reusable video creator brief

## Purpose and delivery

Create a standalone English sales presentation for hotel owners, general managers and operations decision-makers. Target **3:00**, **1280 × 720**, **16:9**, **25 fps**. Export an offline-playable H.264 MP4 with AAC stereo audio, embedded English captions and a separate SRT. Supply the voiceover script, timed storyboard, and editable source.

The approved story and scene prompts are in `scenes.json`. Each of its twelve scenes occupies fifteen seconds. The narration is the full script, not a paraphrase. Use a clear, warm, unhurried English narrator; pronounce StreamDeck as “Stream Deck,” QR as “Q R,” IP PBX as individual letters, and FIAS as “fee-ass” or clearly enunciated letters. Avoid dramatic sales delivery. If the voice runs long, adjust pauses and pacing conservatively; never cut factual qualifications.

## Reusable master prompt

> Produce a premium hospitality motion-graphics presentation called “StreamDeck Mobile — A clearer guest experience.” Audience: hotel decision-makers in an in-person meeting. Use the attached approved scene script verbatim. Create twelve fifteen-second scenes with restrained animation, smooth staggered entrances, softly moving violet light, and a consistent dark-plum background. Use the supplied purple app logo. Palette: near-black plum #100D1C, violet #A78BFA, teal #79E2CD, warm white #F7F5FC, muted lavender #B8B1CC. Use generous spacing and high-contrast sans-serif typography. Keep all important information inside a 60-pixel safe area. Show readable, short headlines and no more than three supporting cards at once. Use vector-style conceptual diagrams and interface illustrations, explicitly labelled as illustrations rather than recordings of the app. Add all words in editing so spelling stays exact. Narrate in clear English. Burn in no more than two caption lines, approximately 42 characters per line, with a dark backing and sentence-level or short-phrase synchronization. Support captions with a separate SRT. No stock-film posters, copied media, invented customers, testimonials, working QR codes, customer data, prices, savings figures, legal endorsements, or guaranteed compatibility. Maintain all approved qualifications about calling, rights, Wi-Fi, provider playback and integration setup. End with “Book a live hotel demo. Then scope a pilot for your property.” Do not invent contact details.

## Animation and transitions

- Each scene: 0–1 seconds, chapter label and headline enter; 1–3 seconds, supporting cards appear in sequence; 3–13.8 seconds, restrained diagram motion or emphasis; 13.8–15 seconds, subtle transition and readable hold.
- The per-scene `prompt` fields describe optional **six-second inserts**, not entire fifteen-second scenes. Extend with edited holds, vector overlays and subtle camera motion. Do not loop visibly or stretch moving footage to fill three minutes.
- The `visual` fields direct the complete scene. Cut or softly fade between scenes. Never transition through black while narration continues.
- Keep narration foremost. If music is added, use a licensed or original instrumental bed, approximately 20 dB below speech, with no vocals. Music is optional; clarity is not.
- Keep captions below graphics, with no caption overlapping card text, chapter labels or disclaimers.
- Preserve a brief readable closing hold.

## Brand assets

Use `client/public/app-logo.png`. It is the supplied purple play-screen mark. `client/public/bg-texture.png` was reviewed: its photographic pattern is busy, so use a clean dark-plum background for presentation legibility rather than enlarging the texture across the frame.

## Claims guardrails

1. Position the product as an **economical approach**, not verified lower pricing. No quoted price, percentage saving, ROI, payback or claim to eliminate all hardware.
2. IP PBX supports calling; this app offers visual discovery, guest access and curated entertainment. Neither is universally “better.” Explicitly retain required telephony, emergency calling and life-safety systems.
3. Compare with a **basic** Wi-Fi welcome page only. More advanced captive portals can offer overlapping features. This app does not provide the Wi-Fi network or replace a captive portal.
4. Publicly accessible videos are not automatically licensed for hotel use. The app organizes links, not rights. No promise of free premium movies, universal legality, advertising-free playback or unrestricted commercial exhibition.
5. YouTube/Dailymotion embedding can be restricted. Availability checks are advisory. Casting is device-, TV-, network- and provider-dependent, not automatic pairing.
6. WhatsApp requires configured recipient links and guest action to send. No automatic dispatch, guaranteed response, delivery tracking, ticketing or built-in order fulfilment.
7. Opera FIAS / Opera Cloud options exist, but depend on configuration, compatibility and successful connectivity. No claim of certification, endorsement, universal PMS support or guaranteed instant checkout updates.
8. Room QR identifies hotel and room. Guest name and stay password still authenticate; scanning alone does not grant access. Staff-issued expiry remains necessary where reliable departure timestamps are absent.
9. A pilot and success review are recommended sales next steps, not claims of built-in analytics.

## Evidence reviewed

Product evidence is repository source, not a claim about which version is deployed at a customer's hotel:

| Narrative | Evidence |
| --- | --- |
| Room QR, stay credentials, expiry, checkout | `README.md`, room-access routes and modules under `server/` |
| Language/category browsing and service buttons | `client/src/pages/Home.tsx` |
| WhatsApp preview and guest send action | `README.md`, guest-contact and WhatsApp components |
| Manager/supervisor library and settings | `client/src/pages/Manager.tsx`, `client/src/pages/Supervisor.tsx`, `server/routes.ts` |
| Supported providers and advisory availability checks | `client/src/shared/video-player.ts`, `server/video-probe.ts`, `README.md` |
| Opera connection options and limitations | `server/pms/manager.ts`, `server/pms/opera-cloud.ts`, `README.md` |

No verified pricing sheet, content licence, hotel savings study or deployment-specific certification was supplied. Therefore none is asserted.

## Acceptance checklist

- All twelve scenes present, approximately three minutes total.
- Narration complete, audible, unclipped, without mid-sentence scene cuts.
- Captions match spoken words, are readable at 720p, stay within safe areas and remain on screen long enough to read.
- All three comparisons and the telephony/emergency boundary are both spoken and visible.
- Interface illustrations identified; no representation that a conceptual screen is the exact app UI.
- Final MP4 decodes fully; H.264 video, yuv420p pixels, AAC audio, fast-start metadata.
- Inspect frames from all scenes; check beginning, transitions and ending. Check speech timing and audio peaks.
- Deliver privately as downloadable assets. Do not publish or upload publicly.
