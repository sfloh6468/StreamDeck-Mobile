# StreamDeck Mobile

StreamDeck Mobile is a hotel guest entertainment application. Hotels curate video libraries by language and category, and guests sign in to browse and watch available content.

## Main capabilities

- Hotel-specific video libraries, with sharing between accounts.
- Supervisor and manager portals for account and content management.
- Guest access codes and Oracle Opera PMS integration through FIAS or Opera Cloud.
- Configurable hotel landing pages and service links.
- Video availability checks, broken-video alerts, bulk retries, and manager-approved replacement suggestions.
- In-app YouTube and Dailymotion playback, introduced in v1.2.
- Configurable WhatsApp service links with a guest-name and room-number message preview.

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
| v1.3 | TV Casting button label, database-backed access/deletion tests, deletion cleanup fixes, and release documentation | [v1.3 release notes](docs/releases/v1.3.md) |
| v1.2 | Embedded playback, more reliable availability checks, API-based replacement search, and browser regression coverage | [v1.2 release notes](docs/releases/v1.2.md) |
| v1.1 | Hotel video-management baseline, PMS integrations, broken-video alerts, and bulk retry | [v1.1 release notes](docs/releases/v1.1.md) |

### v1.3 highlights

- Renamed the YouTube external player link from **Open on YouTube** to **TV Casting**, with a tooltip explaining that it opens YouTube.
- Added disposable PostgreSQL tests for shared-library access, signed-in hotel authorization, and account/video deletion.
- Improved related-record cleanup using transactions when deleting accounts or videos.

These changes are included in v1.3, not in the v1.2 tag. A GitHub release does not indicate which version is currently deployed.

The proposed shared hotel QR login with manually issued room passwords or PMS-controlled stays is not listed as a completed release feature.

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

- [v1.3](docs/releases/v1.3.md)
- [v1.1](docs/releases/v1.1.md)
- [v1.2](docs/releases/v1.2.md)
- [Template for future release notes](docs/releases/TEMPLATE.md)

The version-specific files can be used as the description of GitHub Releases associated with the existing tags. Adding these files to the current branch does not insert them into older tagged snapshots.

Updating documentation does **not** create or move tags, push changes to GitHub, publish the app, or restore a database. Keep existing release tags unchanged to preserve known restore points. Restoring tagged source code also requires compatible configuration and database state.
