---
name: Login throttle boundaries
description: Compatibility and source-trust tradeoffs for account password throttling
---
Account password throttling must not prevent valid legacy access-code or PMS
fallback authentication. Preserve normal password-first precedence when the
password budget is available.

**Why:** Staff passwords and guest credentials share one legacy endpoint.
Treating its password limit as a blanket endpoint lockout would let password
guessing deny guest access.

**How to apply:** Skip expensive account verification when blocked, but retain
guest fallback checks. Any separate guest-credential protection needs its own
compatibility decisions rather than silently reusing the staff limit.

Legacy guest fallback budgets are independent by authentication method, and
successful fallback attempts do not reset them. A blocked method must not stop
another allowed method from authenticating; account-password successes retain
priority and do not spend guest fallback budgets.

**Why:** Shared hotel usernames and overlapping room identifiers are legitimate.
A success-based reset would also let one known guest credential erase protection
against guesses of other stays.

**How to apply:** Reserve once before each fallback's entire candidate search,
not once per matching hotel; keep credentials out of limiter keys and document
that shared sources can consume a common fixed-window budget.

Do not copy raw forwarding-header handling from the IP allowlist into security
limits or enable blanket proxy trust.

**Why:** A client-controlled source identifier lets attackers bypass limits.
Using the socket-derived address is conservative but can group visitors behind
one proxy; accurate visitor separation requires a verified proxy boundary.

**How to apply:** Validate the actual hosting proxy chain before changing source
resolution, and test forged headers and direct requests.
