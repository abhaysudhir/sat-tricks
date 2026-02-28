# SAT Tricks

A static site that loads SAT tricks from **Supabase**, with filtering by **Math** and **English** categories. Sign-in via **Clerk**; **Stripe** handles subscriptions; premium users see all tricks, others see free + locked stubs. **PostHog** for analytics.

---

## Quick start

```bash
# Install dependencies
npm install

# Build (injects env into config files + builds PostHog bundle)
npm run build

# Run locally with API (recommended)
npx vercel dev
```

Open the URL shown (e.g. **[http://localhost:3000](http://localhost:3000)**). Sign in, then browse and filter tricks.

---

## Environments: localhost, Vercel dev, preview, production

The app runs in three environments. Use the right env vars and URLs in each.


| Environment           | How you run it                                                  | Env vars source                                     | Use case                       |
| --------------------- | --------------------------------------------------------------- | --------------------------------------------------- | ------------------------------ |
| **Local**             | `npx vercel dev` (or any HTTP server after build)               | `.env.local`                                        | Day-to-day development         |
| **Vercel dev**        | Same as local; `vercel dev` runs the build and proxies `/api/`* | `.env.local` (build reads it)                       | Same as local; API routes work |
| **Vercel Preview**    | Every push/PR gets a `*.vercel.app` URL                         | Vercel project → Environment Variables (Preview)    | Test before production         |
| **Vercel Production** | Deploy from main or “Production” in Vercel                      | Vercel project → Environment Variables (Production) | Live site                      |


### Making it work everywhere

- **Local / Vercel dev**  
  - Put all required env vars in `.env.local` (see [Environment variables](#environment-variables) below).  
  - Run `npm run build` then `npx vercel dev`. The build writes `clerk-config.js`, `stripe-config.js`, `posthog-config.js` and builds `posthog-bundle.js`.  
  - Add `http://localhost:3000` (or your dev port) to Clerk allowed origins.
- **Vercel Preview & Production**  
  - No `.env.local`; Vercel injects env at build/runtime.  
  - In Vercel: **Project → Settings → Environment Variables**, add every variable from the table below. Assign them to **Preview** and/or **Production** as needed.  
  - The build command (`node scripts/inject-env.js && node scripts/build-posthog.js`) runs on every deploy, so config files and the PostHog bundle are generated from Vercel’s env.  
  - **Clerk:** Add your preview URL (e.g. `https://your-app-git-branch-xxx.vercel.app`) and production URL to allowed origins.  
  - **PostHog:** Add the same domains in project settings so events are accepted.  
  - **Stripe webhook (preview):** Use the preview deployment URL and, if you use Deployment Protection, add `?x-vercel-protection-bypass=YOUR_TOKEN` to the webhook URL (see [Stripe webhook](#stripe-webhook) below).

---

## Environment variables

Set these in `.env.local` for local/Vercel dev, and in **Vercel → Settings → Environment Variables** for Preview/Production.


| Variable                                                                              | Required         | Description                                                 |
| ------------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------- |
| `CLERK_PUBLISHABLE_KEY`                                                               | Yes              | Clerk publishable key (`pk_test_...` or `pk_live_...`)      |
| `CLERK_SECRET_KEY`                                                                    | Yes              | Clerk secret key (`sk_test_...` or `sk_live_...`)           |
| `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_URL`                                          | Yes              | Supabase project URL                                        |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `SUPABASE_ANON_KEY` or `SUPABASE_SERVICE_ROLE_KEY` | Yes              | Supabase anon or service_role key                           |
| `STRIPE_SECRET_KEY`                                                                   | For billing      | Stripe secret key (`sk_test_...` or `sk_live_...`)          |
| `STRIPE_WEBHOOK_SECRET`                                                               | For webhook      | Stripe webhook signing secret (`whsec_...`)                 |
| `STRIPE_PAYMENT_LINK`                                                                 | For pricing page | Stripe Payment Link URL (e.g. `https://buy.stripe.com/...`) |
| `POSTHOG_KEY` or `NEXT_PUBLIC_POSTHOG_KEY`                                            | Optional         | PostHog project API key (`phc_...`)                         |
| `POSTHOG_HOST` or `NEXT_PUBLIC_POSTHOG_HOST`                                          | Optional         | Default `https://us.i.posthog.com`                          |
| `POSTHOG_DEFAULTS`                                                                    | Optional         | PostHog defaults (e.g. `2026-01-30`)                        |


Build writes these into static config files that the front end loads: `clerk-config.js`, `stripe-config.js`, `posthog-config.js`. Never commit real keys; use placeholders or generate at build from env.

---

## How everything works

### High-level flow

1. **Static shell**
  `index.html` and `pricing/index.html` load config scripts (Clerk, Stripe, PostHog) and `app.js` (or pricing inline script). All asset paths are root-relative (`/styles.css`, `/app.js`, etc.) so they work on localhost and Vercel.
2. **Auth (Clerk)**
  The app loads the Clerk SDK with `CLERK_PUBLISHABLE_KEY`, then calls `Clerk.load()`. If the user is signed in, the main app is shown; otherwise the sign-in UI is shown. Clerk handles sessions and tokens.
3. **Tricks data**
  When signed in, the app calls `GET /api/tricks` with the Clerk session token. The API verifies the token with Clerk, checks premium status from Clerk user metadata, reads tricks from Supabase, and returns them (with premium tricks locked for non-premium users).
4. **Premium & billing**
  - Premium is stored in Clerk `publicMetadata.premium` (and optionally Stripe-related fields).  
  - “Subscribe” sends the user to a Stripe Payment Link (from `STRIPE_PAYMENT_LINK`).  
  - After payment, Stripe sends events to `/api/webhooks/stripe`. The webhook finds the Clerk user by email and sets `publicMetadata.premium` (and subscription info).
  - “Manage Billing” calls `POST /api/stripe/portal` to get a Stripe Customer Portal URL and redirects the user there.
5. **Analytics**
  PostHog is initialized from `posthog-config.js` and `posthog-bundle.js`. The app calls `posthog.capture()` for key actions and identifies users when signed in.

### Build and deploy (Vercel)

- **Build command** (in `vercel.json`): `node scripts/inject-env.js && node scripts/build-posthog.js`  
  - `inject-env.js` reads env (from `.env.local` locally or Vercel’s env on deploy) and writes `clerk-config.js`, `stripe-config.js`, `posthog-config.js`.  
  - `build-posthog.js` bundles PostHog into `posthog-bundle.js`.
- **Output:** Static files (HTML, CSS, JS, configs) plus Vercel serverless functions under `api/` for `/api/tricks`, `/api/stripe/portal`, and `/api/webhooks/stripe`.  
- So: **localhost** and **Vercel dev** use `.env.local` + this build; **Preview** and **Production** use only Vercel env and the same build command.

---

## Clerk

1. Create an app at [Clerk](https://clerk.com) and get the **publishable** and **secret** keys.
2. In **Clerk Dashboard → Configure → Paths / URLs**, add:
  - Development: `http://localhost:3000` (and the port you use).
  - Preview: your Vercel preview URL(s).
  - Production: your production domain.
3. Put `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in `.env.local` (and in Vercel for Preview/Production). Run `npm run build` so `clerk-config.js` is generated.

---

## Supabase (tricks database)

1. Create a project at [Supabase](https://supabase.com).
2. In **SQL Editor**, run the contents of `supabase/schema.sql` to create the `tricks` table and RLS.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and one of `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` and in Vercel.
4. Seed once (with `tricks.json` in the repo):
  ```bash
   npm run seed-supabase
  ```
   To re-seed: in Supabase SQL Editor run `TRUNCATE public.tricks RESTART IDENTITY CASCADE;` then run the seed again.

---

## Stripe (subscriptions)

### Products and Payment Link

1. In [Stripe Dashboard](https://dashboard.stripe.com) → **Products**, create a product (e.g. “SAT Tricks Pro”, $19.99/month).
2. **Payment Links** → Create a payment link for that product; copy the URL.
3. Set `STRIPE_PAYMENT_LINK` in env (and optionally use test vs live links for test vs production).
4. Set `STRIPE_SECRET_KEY` (e.g. `sk_test_...` for test, `sk_live_...` for production).

### Stripe webhook

1. **Developers → Webhooks → Add endpoint.**
2. **Endpoint URL:**
  - **Production:** `https://your-production-domain.com/api/webhooks/stripe`  
  - **Preview:** `https://your-preview-url.vercel.app/api/webhooks/stripe?x-vercel-protection-bypass=YOUR_BYPASS_TOKEN`  
   (Get the bypass token in Vercel → Project → Settings → Deployment Protection.)
3. Select events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`.
4. Copy the **Signing secret** and set it as `STRIPE_WEBHOOK_SECRET` in the same environment (Preview or Production).

Flow: User pays via Payment Link → Stripe sends events → webhook finds Clerk user by email and updates `publicMetadata.premium` (and related fields) → app and `/api/tricks` use that for access.

---

## PostHog

1. Create a project at [PostHog](https://posthog.com) and get the project API key.
2. Set `POSTHOG_KEY` (or `NEXT_PUBLIC_POSTHOG_KEY`) and optionally `POSTHOG_HOST`, `POSTHOG_DEFAULTS` in `.env.local` and in Vercel.
3. Run `npm run build` so `posthog-config.js` is written and `posthog-bundle.js` is built.
4. In PostHog, add your domains (e.g. `localhost`, `*.vercel.app`, your production domain) so events are accepted.

---

## Scripts


| Command                 | Purpose                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `npm run build`         | Run `inject-env.js` + `build-posthog.js` (writes configs and PostHog bundle). Do this before `vercel dev` or before deploying. |
| `npm run vercel-build`  | Same as `build`; used if you call it explicitly in CI.                                                                         |
| `npm run seed-supabase` | One-time seed of `tricks` from `tricks.json` (requires Supabase env in `.env.local`).                                          |


Other scripts in `scripts/` (e.g. `check-duplicates.js`, `backup-and-dedupe-supabase-tricks.js`, `insert-non-duplicates.js`, `build-tricks-data.js`) are for one-off data or maintenance; run them manually with the right env.

---

## Filters (in-app)

- **Subject** — All, Math, English.  
- **Category** — SAT categories for the chosen subject (e.g. Algebra, Craft and Structure).  
- **Subcategory** — Subcategories under the selected category.  
- **No Spoilers** — Excludes tricks marked as spoilers.

Results update as you change any filter.

---

## Troubleshooting

- **“Set CLERK_PUBLISHABLE_KEY” or blank sign-in**  
Run `npm run build` so `clerk-config.js` is generated from env. For Vercel, ensure the variable is set for the environment (Preview/Production) you’re using.
- **API returns 401 or “Authentication required”**  
Clerk may not be loaded or the session may be missing. Confirm Clerk keys and allowed origins for the current URL (localhost vs preview vs production).
- **Tricks don’t load / 500 from `/api/tricks`**  
Check Supabase URL and key in env. For local dev, ensure they’re in `.env.local` and that you’re running with `vercel dev` (so the API runs and can read env).
- **Stripe webhook not firing or 401**  
For preview, add `?x-vercel-protection-bypass=YOUR_TOKEN` to the webhook URL. Ensure `STRIPE_WEBHOOK_SECRET` matches the webhook’s signing secret in the same environment.
- **PostHog events not showing**  
Ensure `POSTHOG_KEY` is set and build has run so `posthog-config.js` and `posthog-bundle.js` exist. Add the current domain in PostHog project settings.
- **Assets 404 (e.g. `/styles.css`, `/app.js`)**  
Serve the app from the project root (e.g. `vercel dev` or deploy to Vercel). The app uses root-relative paths; opening `index.html` via `file://` will not work.

