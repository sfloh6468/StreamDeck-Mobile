# Published origin and existing room QR codes

Room QR previews, printed sheets, single-room QR cards, and stay handoff links all
use the same validated origin. The central default in `shared/published-origin.ts`
is the verified current published destination. No configuration change is needed
for existing installations.

To change it without editing UI files, set the non-secret `PUBLISHED_ORIGIN`
environment variable for the **build**, for example `https://guest.your-hotel.com`.
Use the project's environment configuration tooling, not a secret. Rebuild the
client; changing only the environment of an already-built server does not change
its bundled links. Restart development after changing this value, and reload open
staff tabs after the new build is active. Existing tabs retain their old bundle.

Only an HTTPS domain origin (optional trailing slash) is accepted. Credentials,
ports, paths, queries, fragments, IP addresses, local hosts, and Replit preview
domains are rejected. An explicitly empty or invalid setting fails the build or
development startup with a configuration error; it never falls back to the
browser's current host. Validation checks syntax, not domain ownership, DNS, TLS,
or whether the destination actually serves this app. Verify those separately
before using the new origin.

## Migration checklist — printed QRs cannot be rewritten

1. Confirm the new domain serves this same application and database over HTTPS.
2. Keep ownership, DNS, and valid TLS for **every previously printed domain**.
   Either keep those domains serving the app or configure permanent HTTP 308/301
   redirects at their hosting/edge provider to the new domain.
3. Redirect to the fixed new origin while preserving the full encoded path and
   query string. In particular `/stay/<hotelId>/<encodedRoomNumber>` must survive
   unchanged. Never redirect room URLs to the homepage or decode encoded slashes.
   Do not use a user-supplied destination or request Host as the redirect target.
4. Test an actual old printed QR on a phone through the redirect and guest login.
   Include leading-zero and non-ASCII room numbers. Sessions are domain-scoped,
   so a move can require a fresh guest/staff login; do not copy session cookies.
5. Update `PUBLISHED_ORIGIN`, rebuild, and confirm the printed URL, single-room QR,
   batch QR sheet, and guest handoff text all show the new domain.
6. Retain the old domains/redirects as long as their printed cards remain in use.
   If retaining an old domain is impossible, replace every affected printed card
   before retiring it.

This change does not move a domain, install an infrastructure redirect, or modify
room IDs, passwords, or existing room paths. The unchanged default preserves all
currently printed links.
