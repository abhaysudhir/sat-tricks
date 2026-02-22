# SAT Tricks — Filter by Category

A simple static site that loads tricks from `tricks.json` and lets you filter by **Math** and **English** SAT categories (from SAT Categories.md).

## Run locally

Because the page loads `tricks.json` with `fetch()`, you need to serve the folder over HTTP (opening `index.html` directly in the browser won’t load the JSON).

From this folder, run:

```bash
# Python 3
python3 -m http.server 8000

# or Python 2
python -m SimpleHTTPServer 8000
```

Then open **http://localhost:8000** in your browser.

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

## Filters

- **Subject** — All, Math, English  
- **Category** — SAT categories for the chosen subject (e.g. Algebra, Advanced Math, Craft and Structure)  
- **Subcategory** — Subcategories under the selected category  

Results update as you change any filter.
