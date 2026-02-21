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

1. Create/get a Clerk app and copy its publishable key (`pk_test_...` or `pk_live_...`).
2. Edit `clerk-config.js` and set:
   ```js
   window.CLERK_PUBLISHABLE_KEY = "your_publishable_key";
   ```
3. Add `http://localhost:8000` to the allowed origins/redirect URLs in your Clerk dashboard.

## Filters

- **Subject** — All, Math, English  
- **Category** — SAT categories for the chosen subject (e.g. Algebra, Advanced Math, Craft and Structure)  
- **Subcategory** — Subcategories under the selected category  

Results update as you change any filter.
