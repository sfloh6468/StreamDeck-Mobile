# StreamDeck Mobile — Google Flow production guide

> **Superseded historical guide.** Room/bed references, timing, prompts and source narration below are not current instructions. Use the [authoritative 4:30 production handoff](hotel-film-handoff/README.md). Do not mix this older 26-shot plan into that master.

## Production brief

**Working title:** A better stay, within reach.  
**Master duration:** 4 minutes 30 seconds, including a three-second closing card.  
**Audience:** Hotel owners, general managers, operations and IT decision-makers.  
**Output:** English, 16:9, 1920×1080 target, MP4 with English captions.  
**Treatment:** Lifelike illustrative family journey + actual software screen captures + restrained comparison graphics. This package is a production brief, not a rendered replacement video.

### The story

A husband, wife and son arrive at a hotel. Reception prepares access for their stay and manually shares a pass through WhatsApp with consent. In the room, the husband scans the room QR, signs in using his guest name and stay-specific password, views the three hotel landing slides, and arrives at the branded language-and-services portal. He explores the movie library and, using a supported YouTube handoff and compatible setup, connects playback to the room TV so the family can watch together. He also sends a housekeeping request. We briefly show management, explain the three comparisons, and end with a short website invitation.

The service request and delivery are an illustrative scenario, not a response-time guarantee. The family is fictional, not a testimonial. The screenshots use fictional data and original sample title artwork, not actual licensed film inventory. No live guest, hotel or account data was accessed for the captures.

## How to use the package

1. Read this guide and the timed shot list before generating scenes.
2. Open the illustrated HTML guide or PDF and match each screen ID to its PNG.
3. Create and approve a family-and-location reference image set first. Reuse those references in every applicable Flow scene. Do not rely on names alone to preserve faces.
4. Generate the human hotel scenes in short clips. Each shot's duration is an **editing allocation**, not a promise of a single generation of that length. Split longer allocations into two or three short shots and assemble them.
5. Use the PNGs as exact appearance references; use real screen recordings for scrolling, typing, navigation and software demonstrations. A still photo cannot document a working interaction.
6. Composite the exact app footage onto phone screens in editing. Do not let the video model redraw words, passwords, QR patterns, movie posters or buttons.
7. Record a real, supported phone-to-TV demonstration before showing successful casting. If unavailable, explicitly label that section “Illustrative compatible setup”; never use generated footage as proof of interoperability.
8. Add professionally reviewed narration, captions, music, comparison cards, website text and the actual QR in editing.
9. Review the rights, compatibility, privacy and export checklists below before presenting.

## Character and location continuity

- **Alex:** fictional husband, approximately late 30s, short black hair, no glasses, navy overshirt over a light shirt, beige trousers, black smartphone with a plain case. Use one approved face reference throughout.
- **Maya:** fictional wife, approximately late 30s, shoulder-length dark hair, sage-green blouse, dark trousers. Same clothing through the arrival and room sequence.
- **Son:** fictional child, around ten, blue polo and dark trousers. Family-friendly behavior, never unattended or depicted as a hotel employee.
- **Receptionist:** fictional adult in charcoal hospitality uniform. Professional, calm, warm interaction.
- **Hotel:** fictional Harbour Demo Hotel, a contemporary Malaysian-style city hotel with warm oak, cream stone and subtle brass finishes. Use an approved real customer's branding only with permission.
- **Room:** number 1213, king bed plus family seating, smart TV on the opposite wall, QR plaque near the desk, soft daylight from camera left. Reuse one room reference.
- **Phone continuity:** same black phone, portrait orientation, neutral blank tracked screen for AI-generated hand shots. Composite real app pixels afterwards.
- **TV continuity:** same television and furniture layout. Never show one model in the pairing close-up and another in the family wide shot.
- **Room privacy:** don't display real Wi-Fi passwords, room-pairing codes, guest identifiers, private numbers or usable guest credentials.

## Global Flow prompt

Use the approved character/location reference images as ingredients where the selected Flow model and mode support them:

> Photorealistic premium hospitality commercial in a contemporary Malaysian city hotel. Follow the attached approved family, receptionist and hotel references exactly: same faces, clothing, phone, room furniture and daylight direction. Natural adult behavior and family interaction, understated expressions, realistic skin texture, physically plausible hands, smooth restrained camera motion, warm professional atmosphere. Landscape 16:9 with generous caption space and restrained violet brand accents. No dialogue or narration in the generated clip; room ambience only. Phone and television screens remain clean neutral tracking surfaces wherever actual software or licensed footage will be composited later. Add no generated logos, readable interface text, QR patterns, watermarks, film posters or extra buttons. Do not imply the scene is a real customer testimonial. One clearly defined action per short clip.

