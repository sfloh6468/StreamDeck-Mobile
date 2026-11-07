# StreamDeck Mobile

StreamDeck Mobile is a hotel guest entertainment application. Hotels curate video libraries by language and category, and guests sign in to browse and watch available content.

## Main capabilities

- Hotel-specific video libraries, with sharing between accounts.
- Supervisor and manager portals for account and content management.
- Guest access codes and Oracle Opera PMS integration through FIAS or Opera Cloud.
- Newly generated legacy access codes use ten cryptographically random, unambiguous characters. Previously issued codes still work; generation does not invalidate them.
- Supervisors can open an account's password controls and choose **Sign out all devices**, with confirmation, without changing its password. This affects only that account, not its children or other hotel accounts; it may sign in again immediately.
- Configurable hotel landing pages and service links.
- Video availability checks, broken-video alerts, bulk retries, and manager-approved replacement suggestions.
- In-app YouTube and Dailymotion playback, introduced in v1.2.
- Configurable WhatsApp service links with a guest-name and room-number message preview.
- Permanent per-room QR codes with guest-name login, eight-digit stay passwords and checkout/expiry revocation.

### Set up room QR guest access (v2.1)

1. Sign in as a manager or supervisor and open **Room access**.
2. Select the parent hotel, add its room identifiers, and use **Room QR** to print
   or download a QR for each room. Print from the published site, not the development
   preview. Links use `/stay/{hotelId}/{roomNumber}` so hotels can share room numbers.
3. At check-in choose **Issue pass**, enter the guest name, and select 1, 2 or 3 days,
   or a custom expiry. The browser shows the exact expiry and timezone.
4. Print the credential slip or explicitly share it with the intended guest.
   The eight-digit password is shown once; **Replace pass** generates a new one
   and revokes the old password and sessions. It cannot be retrieved later.
5. The guest scans the room QR and enters the supplied name and password.
   The room is captured from the URL; scanning alone never authenticates or renews access.
6. Use **Check out** for early departure. The QR remains for the next guest.
   **Delete room** removes its room mapping and revokes its access.

PMS hotels use the matched active guest's last name and an application-generated
password handed over by reception. PMS checkout, room/stay changes and usable
departure timestamps control validity. If the PMS provides no timezone-qualified
departure timestamp (including the current FIAS feed), staff must set an explicit
expiry. Date-only values are not silently treated as midnight UTC. PMS updates
depend on successful webhook delivery or polling; an offline PMS cannot notify the app.

Room pass passwords are securely hashed. Verified room/name details fill the
WhatsApp message and cannot be edited by the guest. Staff-issued stay records
retain the current guest identity until checkout/replacement/deletion; this is
separate from the temporary contact fields used by legacy logins.
Legacy root logins and existing service links are preserved.

### Configure WhatsApp hotel services

In the supervisor portal, open a hotel's **Customer Service Button** settings or
**Service Buttons** settings for departments such as Housekeeping and F&B.
Choose **WhatsApp**, enter the department's international phone number (country
code included) or paste an `https://wa.me/` link, then save. Each department can
use a different number. Existing external/WebRTC links stay unchanged until edited.

Guests review their name and room before opening WhatsApp and must press **Send**
there. PMS login supplies the matched guest's last name and room. Legacy/manual
logins ask for these separately rather than treating the account username as a
room or the password as a name. Entered details last only for the signed-in server
session and are cleared by a new login/logout. No password or access code is
included in the message.

This feature requires no WhatsApp API key and makes no automatic sends. Native
app opening depends on the device; the explicit link can also open WhatsApp's web
handoff. Hotel recipient numbers must be configured before use. No schema
migration is required.

Provider restrictions can prevent embedding or playback. Opening YouTube does not automatically pair with a TV; casting depends on the guest device, TV, network, and provider.

## Version history

Release documentation is based on the repository's Git tags, not the version field in `package.json`. These notes document saved code snapshots; they do not establish when a particular site was published.

| Version | Summary | Release notes |
| --- | --- | --- |
| v2.1 | Room QR guest login, stay-specific passwords, PMS-linked revocation, and WhatsApp guest services | [v2.1 release notes](docs/releases/v2.1.md) |
| v1.3 | TV Casting button label, database-backed access/deletion tests, deletion cleanup fixes, and release documentation | [v1.3 release notes](docs/releases/v1.3.md) |
| v1.2 | Embedded playback, more reliable availability checks, API-based replacement search, and browser regression coverage | [v1.2 release notes](docs/releases/v1.2.md) |
| v1.1 | Hotel video-management baseline, PMS integrations, broken-video alerts, and bulk retry | [v1.1 release notes](docs/releases/v1.1.md) |

### v1.3 highlights

- Renamed the YouTube external player link from **Open on YouTube** to **TV Casting**, with a tooltip explaining that it opens YouTube.
- Added disposable PostgreSQL tests for shared-library access, signed-in hotel authorization, and account/video deletion.
- Improved related-record cleanup using transactions when deleting accounts or videos.

These changes are included in v1.3, not in the v1.2 tag. A GitHub release does not indicate which version is currently deployed.

v2.1 implements the revised **per-room QR** approach, rather than the earlier
common-hotel-QR proposal. No v2.0 tag was created; the version number v2.1 was requested.

## Development

The application uses React, TypeScript, Vite, Express, and PostgreSQL with Drizzle.

```sh
npm install
npm run dev
```

Configure the required database and session settings securely before starting the app. Never put credentials in this README, release notes, or Git.

Useful commands for the current branch:

| Command | Purpose |
| --- | --- |
| `npm run check` | TypeScript checking |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run test:browser` | Build and run browser regression tests |
| `npm run test:storage` | Run database integration tests |

Read the [browser test instructions](tests/browser/README.md) and [database test instructions](tests/integration/README.md) for prerequisites and isolation requirements. Commands and test coverage can differ in older tags.

YouTube replacement search in v1.2 requires a server-side `YOUTUBE_API_KEY` with YouTube Data API v3 enabled. Configure its value through secure environment settings, never client code or source control.

## Release documentation

- [v2.1](docs/releases/v2.1.md)
- [v1.3](docs/releases/v1.3.md)
- [v1.1](docs/releases/v1.1.md)
- [v1.2](docs/releases/v1.2.md)
- [Template for future release notes](docs/releases/TEMPLATE.md)

The version-specific files can be used as the description of GitHub Releases associated with the existing tags. Adding these files to the current branch does not insert them into older tagged snapshots.

### Room guest-name matching

Room sign-in compares names using Unicode NFKC normalization, trimming outer
whitespace, collapsing internal whitespace to one space, and lowercasing.
Punctuation and accents are not stripped; the stored display name is retained
for the guest's service messages. Names are matched only within the scanned
hotel and room, never globally. Room identifiers retain case and leading zeroes.

PMS room passes fail closed when more than one active occupant is reported for
the room, or the same reservation is active in another room at that hotel.
Reception must resolve conflicting PMS occupancy before issuing a usable pass.
This protects against room-move updates arriving before the old-room checkout.

### Room access schema rollout

This release adds `hotel_rooms`, `room_login_limits`, and a nullable
`pms_guests.check_out_date` field. Apply the Drizzle schema to development with
`npm run db:push`; Replit's managed production schema is applied through Publish.
No startup/deployment-build migration hook is added. Review the schema changes
when republishing, and do not choose to overwrite production data with development data.
A Git tag restores code, not database contents, secrets, room passes, or a running deployment.

Updating documentation does **not** create or move tags, push changes to GitHub, publish the app, or restore a database. Keep existing release tags unchanged to preserve known restore points. Restoring tagged source code also requires compatible configuration and database state.
