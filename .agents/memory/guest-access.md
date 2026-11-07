---
name: Guest access model
description: User's revised shared QR and front-desk credential requirements.
---
All guest rooms in a hotel use a common QR code that opens the browser login page, not automatic room login. For non-PMS hotels, the manager uses the room number as login name, selects or enters expiry, and auto-generates an eight-digit random numeric password for check-in handover. New guests receive newly generated credentials after checkout. The user explicitly replaced the last-name login requirement with room number for this non-PMS solution.

For PMS hotels, the user confirmed room number plus guest last name as credentials, with stay validity controlled by PMS during check-in/out; all rooms still use the common hotel QR. Do not apply the manual numeric-password/duration workflow to PMS hotels.

**Why:** The user explicitly replaced the earlier per-room automatic QR login approach with this front-desk-issued model.

**How to apply:** Keep QR content independent of guest credentials; do not infer room identity from the common QR or auto-renew access on scanning it.

For WhatsApp guest-service messages, use guest name and room number, never the login password. The user approved using a separate guest name; if unavailable, collect it before opening WhatsApp. The guest presses Send themselves.

**Why:** The user accepted this safer replacement for originally requested password-to-message substitution.

**How to apply:** PMS names come from guest records; non-PMS generated passwords must never become contact names or enter WhatsApp URLs.
