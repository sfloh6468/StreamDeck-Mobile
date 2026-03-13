# replit.md

## Overview

StreamDeck Mobile is a multi-hotel YouTube video library platform designed for hotel in-room entertainment. Hotel guests scan a QR code in their room, log in, and browse curated YouTube videos organized by language and category, then cast videos to the room's Google TV. The app features a dark cinematic theme with smooth animations optimized for large-screen/TV navigation.

A supervisor account manages hotel accounts. Each hotel has its own isolated video library and login credentials.

## User Preferences

Preferred communication style: Simple, everyday language.
Copyright: "Copyright (c) 2008-2018 BREITKOM Network Sdn Bhd, All Rights Reserved"

## System Architecture

### Frontend
- **Framework**: React 18 with TypeScript, bundled by Vite
- **State Management**: TanStack React Query for server state (fetch, cache, mutations)
- **UI Components**: shadcn/ui (new-york style) built on Radix UI primitives with Tailwind CSS
- **Animations**: Framer Motion for TV-style scaling/focus transitions
- **Forms**: React Hook Form with Zod validation via @hookform/resolvers
- **Styling**: Tailwind CSS with CSS variables for theming, dark mode by default. Custom fonts: Outfit (body), Space Grotesk (headings)
- **Path aliases**: `@/` maps to `client/src/`, `@shared/` maps to `shared/`
- **Auth flow**: App.tsx checks auth state → shows Login page if not authenticated → routes to Supervisor dashboard or Hotel video library based on user role

