# Manager video health emails

Scheduled checks (every three days, and 30 seconds after server startup) create
one digest per active manager when a video changes from available to unavailable.
Already-unavailable and unknown results do not generate mail. Manual checks do
not send mail. A recovery followed by another outage can generate a new digest.

Managers currently manage **all** hotel libraries; there is no per-hotel manager
assignment in this product. Digests follow that existing permission model and
group owned and shared videos by affected active parent hotel, without duplicate
entries for guest sub-accounts. No guest contact details are used.

In Manager, save a manager email under **Video health emails**. Uncheck the email
option to opt out; removing the address also stops delivery. Either action cancels
pending digests for that account. Inactive/non-manager accounts cannot configure
these settings or receive digests. Each manager configures only their own account.

## Sender setup

No live delivery is enabled merely by connecting Resend. The Manager UI reports
whether the sender configuration is enabled; this is not an inbox-delivery check.

The sender supports the Replit Resend connector and the direct HTTPS API:

- Recommended: connect Resend and set `VIDEO_HEALTH_EMAIL_TRANSPORT=connector`.
  The connectors SDK handles authentication without copying the provider key.
- Legacy/direct: store `RESEND_API_KEY` in Replit Secrets and leave the transport
  unset or set it to `direct`. Unknown transport values disable delivery.
- Set `VIDEO_HEALTH_EMAIL_FROM` to a bare email address on a verified Resend
  sending domain (no display-name wrapper).
- Manager links use the same validated `PUBLISHED_ORIGIN` as room links. Production
  builds embed it; do not use a preview hostname as an email destination.

Before setting the transport and sender, verify the sending domain in Resend and
test delivery to an explicitly authorized inbox. Enabling both settings allows
the worker to send pending digests to opted-in managers, not only new digests.

Do not copy keys into source or logs. Until a transport and valid from-address are
configured, eligible digests remain queued rather than being reported as sent.
The worker retries queued mail hourly and after each scheduled health check.
An accepted response with a provider message ID is required to mark mail sent;
provider failures leave the digest queued and do not undo video health changes.

Delivery uses a database lock and a stable Resend idempotency key per digest.
Resend's idempotency window is limited (24 hours): an ambiguous provider acceptance
followed by a database outage longer than that window can result in a duplicate.
This is not an exactly-once delivery guarantee. Pending digests are historical
check results and can include videos repaired before delayed delivery.

## Schema rollout and testing

Apply `npm run db:push` before starting servers with this code; the existing
post-merge script already does this. `migrations/0001_video_health_emails.sql` is an
additive SQL alternative for the new fields/table, not a replacement for other
outstanding schema changes.

`npm run test:storage` exercises real routes, scheduled transitions, durable
digests, retries and recipient filtering on a disposable PostgreSQL cluster.
Provider responses are fixtures, so this does not prove actual inbox delivery.
Live delivery requires sender setup and a controlled test to an authorized inbox.
