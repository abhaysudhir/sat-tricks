# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Local development
npm run build          # Inject env vars into config files + bundle PostHog
npx vercel dev         # Serve site + API routes at localhost:3000

# Data
npm run seed-supabase  # One-time seed of tricks.json → Supabase (marks 20/subject as free)
```

No linting or test framework is configured.

## Architecture

**SAT Tricks** is a static site + Vercel serverless API. Users browse a filterable library of SAT exam strategies sourced from YouTube videos.

### Stack
- **Frontend**: Vanilla HTML/CSS/JS (no framework) — `index.html`, `app.js`, `styles.css`
- **Auth**: Clerk (`@clerk/backend`) — JWT verification + `publicMetadata.premium` as source of truth for premium status
- **Database**: Supabase PostgreSQL — `public.tricks` table (see `supabase/schema.sql`)
- **API**: Vercel Serverless Functions under `api/` (ESM Node.js)
- **Billing**: Stripe — Payment Link for signup, Customer Portal for management
- **Analytics**: PostHog (bundled via esbuild)

### Request Flow

1. Frontend loads Clerk from `clerk-config.js` → authenticates user
2. `app.js` calls `GET /api/tricks` with Clerk JWT as Bearer token
3. `api/tricks.js` verifies JWT, checks `publicMetadata.premium`, queries Supabase
4. Free users get 20 Math + 20 English tricks; premium tricks return `{ locked: true }` for non-premium users
5. Stripe webhooks (`api/webhooks/stripe.js`) update `publicMetadata.premium = true` on successful payment

### Build-time Config Injection

`scripts/inject-env.js` generates these files from env vars (not committed to git):
- `clerk-config.js` → `window.CLERK_PUBLISHABLE_KEY`
- `stripe-config.js` → `window.STRIPE_PAYMENT_LINK`
- `posthog-config.js` → `window.POSTHOG_KEY`, `POSTHOG_HOST`, `POSTHOG_DEFAULTS`
- `posthog-bundle.js` → esbuild output of `scripts/posthog-entry.js`

### Environment Variables

| Variable | Purpose |
|---|---|
| `CLERK_PUBLISHABLE_KEY` | Clerk frontend key |
| `CLERK_SECRET_KEY` | Clerk backend key |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PAYMENT_LINK` | Stripe Payment Link URL |
| `POSTHOG_KEY` | PostHog API key |
| `POSTHOG_HOST` | PostHog instance URL |

For local dev, put these in `.env.local`, then run `npm run build` before `npx vercel dev`.

### Data

`tricks.json` is the source of truth (~1,800+ tricks). Each trick has `subject` (Math/English), `category`, `subcategory`, `is_premium`, and `no_spoilers` fields. `scripts/seed-supabase.js` loads this file and marks the first 20 per subject as free before inserting into Supabase.
