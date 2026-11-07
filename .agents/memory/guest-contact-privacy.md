---
name: Guest contact privacy
description: Why service messaging uses session-only contact identity rather than account credentials.
---
Keep guest-entered legacy contact details in the authenticated server session, not the shared hotel account or persistent browser storage. Legacy hotel usernames do not prove room identity; ask for missing room/name details. Front-desk-issued room passes are different: the current stay's verified name/room is durable authentication data, not a guest's editable contact field.

**Why:** Multiple occupants share hotel accounts, and credentials must never become WhatsApp message data. PMS logins resolve to a hotel account, so the matched stay identity must remain separately associated with the session.

**How to apply:** Revalidate PMS stay identity before showing contact details; never expose a replacement occupant through a reused room record. Clear manual details on new login/logout and avoid response-body logging of contact/auth endpoints.

When clearing React Query data after authentication changes, retain the mounted auth query and update it; removing it with a whole-cache clear can disconnect its observer and leave a successful login displaying the sign-in page.

**Why:** Browser workflow verification caught this behaviour while implementing session-isolated contact details.
