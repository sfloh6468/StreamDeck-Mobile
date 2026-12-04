---
name: Sound generation limits
description: Runtime constraint for generating ambience and sound effects.
---

Keep sound-effect generation prompts within 450 characters.

**Why:** The generation service rejected a longer hotel-room ambience prompt even though the skill's parameter reference did not list this limit.

**How to apply:** Put the setting, desired sound and essential exclusions into one short prompt before generating further film ambience.
