# replit.md

## Overview

TV Tube (StreamDeck.TV) is a personal YouTube video library application designed with a TV/living room interface aesthetic. Users can browse, add, and delete YouTube videos organized by language (English, 中文, Malay, Tamil) and category (Action, Comedy, Horror, Sci-Fi, Fantasy, Romance, Documentary, Musical, Kids). The app features a dark cinematic theme with smooth animations optimized for large-screen/TV navigation with high-contrast focus states.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend
- **Framework**: React 18 with TypeScript, bundled by Vite
- **Routing**: Wouter (lightweight client-side router)
- **State Management**: TanStack React Query for server state (fetch, cache, mutations)
- **UI Components**: shadcn/ui (new-york style) built on Radix UI primitives with Tailwind CSS
- **Animations**: Framer Motion for TV-style scaling/focus transitions
- **Forms**: React Hook Form with Zod validation via @hookform/resolvers
- **Styling**: Tailwind CSS with CSS variables for theming, dark mode by default. Custom fonts: Outfit (body), Space Grotesk (headings)
- **Path aliases**: `@/` maps to `client/src/`, `@shared/` maps to `shared/`

### Backend
- **Framework**: Express 5 on Node.js with TypeScript (run via tsx)
- **API Pattern**: RESTful JSON API under `/api/` prefix
- **Endpoints**:
  - `GET /api/videos` — list all videos
  - `POST /api/videos` — create a video (validated with Zod schema)
  - `DELETE /api/videos/:id` — delete a video by ID
- **Server boots with seed data**: If fewer than 4 videos exist, seed videos are inserted across multiple languages and categories

### Data Layer
- **Database**: PostgreSQL (required via `DATABASE_URL` environment variable)
- **ORM**: Drizzle ORM with `drizzle-zod` for schema-to-validation integration
- **Schema location**: `shared/schema.ts` — single `videos` table with fields: id, youtubeUrl, title, description, imageUrl, language, category, createdAt
- **Migrations**: Generated via `drizzle-kit push` (config in `drizzle.config.ts`, output to `./migrations`)

### Shared Code
- `shared/schema.ts` — Database schema, Zod insert schemas, TypeScript types, and constant arrays (LANGUAGES, CATEGORIES)
- `shared/routes.ts` — API route type definitions (not used for runtime routing, serves as documentation/type contract)

### Build & Deploy
- **Dev**: `npm run dev` runs tsx on `server/index.ts`, Vite dev server is set up as middleware with HMR
- **Build**: Custom `script/build.ts` runs Vite build for client (outputs to `dist/public`) and esbuild for server (outputs to `dist/index.cjs`)
- **Production**: `npm start` serves the built assets via Express static file serving with SPA fallback

### Key Design Decisions
- **Monorepo structure** with `client/`, `server/`, and `shared/` directories — shared code avoids duplication of types and validation logic
- **No authentication** — this is a personal library app without user accounts
- **TV-first UI design** — large hit areas, high contrast focus states, dark theme, smooth scaling animations on hover/focus
- **DatabaseStorage class** implements `IStorage` interface in `server/storage.ts` — provides a clean abstraction over the database layer

## External Dependencies

- **PostgreSQL**: Required. Connection via `DATABASE_URL` environment variable. Used with `pg` (node-postgres) pool and Drizzle ORM
- **Google Fonts**: Outfit, Space Grotesk, DM Sans, Fira Code, Geist Mono, Architects Daughter loaded via CDN
- **YouTube**: Videos link out to YouTube URLs; thumbnail images pulled from `img.youtube.com`
- **Replit plugins** (dev only): `@replit/vite-plugin-runtime-error-modal`, `@replit/vite-plugin-cartographer`, `@replit/vite-plugin-dev-banner`
- **No external auth services, no payment providers, no third-party APIs** beyond YouTube link-outs