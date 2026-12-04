# Hotel film handoff — start here

This is the **authoritative 4:30 production handoff**, superseding the earlier three-minute animation package and old Flow 4:30 guide.

## Deliverables

- [Illustrated production brief — PDF](illustrated-brief.pdf)
- [Self-contained offline illustrated brief — HTML](illustrated-brief.html)
- [Editable full brief and timed script — text](editable-script.txt)
- [Narration only](narration-only.txt) / [locked character dialogue](character-dialogue.txt)
- [Screen-insert manifest — CSV](phone-screen-inserts.csv) / [detailed JSON](phone-screen-inserts.json)
- [Frame-exact timeline — CSV](master-timeline.csv) / [detailed JSON](master-timeline.json)
- [Source-media transfer register and hashes](asset-register.json)
- [Verification results and limitations](verification.json)

Master is 6480 frames at 24 fps, including the 72-frame closing card. Room 1212, approved twin-bed room, right Wi-Fi scan before left Entertainment & Intercom scan, then login and three landing slides.

The accepted 12.875-second husband/staff exchange is locked. Reuse its embedded fitted supplied voices and original framing. No new paid generation, final-film render, software modification or live-data work is included.

**Screenshots are still layout references, not working recordings.** Wi-Fi/access composites and the conversation are illustrative. The manifest identifies all missing real recordings; none are silently replaced with generated interfaces.

The document is self-contained, but it does not embed source movies or voice recordings. Supply the A01–A05 clips, V01–V02 voice provenance and referenced source material separately; excluded media folders do not travel with a code merge. This is explicitly a production handoff, not a ready-to-export editing project.

## Maintain the handoff

Edit `production-brief.md` and `master.json`, then run:

```sh
node scripts/package-hotel-film-handoff.mjs
node scripts/verify-hotel-film-handoff.mjs
```

This requires the existing source assets listed in `asset-register.json`, ffmpeg/ffprobe and the project's Playwright/Chromium. It reads local assets and produces documents only. It fails on missing source files, incorrect runtime, broken embedded images or narrator text exceeding its allocation at 140 wpm. Outputs remain in this tracked directory so the handoff survives merging.
