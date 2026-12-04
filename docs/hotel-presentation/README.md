# StreamDeck Mobile — hotel presentation

> **Historical three-minute presentation.** For all new hotel-film production, use the [authoritative 4:30 handoff](../hotel-film-handoff/README.md). This folder's runtime, storyboard, narration, captions and creator packs are superseded; the existing video remains a historical deliverable, not the new master.

## Downloadable deliverables

- [Finished English video](streamdeck-hotel-presentation-720p.mp4) — 3:00, 1280 × 720, 16:9, H.264/AAC, approximately 3.8 MB.
- [Creator pack PDF](creator-pack.pdf) — voiceover script, twelve timed scenes, visual directions, reusable generation prompts and production brief.
- [Reusable plain-text creator pack](creator-pack.txt) — copy into an animation tool or share with an editor.
- [English captions](english-captions.srt) — 56 timed caption cues.
- [Self-contained creator pack HTML](creator-pack.html) — readable offline in a browser.

## Play during a hotel visit

Download the MP4 before the meeting and open it in a compatible player such as VLC, QuickTime or a modern browser. The film requires no network connection during playback. Confirm the room display and speakers are selected.

English captions are already visible in the picture. An optional subtitle track is also included; **leave selectable subtitles off** to avoid displaying captions twice.

The film uses synthetic English narration and animated conceptual illustrations, not recordings of actual guest screens. The narration does not contain real guest data, unverified prices, promised savings, content-rights assurances or a claim to replace essential telephony.

## Sources and reproducibility

- [Approved scene source](scenes.json)
- [Readable script and storyboard](script-and-storyboard.md)
- [Reusable creator brief](creator-brief.md)
- [Voice provenance and re-render instructions](production-notes.md)
- Renderer: `scripts/render-hotel-presentation.py`
- Packager: `scripts/package-hotel-presentation.mjs`

## Checks performed

- Complete audio/video decoding passed with FFmpeg.
- Video and audio are both 180 seconds, with 4500 video frames at 25 fps.
- All twelve scenes were visually inspected; captions are limited to two lines of at most 42 characters.
- All 56 caption cues cover the complete approved narration, with no dropped words.
- Measured audio: approximately −16.6 LUFS integrated, −3.8 dBTP true peak; no clipping.
- Chromium opened the actual MP4, sought to opening/comparison/closing scenes and reached the end without a media error. This automated playback check ran muted at 16× speed; it is not a human listening session.
- The application still starts cleanly, its public sign-in page renders, and `npm run check` passed.

Evidence: [media verification](verification.json), [browser playback](browser-playback.json).

No human listening session or physical hotel projector/speaker test was performed. No public upload or deployment was made.