### Backend
- **Framework**: Express 5 on Node.js with TypeScript (run via tsx)
- **API Pattern**: RESTful JSON API under `/api/` prefix
- **Session**: express-session with memorystore for session management
- **Endpoints**:
  - `POST /api/auth/login` — authenticate user (checks password, then access codes, then PMS room+name)
  - `POST /api/auth/logout` — end session
  - `GET /api/auth/me` — get current authenticated user
  - `GET /api/users` — supervisor only: list all accounts (includes parentUserId)
  - `POST /api/users` — supervisor only: create manager or hotel account
  - `POST /api/users/:id/sub-account` — supervisor/manager: create guest sub-account (shared library)
  - `PATCH /api/users/:id` — supervisor only: edit account details (username, hotelName; cascades to sub-accounts)
  - `DELETE /api/users/:id` — supervisor only: delete account (cascades to sub-accounts and videos)
  - `PATCH /api/users/:id/password` — supervisor: change user password
  - `PATCH /api/users/:id/logo` — supervisor: update hotel logo (base64 data URL)
  - `PATCH /api/users/:id/toggle-active` — supervisor/manager: activate/deactivate user
  - `GET /api/hotel-users` — manager only: list hotel guest accounts
  - `GET /api/videos/user/:userId` — manager: get videos for hotel user (resolves to parent library)
  - `POST /api/videos/user/:userId` — manager: add video for hotel user (resolves to parent library)
  - `PATCH /api/videos/manage/:id` — manager: update video details (title, url, language, category, description, imageUrl)
  - `DELETE /api/videos/manage/:id` — manager: delete video
  - `GET /api/videos/:videoId/shares` — manager/supervisor: get shares for a video
  - `PUT /api/videos/:videoId/shares` — manager/supervisor: bulk update shares with {userIds: number[]}
  - `GET /api/videos` — hotel guest: get videos (sub-accounts see parent's library, includes shared videos)
  - `GET /api/ip-check` — public: check if client IP is allowed (returns {allowed, ip})
  - `GET /api/allowed-ips` — supervisor only: list whitelisted IPs
  - `POST /api/allowed-ips` — supervisor only: add IP {ip, label}
  - `DELETE /api/allowed-ips/:id` — supervisor only: remove IP
  - `PATCH /api/users/:id/landing-page` — supervisor only: update landing page settings {landingPageEnabled, landingImage1, landingImage2, landingImage3}
  - `PATCH /api/users/:id/webrtc` — supervisor only: update WebRTC customer service button {webrtcButtonImage, webrtcUrl}
  - `GET /api/access-codes/:userId` — manager/supervisor: list access codes for user
  - `POST /api/access-codes/:userId/generate` — manager/supervisor: generate codes {count, durationDays}
  - `DELETE /api/access-codes/user/:userId` — manager/supervisor: delete all codes for user
  - `DELETE /api/access-codes/:id` — manager/supervisor: delete single code
  - `GET /api/service-buttons/:userId` — get service buttons for a user (sub-accounts resolve to parent)
  - `POST /api/service-buttons/:userId` — supervisor only: create service button {label, buttonImage, buttonUrl, sortOrder}
  - `PATCH /api/service-buttons/:id` — supervisor only: update service button
  - `DELETE /api/service-buttons/:id` — supervisor only: delete service button
  - `PATCH /api/users/:id/pms` — supervisor only: update PMS settings {pmsEnabled, pmsHost, pmsPort}
  - `GET /api/pms-guests/:userId` — supervisor/manager: list active PMS guests for a hotel
  - `POST /api/pms/reconnect/:userId` — supervisor only: force reconnect FIAS connection
  - `GET /api/pms/status/:userId` — supervisor only: get FIAS connection status

### Data Layer
- **Database**: PostgreSQL (required via `DATABASE_URL` environment variable)
- **ORM**: Drizzle ORM with `drizzle-zod` for schema-to-validation integration
- **Schema location**: `shared/schema.ts`
  - `users` table: id, username, password, role (supervisor/manager/hotel), hotelName, isActive, parentUserId, createdAt, landingPageEnabled, landingImage1, landingImage2, landingImage3, webrtcButtonImage, webrtcUrl, pmsEnabled, pmsHost, pmsPort
  - `videos` table: id, userId, youtubeUrl, title, description, imageUrl, language, category, createdAt
  - `video_shares` table: id, videoId, userId, createdAt (unique constraint on videoId+userId)
  - `allowed_ips` table: id, ip, label, createdAt (IP whitelist for access control)
  - `guest_access_codes` table: id, code, userId, durationDays, status, activatedAt, expiresAt, createdAt (4-char alphanumeric codes)
  - `service_buttons` table: id, userId, label, buttonImage (text), buttonUrl (text), sortOrder (integer), createdAt
  - `pms_guests` table: id, userId, roomNumber, guestLastName, guestFirstName, reservationId, checkInDate, isActive, createdAt
- **Default supervisor**: username "Superuser", password stored in SUPERVISOR_PASSWORD secret (seeded on first run)
- **Shared Library**: Sub-accounts (parentUserId set) share the parent account's video library. Username is NOT unique — multiple hotel guests can have the same username with different passwords.

### Security Features
- **IP Whitelist**: Supervisor can whitelist IPs. Empty list allows all. Supervisor is always exempt from IP restrictions.
- **Concurrent Session Limits**: Hotel guest accounts limited to 5 active sessions. Supervisor/manager unlimited. Tracked via in-memory Map.
- **Guest Access Codes**: 4-char alphanumeric codes with 1/2/3 day validity. Up to 500 per batch. Auto-activate on first use.

### Landing Page
- Optional per hotel account. Up to 3 advertisement images (base64, max 5MB each).
- Shows fullscreen slideshow for 15 seconds total (5 seconds per image rotation) after login, before video library.
- Sub-accounts inherit parent's landing page settings. Can be skipped by user.

### Service Buttons
- Configurable per hotel account by Supervisor. Displayed on the guest's Select Language page only (not on category or video pages).
- Customer care (WebRTC) button also appears on Select Language page alongside service buttons.
- Each button has: label, image (base64), URL (opens in new tab), sort order.
- Sub-accounts inherit parent account's service buttons.
- Supervisor manages via LayoutGrid icon in hotel user card.

### PMS Integration (Oracle Opera via FIAS)
- **Protocol**: FIAS (Fidelio Interface Application Specification) over TCP socket
- **Architecture**: StreamDeck server connects to Opera's IFC server on hotel LAN (no cloud API needed)
- **Module files**: `server/pms/fias.ts` (TCP client + message parser), `server/pms/manager.ts` (connection lifecycle)
- **Message types**: GI (Guest In), GO (Guest Out), GC (Guest Change), LA/LD (Link Alive/Dead)
- **Login flow**: After normal password and access code checks fail, login checks all PMS-enabled hotels' pms_guests table for matching roomNumber + lastName (case-insensitive)
- **Guest lifecycle**: GI creates pms_guest record; GO deactivates it; GC updates name/reservation
- **Per-hotel config**: Supervisor enables PMS per hotel account with IFC server host + port
- **Auto-reconnect**: Exponential backoff on connection loss (1s → 30s max)
- **Supervisor UI**: Server icon (green when PMS enabled) on hotel user card; modal shows enable toggle, host/port config, connection status with auto-refresh, checked-in guest list, reconnect button

### User Roles
- **Supervisor**: Creates and manages manager/hotel accounts. Can create sub-accounts, change passwords, activate/deactivate. Manages IP whitelist and landing pages.
- **Manager**: Manages hotel guest video libraries. Can add/remove videos, create sub-accounts, activate/deactivate guests. Manages guest access codes.
- **Hotel (Guest)**: Logs in to browse videos (read-only). Sub-accounts share the parent's video library.

### Shared Code
- `shared/schema.ts` — Database schema, Zod insert schemas, TypeScript types, and constant arrays (LANGUAGES, CATEGORIES)

### Build & Deploy
- **Dev**: `npm run dev` runs tsx on `server/index.ts`, Vite dev server is set up as middleware with HMR
- **Build**: Custom `script/build.ts` runs Vite build for client (outputs to `dist/public`) and esbuild for server (outputs to `dist/index.cjs`)
- **Production**: `npm start` serves the built assets via Express static file serving with SPA fallback

### Key Design Decisions
- **Monorepo structure** with `client/`, `server/`, and `shared/` directories
- **Multi-tenant**: Each hotel user has isolated video library via userId foreign key. Videos can be shared across users via video_shares table.
- **Session-based auth**: express-session with memorystore
- **TV-first UI design**: large hit areas, high contrast focus states, dark theme, smooth scaling animations
- **DatabaseStorage class** implements `IStorage` interface in `server/storage.ts`

## External Dependencies

- **PostgreSQL**: Required. Connection via `DATABASE_URL` environment variable
- **Google Fonts**: Outfit, Space Grotesk loaded via CDN
- **YouTube**: Videos link out to YouTube URLs; thumbnail images pulled from `img.youtube.com`
- **express-session + memorystore**: Server-side session management
- **No external auth services, no payment providers**
