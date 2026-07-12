# Like Tracker

Track, search, and analyze everything you like on X. Signs in with your X
account (OAuth 2.0 PKCE, read-only scopes), stores your liked posts in
Postgres, and gives you a searchable timeline plus analytics on your liking
habits.

## Stack

- Next.js 16 (App Router, RSC) + TypeScript
- Tailwind CSS v4 + shadcn/ui
- Auth.js (NextAuth v5) with the Twitter OAuth 2.0 provider
- Prisma 7 + PostgreSQL (via `@prisma/adapter-pg`)
- Recharts for the activity chart
- Vercel cron for daily background syncs

## Setup

1. **Create an X app** at [developer.x.com](https://developer.x.com):
   - Enable OAuth 2.0, type **Web App** (confidential client)
   - Callback URL: `http://localhost:3000/api/auth/callback/twitter`
     (add your production URL later)
   - Scopes used: `tweet.read users.read like.read offline.access`

2. **Configure env vars** — copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL` — any Postgres (Neon, Supabase, local)
   - `AUTH_SECRET` — `npx auth secret`
   - `AUTH_TWITTER_ID` / `AUTH_TWITTER_SECRET` — from the X app
   - `CRON_SECRET` — any random string (protects the cron endpoint)

3. **Create the database schema**:

   ```bash
   npx prisma migrate dev --name init
   ```

4. **Run it**:

   ```bash
   npm run dev
   ```

## How syncing works

- **Manual**: the “Sync now” button on the dashboard calls
  `POST /api/likes/sync`, which pages through `GET /2/users/:id/liked_tweets`
  (up to 5 pages of 100) and stores tweets it hasn’t seen before. Pagination
  stops early once a page contains nothing new.
- **Scheduled**: `vercel.json` registers a daily cron that calls
  `GET /api/likes/sync` with `Authorization: Bearer $CRON_SECRET` and syncs
  every connected user.
- **Tokens**: access tokens are refreshed automatically (X rotates refresh
  tokens; the new one is persisted each time).
- The X API doesn’t expose *when* a like happened, so each post records
  `firstSeenAt` — the first sync that observed it. Frequent syncs make this a
  close approximation of the actual like time.

## Structure

```
src/
  auth.ts                      # Auth.js config (Twitter OAuth 2.0 + PKCE)
  lib/x.ts                     # X API client: token refresh + like syncing
  lib/prisma.ts                # Prisma client (pg driver adapter)
  app/api/auth/[...nextauth]/  # Auth routes
  app/api/likes/sync/          # Manual sync (POST) + cron sync (GET)
  app/dashboard/               # Timeline (search + pagination)
  app/dashboard/analytics/     # Activity chart, top authors/domains/hashtags
  app/dashboard/settings/      # Account info, sign out, data deletion
prisma/schema.prisma           # Auth models + LikedPost + SyncLog
```
