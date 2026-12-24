import Stripe from 'stripe';
import { createClerkClient } from '@clerk/backend';
import { existsSync } from 'node:fs';
import { syncBilling } from '../../server/billing.js';

const envPath = new URL('../../.env.local', import.meta.url);
if (existsSync(envPath)) process.loadEnvFile(envPath);

export const config = { api: { bodyParser: false } };

async function rawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const signature = req.headers['stripe-signature'];
  if (!signature) return res.status(400).json({ error: 'Missing signature' });
  const { STRIPE_WEBHOOK_SECRET, STRIPE_SECRET_KEY, CLERK_SECRET_KEY } = process.env;
  if (!STRIPE_WEBHOOK_SECRET || !STRIPE_SECRET_KEY || !CLERK_SECRET_KEY) {
    return res.status(503).json({ error: 'Billing is not configured.' });
  }
  const stripe = new Stripe(STRIPE_SECRET_KEY);
  let event;
  try {
    event = stripe.webhooks.constructEvent(await rawBody(req), signature, STRIPE_WEBHOOK_SECRET);
  } catch {
    return res.status(400).json({ error: 'Invalid signature' });
  }

  try {
    if (event.livemode !== STRIPE_SECRET_KEY.startsWith('sk_live_') ||
        event.livemode !== CLERK_SECRET_KEY.startsWith('sk_live_')) {
      return res.status(400).json({ error: 'Environment mismatch' });
    }
    const clerk = createClerkClient({ secretKey: CLERK_SECRET_KEY });
    await syncBilling(event, stripe, clerk);
    return res.status(200).json({ received: true });
  } catch {
    // Non-2xx makes Stripe retry. Do not print payment details or buyer email.
    console.error('Stripe event could not be applied', event.type, event.id);
    return res.status(500).json({ error: 'Could not apply billing update.' });
  }
}