### Negative direction

Avoid flickering faces, changing family members, extra fingers, deformed phones, reversed UI, unreadable text, floating QR codes, impossible screen reflections, exaggerated staff behavior, crowds obstructing the phone, flashing transitions, unlicensed movie imagery, invented device menus and unexplained instant TV connections. Negative-prompt controls vary by model; incorporate these constraints into ordinary prompt text when a separate control is unavailable.

## Screen-reference catalogue

All numbered PNGs are **actual compiled StreamDeck UI rendered locally with fictional browser-only API fixtures**, not customer-production screenshots. API calls were intercepted inside the capture browser; external providers were blocked. Captures are layout references, not end-to-end backend acceptance evidence.

| ID | File | How to use |
|---|---|---|
| 01 | 01-general-login.png | General browser login; distinguish it from the per-room login used in the main story. |
| 02 | 02-room-login.png | Room 1213 name-and-password login. Main story uses this screen. |
| 03 | 03-credentials-demo.png | Fictional Alex and masked dummy password; never distribute a real pass. |
| 04 | 04-landing-1.png | Actual landing component with original fictional welcome artwork. |
| 05 | 05-landing-2.png | Actual landing component with original fictional dining artwork. |
| 06 | 06-landing-3.png | Actual landing component with original fictional services artwork. |
| 07 | 07-guest-home-mobile.png | Mobile hotel logo/header, language cards and service buttons. |
| 08 | 08-housekeeping-contact.png | Actual guest-detail confirmation before WhatsApp handoff. |
| 09 | 09-whatsapp-handoff.png | Actual prepared handoff link; does not show a sent or delivered message. |
| 10 | 10-category-selection.png | Categories after selecting English. |
| 11 | 11-movie-library.png | Fictional documentary title cards; replace only with cleared film artwork. |
| 12 | 12-movie-search.png | Search narrowing the sample library. |
| 13 | 13-player-tv-casting.png | Actual player dialog and TV Casting link. Provider iframe was blocked during capture, so its error/blank area MUST NOT appear as successful playback. Use the link crop or replace the full frame with an authorized real recording. |
| 14 | 14-guest-home-desktop.png | Desktop guest portal for overview or side-by-side comparison. |
| 15 | 15-manager-portal.png | Manager hotel-selection screen with fictional hotel. |
| 16 | 16-manager-library.png | Manager library with fictional titles. |
| 17 | 17-manager-add-video.png | Actual add-video form; don't imply adding a URL clears its rights. |

### Additional captures needed before final video

- Customer-approved landing artwork, logo and slogan; current demo art is deliberately fictional.
- Guest WhatsApp pass message on an actual demonstration phone, with manual sharing clearly shown. This is not an automatic-send feature demonstration.
- Authorized video playing successfully within StreamDeck.
- Actual YouTube handoff, available Cast or TV-code pairing controls, and correct room-TV selection in the intended supported hotel setup.
- Actual WhatsApp draft and guest Send action on an approved demonstration device, without contacting a real department.
- Room access-pass creation/expiry and QR printing; supervisor branding/service-destination settings, if shown as working management demonstrations.
- TV unpair/sign-out process if the video describes it; currently an operational requirement, not a verified StreamDeck automatic function.

Do not silently invent missing software screenshots. Record them in a separate test hotel using approved demonstration accounts; never disable live authentication for filming.

## Audio and editing direction

- Warm, confident English narrator; clear international pronunciation. Say “Stream Deck Mobile,” “I P P B X,” and “Q R code.” Target roughly 125–145 spoken words per minute with pauses.
- Record narration as one performance, then edit by scene. Do not generate a different voice for every clip.
- Light licensed instrumental music, no sung lyrics; duck clearly under speech. Avoid claiming a music or voice license solely because a tool is connected.
- English captions: no more than two lines; high contrast with backing; avoid placing them over app controls. Make text an editing layer, never generated inside footage.
- Phone UI should occupy enough of the 1080p frame to read. Use full-screen inserts for detailed steps rather than leaving everything tiny on a phone held at a distance.
- Keep natural room ambience subtle. Use gentle tap sounds and transitions only where actions occur.
- The last website/QR frame lasts exactly three seconds. Start the spoken website invitation in the preceding shot so it is not rushed.
- Main story is non-PMS, name + stay password. Describe PMS only as a separate supported/configured integration path, not a simultaneous second login procedure.

