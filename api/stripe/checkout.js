import Stripe from 'stripe';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadEnvLocal() {
  const path = join(__dirname, '..', '..', '.env.local');
  if (!existsSync(path)) return;
  const content = readFileSync(path, 'utf8');
  content.split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) {
      const key = m[1].trim();
      const value = m[2].trim().replace(/^["']|["']$/g, '');
      if (!process.env[key]) process.env[key] = value;
    }
  });
}

loadEnvLocal();

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const clerkSecretKey = process.env.CLERK_SECRET_KEY;

const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;
const clerk = clerkSecretKey ? createClerkClient({ secretKey: clerkSecretKey }) : null;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!stripe || !clerk || !clerkSecretKey) {
    return res.status(500).json({ error: 'Billing is not configured on this server.' });
  }

  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let user;
  try {
    const payload = await verifyToken(token, { secretKey: clerkSecretKey });
    user = await clerk.users.getUser(payload.sub);
  } catch (error) {
    console.error('[Stripe Checkout] Auth error:', error.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const metadata = user.publicMetadata || {};
  let customerId = typeof metadata.stripeCustomerId === 'string'
    ? metadata.stripeCustomerId.trim()
    : null;

  try {
    const PRODUCT_ID = 'prod_UGYUE7w5chpDkg';
    const prices = await stripe.prices.list({
      product: PRODUCT_ID,
      active: true,
      limit: 1,
    });

    if (!prices.data.length) {
      return res.status(400).json({ error: 'No active prices found for this product.' });
    }

    const price = prices.data[0];
    const mode = price.type === 'recurring' ? 'subscription' : 'payment';

    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const proto = req.headers['x-forwarded-proto'] || (host && host.startsWith('localhost') ? 'http' : 'https');
    const origin = host ? `${proto}://${host}` : (process.env.SITE_URL || 'http://localhost:3000');

    const sessionParams = {
      payment_method_types: ['card'],
      line_items: [
        {
          price: price.id,
          quantity: 1,
        },
      ],
      mode: mode,
      success_url: `${origin}/pricing?success=true`,
      cancel_url: `${origin}/pricing?canceled=true`,
    };

    if (customerId) {
      sessionParams.customer = customerId;
    } else {
      sessionParams.customer_email = user.primaryEmailAddress?.emailAddress;
      if (mode === 'payment') {
          sessionParams.customer_creation = 'always';
      }
    }

    const session = await stripe.checkout.sessions.create(sessionParams);

    return res.status(200).json({ url: session.url });
  } catch (error) {
    console.error('[Stripe Checkout] Error creating checkout session:', error.message);
    return res.status(500).json({ error: 'Failed to create checkout session.' });
  }
}
