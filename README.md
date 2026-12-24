# SAT Tricks

[The library](https://www.sat-tricks.com/tricks) shows guests and free accounts 20 Math and 20 English videos. The remaining cards link to [pricing](https://www.sat-tricks.com/pricing). A $19 one-time purchase unlocks the full library.

## Local setup

Use Node.js 24. Put the development values in `.env.local`. Use the matching test instances for Clerk and Stripe. Check the Supabase project before running any script that writes data.

```sh
npm ci
npm test
npm run build
npx vercel dev
```

The Vercel CLI runs separately through npx. Open the URL it prints. The static Docker image only previews the landing page. The catalog, sign-in and billing flow need the app's server functions.

| Environment variable | Use |
| --- | --- |
| `CLERK_PUBLISHABLE_KEY` | Loads Clerk in the browser. Use the production key on the custom domain. |
| `CLERK_SECRET_KEY` | Verifies sessions and reads or updates user metadata on the server. |
| `SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL` | Selects the Supabase project. |
| `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` | Gives the API and production build server access to the catalog. |
| `STRIPE_SECRET_KEY` | Selects the test or live Stripe catalog and creates checkout and portal sessions. |
| `STRIPE_WEBHOOK_SECRET` | Verifies deliveries for a specific webhook endpoint. Use the Stripe CLI listener's secret for local deliveries. |
| `POSTHOG_KEY`, `POSTHOG_HOST`, `POSTHOG_DEFAULTS` | Configures browser analytics. The project also accepts `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`. |

The build generates the browser configuration and PostHog bundle in `dist/`. Keep all server credentials in the appropriate Vercel environments. The production app uses its custom domain. Preview deployments use the development Clerk instance and Stripe sandbox.

## Catalog and recovery

Supabase holds the catalog in `public.tricks`. Apply `supabase/schema.sql` when setting up a project. The schema enables row level security and reserves table access for the server. Direct reads and writes by anonymous or signed-in browser clients are disabled.

`GET /api/tricks` accepts an optional bearer token, `limit` and `offset`. The API verifies Clerk access on each authenticated request. Premium access comes from `publicMetadata.premium` or the premium feature. Locked entries contain identifying labels for filtering and omit video URLs, titles, timestamps and lesson notes. The response uses private, uncached delivery.

The production build stores a recovery copy in `server/catalog-snapshot.json`. Vercel includes it in the catalog function only. The API still checks entitlements when it reads that copy. Every successful production build refreshes it. Changes made since that build require live database access.

1. Check `X-Catalog-Source` on `/api/tricks`. A value of `supabase` means the live query worked. A value of `snapshot` means the function served the last build's copy. A 503 requires checking the app logs and provider status.
2. If Supabase paused the project, resume the existing project and wait for its status to become healthy. Confirm the server credentials still point to it.
3. Check the returned totals, free videos and both subjects. Verify the header returns to `supabase`. Compare the row IDs and counts against a trusted private backup before any restore.
4. If the original data is missing, restore a verified database backup to a separate staging database and compare it before changing the live table. A deployment snapshot contains only the fields used by the app.
5. Leave existing rows intact when a source disappears. The optional `alternate_lesson` object accepts `title`, `source_link`, `timestamp`, `timestamp_link` and `lesson`. Clear that field to restore the original reference. The original row controls access.

Use `npm run seed-supabase` only with a confirmed empty table and a private input named `tricks.json`. The seed script assigns free slots and cannot restore IDs or past edits. Keep full exports and backups outside the public repository. The scripts in `scripts/` for importing, comparing, deduplicating and exporting data are manual maintenance tools.

## Billing and sign-in

Serve the sign-in and sign-up pages on domains approved in the matching Clerk instance. A visit that began on pricing returns there after sign-in. Other sessions open the library.

1. Checkout requires a verified email and a signed-in account without premium access. The server checks the active one-time USD price on the configured product. Run `node test-stripe.js` to check the default price without creating a charge.
2. Stripe sends signed events to `/api/webhooks/stripe`. Use the live endpoint on `www.sat-tricks.com` and a separate protected preview endpoint in the sandbox. Preserve the preview's access parameters privately in Stripe. If the target deployment changes, point the billing preview alias at the verified new preview.
3. Subscribe to `checkout.session.completed` and the legacy `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted` events. Enable `checkout.session.async_payment_succeeded` before accepting delayed payment methods.
4. The handler checks the product and payment status. It uses the Clerk ID stored by the server, or a verified matching email for older Payment Links. Clerk updates that fail return a retryable error. Older subscription cancellations preserve lifetime and manually granted access.
5. The Billing tab opens the Stripe customer portal. For a paid lifetime checkout, purchase details provide a link to the Stripe receipt. Clerk keeps the checkout reference private.

## Release checks

Run `npm test` and `npm run build`. Test a protected preview first. Check the subject filters, No Spoilers, scrolling, premium access, receipts and sign-out. Use Stripe's sandbox for payment tests. Verify the public site returns 404 for private exports and the snapshot. Confirm the live catalog source after deployment. If the production build cannot read a complete library, keep the last verified deployment while restoring database access.
