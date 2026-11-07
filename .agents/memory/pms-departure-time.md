---
name: PMS departure time semantics
description: Avoid guessing timezone or expiry for date-only PMS departures.
---
Only treat a PMS departure as an automatic expiry when it is a timezone-qualified timestamp. Otherwise require the front desk to supply an explicit expiry; do not silently use midnight UTC or infer the hotel's timezone from the server/browser.

**Why:** The existing PMS records originally had no departure field, and feeds may supply a hotel-local calendar date without checkout time. Guessing can terminate access too early or extend it incorrectly.

**How to apply:** Keep the fallback visible in issuance and release documentation. New provider support should establish hotel timezone/checkout policy before accepting date-only departures as deadlines.
