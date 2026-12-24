import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const envPath = path.join(root, '.env.local');
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });
const clerkKey = process.env.CLERK_PUBLISHABLE_KEY || '';
if (process.env.VERCEL_ENV === 'production' && !clerkKey.startsWith('pk_live_')) {
  throw new Error('Production requires the live Clerk publishable key.');
}
fs.writeFileSync(path.join(outDir, 'clerk-config.js'),
  `window.CLERK_PUBLISHABLE_KEY = ${JSON.stringify(clerkKey)};\n`);

const posthogKey =
  process.env.POSTHOG_KEY ||
  process.env.NEXT_PUBLIC_POSTHOG_KEY ||
  'phc_JbFxrGkwW6he5flQA4WQWHXWEXzYf88cYML1CesgvMy';
const posthogHost =
  process.env.POSTHOG_HOST ||
  process.env.NEXT_PUBLIC_POSTHOG_HOST ||
  'https://us.i.posthog.com';
const posthogDefaults = process.env.POSTHOG_DEFAULTS || '2026-01-30';
const analytics = {
  POSTHOG_KEY: posthogKey,
  POSTHOG_HOST: posthogHost,
  POSTHOG_DEFAULTS: posthogDefaults,
};
fs.writeFileSync(path.join(outDir, 'posthog-config.js'),
  Object.entries(analytics).map(([k, v]) => `window.${k} = ${JSON.stringify(v)};`).join('\n') + '\n');
console.log('Generated public Clerk and PostHog configuration.');
