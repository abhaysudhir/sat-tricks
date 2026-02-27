# AGENTS.md

## Cursor Cloud specific instructions

### Project overview

SAT Tricks is a vanilla HTML/CSS/JS web app with a Vercel serverless API. See `README.md` for full setup and run instructions.

### Running locally

- **Dev server**: Use `node dev-server.js` (port 3000) which serves static files and routes `/api/tricks` to the Vercel serverless function. Alternatively, `vercel dev` works if you have Vercel CLI authenticated.
- **Static-only**: `python3 -m http.server 3000` serves the frontend but the API won't work.
- **Build step**: `npm run build` injects `CLERK_PUBLISHABLE_KEY` from env into `clerk-config.js`. The repo already has a committed `clerk-config.js` with a test publishable key, so the build step is only needed if you want to change the key.

### Required external services

The app depends on two external SaaS services. Without credentials, the frontend loads and shows the Clerk sign-in form, but full end-to-end flow (sign in, view tricks) requires:

1. **Clerk** (`CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`): Authentication provider. The publishable key is already committed in `clerk-config.js` for the test instance.
2. **Supabase** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `SUPABASE_SERVICE_ROLE_KEY`): Database for trick data. Without these, the API returns a 500 with "Supabase not configured".

Place credentials in `.env.local` at the repo root. The API and build scripts both read from this file.

### Gotchas

- `npm run build` overwrites `clerk-config.js` — if you run it without `CLERK_PUBLISHABLE_KEY` set, the key gets wiped. Restore with `git checkout clerk-config.js` if needed.
- No lockfile exists in the repo; `npm install` resolves latest compatible versions each time.
- No linter, test framework, or CI pipeline is configured in this project.
- The `vercel` CLI (dev dependency) requires authentication (`vercel login`) to use `vercel dev`. The `dev-server.js` file provides an alternative that doesn't need auth.
