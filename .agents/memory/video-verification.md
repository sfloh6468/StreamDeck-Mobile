---
name: Video verification limits
description: Why video recovery must distinguish provider uncertainty from removal.
---
Treat metadata checks as evidence, not a guarantee of playback. Preserve known availability when an existing URL cannot be checked; a different unverified URL should not inherit the old URL's healthy status. Require manager approval before substituting content.

**Why:** During recovery investigation, the six reported broken links produced mixed unavailable and access-restriction responses. Collapsing them into one broken count misled the user. Search results can also be unrelated to the curated content.

**How to apply:** Keep uncertainty explicit in checks, summaries, and replacement actions. Do not promise browser or regional playback based only on successful metadata retrieval.

Keep deterministic browser regressions separate from live regional acceptance.

**Why:** A local browser with fixture metadata can prove login, explicit approval and guest navigation, but cannot establish playback rights in a hotel's country or behavior on physical guest devices.

**How to apply:** Report those checks separately; require target-country/device evidence before calling regional playback verified.

The hotel is in Malaysia.

**Why:** The user explicitly identified Malaysia as the hotel's country.

**How to apply:** This is context, not a requirement to ask for country or run regional acceptance.

StreamDeck Mobile should periodically check for broken YouTube URLs and give replacement links for the user to select. Do not require country selection or manual playback tests.

**Why:** The user explicitly replaced the regional playback-testing scope with this workflow after testing the sample links.

**How to apply:** Do not resume the previously proposed test-copy or regional acceptance work unless requested anew. Preserve explicit manager selection/save and uncertainty in provider checks; never claim that URL checks guarantee playback.

Guests should play videos inside StreamDeck Mobile instead of being redirected to YouTube.

**Why:** The user explicitly requested embedded playback.

**How to apply:** Keep in-app playback as the default. Do not bypass provider embedding restrictions or silently redirect; retain an explicit fallback choice when playback is blocked.
