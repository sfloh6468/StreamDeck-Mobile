# replit.md

## Overview

StreamDeck.TV is a multi-hotel YouTube video library platform designed for hotel in-room entertainment. Hotel guests scan a QR code in their room, log in, and browse curated YouTube videos organized by language and category, then cast videos to the room's Google TV. The app features a dark cinematic theme with smooth animations optimized for large-screen/TV navigation.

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
  - `POST /api/auth/login` — authenticate user (checks all users with matching username against password)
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
  - `DELETE /api/videos/manage/:id` — manager: delete video
  - `GET /api/videos/:videoId/shares` — manager/supervisor: get shares for a video
  - `PUT /api/videos/:videoId/shares` — manager/supervisor: bulk update shares with {userIds: number[]}
  - `GET /api/videos` — hotel guest: get videos (sub-accounts see parent's library, includes shared videos)

### Data Layer
- **Database**: PostgreSQL (required via `DATABASE_URL` environment variable)
- **ORM**: Drizzle ORM with `drizzle-zod` for schema-to-validation integration
- **Schema location**: `shared/schema.ts`
  - `users` table: id, username, password, role (supervisor/manager/hotel), hotelName, isActive, parentUserId, createdAt
  - `videos` table: id, userId, youtubeUrl, title, description, imageUrl, language, category, createdAt
  - `video_shares` table: id, videoId, userId, createdAt (unique constraint on videoId+userId)
- **Default supervisor**: username "Superuser", password stored in SUPERVISOR_PASSWORD secret (seeded on first run)
- **Shared Library**: Sub-accounts (parentUserId set) share the parent account's video library. Username is NOT unique — multiple hotel guests can have the same username with different passwords.

### User Roles
- **Supervisor**: Creates and manages manager/hotel accounts. Can create sub-accounts, change passwords, activate/deactivate.
- **Manager**: Manages hotel guest video libraries. Can add/remove videos, create sub-accounts, activate/deactivate guests.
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
