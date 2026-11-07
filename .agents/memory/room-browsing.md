---
name: Room browsing snapshots
description: Selection reconciliation constraint for future server-paginated room lists
---
Room browsing initially uses client-side pages over a complete hotel snapshot, rather than changing the list API contract.

**Why:** This bounds rendered room controls while preserving existing consumers and allows refreshed snapshots to safely remove deleted rooms from print selections.

**How to apply:** If moving pagination to the server, do not interpret absence from a page as deletion. Keep selected room identities independently and validate selected rooms against the hotel before generating print sheets. Never share an occupancy snapshot between requests or hotels.