## Approved comparison copy

### A. StreamDeck Mobile and IP PBX

**On-screen:** “Beyond telephone-only guest contact” / “Visual services + entertainment” / “Keep essential calling systems.”

**Reason to choose:** Put everyday hotel-service choices, written WhatsApp requests and entertainment on the guest's existing phone in one branded interface. This is not feature-for-feature PBX replacement, a guaranteed staffing saving, automatic dispatch, emergency calling or call recording. Existing PBX products can also have digital integrations.

### B. StreamDeck Mobile and a basic Wi-Fi landing page

**On-screen:** “Useful beyond Wi-Fi sign-in” / “Movies + service contacts + hotel branding.”

**Reason to choose:** A basic captive portal mainly grants network access; StreamDeck is a guest destination after sign-in. Some advanced captive portals already offer rich services, so compare to a basic page, not all competing systems. StreamDeck is not the hotel's Wi-Fi access controller.

### C. Content-package options and authorization

**On-screen:** “A focused movie offer” / “30 movies” / “Selected titles refreshed every two months.”

**Reason to choose:** A defined, regularly refreshed collection may suit hotels seeking a focused offer instead of a large channel bundle. Compare actual quotations before claiming savings. Unauthorized sources create avoidable rights risk; do not accuse a named competitor.

**Rights gate:** The 30-movie offer and two-month partial refresh are the user's proposed commercial commitment, not an automatically scheduled feature proven by the capture. Advertising “100% legal,” “licensed for every hotel,” or “authorized for hotel viewing” requires documented rights for each title, territory, delivery method, hotel/commercial context and relevant term. Public availability or embedding permission alone is insufficient. Until evidence is approved, use the safe narration supplied in the shot list and the internal note “subject to title and rights confirmation.”

## End card

**Exact text:** “StreamDeck Mobile” / “Visit streamdecksuite.live” / “Scan to explore.”

**QR destination:** https://streamdecksuite.live

Use the supplied generated QR PNG, not a model-generated imitation. The destination is supplied by the user; test its live behavior before final distribution. Keep a quiet margin, high contrast and sufficient size. Three seconds is intentionally brief at the user's request; viewers may pause/replay. Do not use the website QR as the guest room login QR.

## Three alternative openings

1. **Guest-first:** “A memorable stay is built from the moments between check-in and checkout.”
2. **Owner-first:** “What if your guests could find entertainment and reach hotel services from the phone they already carry?”
3. **Operational:** “Your room is ready. Are your digital guest services just as easy to find?”

Use one opening, not all three. The master uses the guest-first approach.

## Research notes and sources

Official Google guidance supports text, images, reference ingredients and frame-led video workflows, with model/mode availability varying. These references inform the production workflow; they are not proof of marketing performance:

- https://support.google.com/flow/answer/16353334?hl=en
- https://support.google.com/flow/answer/16935718?hl=en
- https://blog.google/innovation-and-ai/products/flow-video-tips/

Creative direction is task-specific: demonstrate an understandable guest journey, use readable real UI, show a service outcome, and explain qualified business benefits. No unsupported “viral” or conversion-rate benchmarks are used for this in-person sales presentation.

## Final review checklist

- [ ] All 26 shots total exactly 270 seconds, including three-second ending.
- [ ] Same family, outfits, phone and room throughout.
- [ ] Scan → credentials → three landing slides → branded language/services portal, in that order.
- [ ] Hotel logo and slogan have customer permission.
- [ ] Actual UI footage is used for taps/navigation; sample title counts aren't misrepresented as the supplied 30-film library.
- [ ] Casting shows a tested compatible setup or is explicitly illustrative.
- [ ] “TV Casting” is a YouTube handoff, not proprietary automatic TV discovery.
- [ ] WhatsApp draft requires the guest to send; passwords never enter the message.
- [ ] Receipt/response/delivery isn't shown as a StreamDeck status feature.
- [ ] No emergency-call replacement or blanket competitor claims.
- [ ] Movie-rights evidence, poster permissions, voice, music and AI-output usage terms are approved.
- [ ] No live credentials or guest personal information appears.
- [ ] Narration and captions match; app screens remain readable.
- [ ] Website QR decodes to the exact requested URL; end card is three seconds.
- [ ] Playback checked on the actual presentation laptop and projector, online and offline.
