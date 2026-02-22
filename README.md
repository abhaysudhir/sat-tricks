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
