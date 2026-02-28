import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Load .env.local into process.env so local dev gets the key without Vercel
const envPath = path.join(root, '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  });
}

const clerkKey = process.env.CLERK_PUBLISHABLE_KEY || '';
const clerkOut = `// Injected at build time from CLERK_PUBLISHABLE_KEY. Do not commit real keys.
window.CLERK_PUBLISHABLE_KEY = "${clerkKey.replace(/"/g, '\\"')}";
`;

fs.writeFileSync(path.join(root, 'clerk-config.js'), clerkOut, 'utf8');
console.log('Injected CLERK_PUBLISHABLE_KEY into clerk-config.js');

const stripeLink = process.env.STRIPE_PAYMENT_LINK || '';
const stripeOut = `// Injected at build time from STRIPE_PAYMENT_LINK. Do not commit real links.
window.STRIPE_PAYMENT_LINK = "${stripeLink.replace(/"/g, '\\"')}";
`;

fs.writeFileSync(path.join(root, 'stripe-config.js'), stripeOut, 'utf8');
console.log('Injected STRIPE_PAYMENT_LINK into stripe-config.js');

const posthogKey =
  process.env.POSTHOG_KEY ||
  process.env.NEXT_PUBLIC_POSTHOG_KEY ||
  'phc_JbFxrGkwW6he5flQA4WQWHXWEXzYf88cYML1CesgvMy';
const posthogHost =
  process.env.POSTHOG_HOST ||
  process.env.NEXT_PUBLIC_POSTHOG_HOST ||
  'https://us.i.posthog.com';
const posthogDefaults = process.env.POSTHOG_DEFAULTS || '2026-01-30';
const posthogOut = `// Injected at build time from POSTHOG_KEY / POSTHOG_HOST.
window.POSTHOG_KEY = "${posthogKey.replace(/"/g, '\\"')}";
window.POSTHOG_HOST = "${posthogHost.replace(/"/g, '\\"')}";
window.POSTHOG_DEFAULTS = "${posthogDefaults.replace(/"/g, '\\"')}";
`;

fs.writeFileSync(path.join(root, 'posthog-config.js'), posthogOut, 'utf8');
console.log('Injected POSTHOG settings into posthog-config.js');
