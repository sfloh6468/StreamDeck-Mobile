---
name: Guest access model
description: Per-room QR with guest-name login and stay password, superseding shared QR.
---
The user now wants individual permanent room QR codes supplying room context, with the guest name as login username. They explicitly confirmed keeping a stay-specific password. This replaces the earlier common-hotel-QR and room-number-username proposal.

Previously confirmed manual issuance uses a generated eight-digit numeric password and manager-selected expiry; new guests require new credentials. PMS stay validity remains tied to check-in/out. The new password requirement must not be implemented by treating the guest name as a secret or assuming a PMS password field exists.

**Why:** The user revised the QR/login design and explicitly chose to keep a password.

**How to apply:** QR content selects hotel/room but grants no access; authenticate the current stay and never renew it on scan. Use hotel scope to prevent identical room numbers in different hotels colliding.

For WhatsApp guest-service messages, use guest name and room number, never the login password. The user approved using a separate guest name; if unavailable, collect it before opening WhatsApp. The guest presses Send themselves.

**Why:** The user accepted this safer replacement for originally requested password-to-message substitution.

**How to apply:** PMS names come from guest records; non-PMS generated passwords must never become contact names or enter WhatsApp URLs.
