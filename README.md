# SAT Tricks — Filter by Category

A static site that loads tricks from **Supabase** (sat-tricks-db) and lets you filter by **Math** and **English** SAT categories. Sign-in via Clerk; premium users see all tricks, others see free + locked stubs.

## Run locally

Serve over HTTP and use the API (e.g. `vercel dev`):

```bash
npm run build
npx vercel dev
```

Then open the URL shown (e.g. **http://localhost:3000**). Or use `python3 -m http.server 8000` and ensure the app can call `/api/tricks` (Vercel dev proxies it).

## Clerk login setup

The publishable key is injected at **build time** from the environment (no hardcoded keys in the repo).

1. Create/get a Clerk app and copy its **publishable** key (`pk_test_...` for dev, `pk_live_...` for production) and **secret** key (`sk_test_...` / `sk_live_...`).
2. **Local:** In `.env.local` set:
   ```bash
   CLERK_PUBLISHABLE_KEY=pk_test_xxxxx
   CLERK_SECRET_KEY=sk_test_xxxxx
   ```
   Then run the build before serving (e.g. `npm run build` then your static server, or `vercel dev` which runs the build).
3. **Deploy (Vercel):** In the project’s Environment Variables, set `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` (e.g. `pk_live_...` and `sk_live_...` for production). The build step injects the publishable key into `clerk-config.js`.
4. Add your app URLs (e.g. `http://localhost:8000`, your Vercel URL) to allowed origins/redirect URLs in the Clerk dashboard.

## PostHog analytics setup

PostHog is initialized on both `/` and `/pricing`, with autocapture enabled for pageviews and clicks.

### 1. Environment variables

Set these in `.env.local` and in Vercel Environment Variables:

```bash
POSTHOG_KEY=phc_xxxxx
POSTHOG_HOST=https://us.i.posthog.com
POSTHOG_DEFAULTS=2026-01-30
```

`POSTHOG_KEY` defaults to your current project key if unset, and `POSTHOG_HOST` defaults to `https://us.i.posthog.com`.

### 2. Build/redeploy

Run:

```bash
npm run build
```

This generates `posthog-config.js` from your env vars.

### 3. Authorized domains (PostHog dashboard)

In PostHog project settings, add your site domains (for example):
- `localhost` for local testing
- your Vercel preview domain (`*.vercel.app` if needed)
- your production domain

### 4. Verify installation

Open the site, click around a few pages/buttons, then confirm events in PostHog's "Verify installation" view.

### 5. Invite teammates

Invite collaborators from PostHog project settings → Members.

## Stripe Billing Setup (Subscriptions)

Premium access is managed via **Stripe Payment Links** with a webhook that syncs subscription status to Clerk user metadata.

### 1. Create Stripe Products and Payment Links

Create payment links for both **test** and **production** environments:

1. Go to [Stripe Dashboard](https://dashboard.stripe.com) → **Products** → Create a product
2. Name it "SAT Tricks Pro" with price $19.99/month (recurring)
3. Go to **Payment Links** → Create a payment link for this product
4. Enable "Allow promotion codes" if you want discount codes
5. Copy the payment link URL

You'll need two payment links:
- **Test mode**: `https://buy.stripe.com/test_xxxxx`
- **Live mode**: `https://buy.stripe.com/xxxxx`

### 2. Configure Stripe Webhook

Create webhooks for both test and production:

1. In Stripe Dashboard → **Developers** → **Webhooks** → Add endpoint
2. Set the endpoint URL (see below for test vs production)
3. Select these events:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`
4. Copy the webhook signing secret

#### For Testing (Preview Deployments)

When testing on Vercel preview deployments, use the preview URL with a protection bypass token:

```
https://your-preview-url.vercel.app/api/webhooks/stripe?x-vercel-protection-bypass=YOUR_BYPASS_TOKEN
```

To get a bypass token:
1. Go to Vercel Dashboard → Your Project → Settings → Deployment Protection
2. Add a new bypass token
3. Append `?x-vercel-protection-bypass=TOKEN` to your webhook URL

#### For Production

Use your production domain:
```
https://www.your-domain.com/api/webhooks/stripe
```

### 3. Environment Variables

Add these to Vercel Environment Variables:

```bash
# Stripe
STRIPE_SECRET_KEY=sk_test_xxxxx          # Use sk_live_xxx for production
STRIPE_WEBHOOK_SECRET=whsec_xxxxx         # From Stripe webhook settings
STRIPE_PAYMENT_LINK=https://buy.stripe.com/xxxxx  # Your payment link URL

# Clerk
CLERK_SECRET_KEY=sk_test_xxxxx
CLERK_PUBLISHABLE_KEY=pk_test_xxxxx
```

**Important:** After adding/updating environment variables, redeploy for changes to take effect.

### How it works

1. User clicks "Subscribe Now" → Redirected to Stripe Payment Link
2. User completes payment on Stripe's hosted checkout page (supports discount codes)
3. Stripe sends webhook to `/api/webhooks/stripe`
4. Webhook finds Clerk user by email and updates `publicMetadata.premium = true`
5. API checks `user.publicMetadata.premium` for access control
6. Premium users see all tricks; free users see locked content

## Supabase (tricks database)

Tricks are stored in Supabase (e.g. **sat-tricks-db**). The API accepts your usual Supabase env vars.

1. **Create the table:** In [Supabase Dashboard](https://supabase.com/dashboard) → your project → **SQL Editor**, run the SQL in `supabase/schema.sql`.
2. **Env vars (local):** In `.env.local` use your existing Supabase vars. The API reads:
   - **URL:** `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_URL`
   - **Key:** `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `SUPABASE_ANON_KEY` or `SUPABASE_SERVICE_ROLE_KEY`
   Example:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
   ```
   Optional: for server-only use you can set `SUPABASE_SERVICE_ROLE_KEY` (from Project Settings → API → service_role) instead of the anon key.
3. **Seed once:** With `tricks.json` in the repo, run:
   ```bash
   npm run seed-supabase
   ```
   To re-seed, in Supabase SQL Editor run `TRUNCATE public.tricks RESTART IDENTITY CASCADE;` then run the seed again.
4. **Vercel:** In the project’s **Environment Variables**, add the same Supabase vars (e.g. `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`). No need to add `POSTGRES_*` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for this app.

## Filters

- **Subject** — All, Math, English  
- **Category** — SAT categories for the chosen subject (e.g. Algebra, Advanced Math, Craft and Structure)  
- **Subcategory** — Subcategories under the selected category  

Results update as you change any filter.
