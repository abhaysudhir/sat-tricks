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

function normalizePath(path) {
  if (typeof path !== 'string') return '/pricing';
  const trimmed = path.trim();
  if (!trimmed.startsWith('/')) return '/pricing';
  if (trimmed.startsWith('//')) return '/pricing';
  return trimmed;
}

function readReturnPath(req) {
  if (!req.body) return '/pricing';

  if (typeof req.body === 'object') {
    return normalizePath(req.body.returnPath);
  }

  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return normalizePath(parsed?.returnPath);
    } catch {
      return '/pricing';
    }
  }

  return '/pricing';
}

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
    console.error('[Stripe Portal] Auth error:', error.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const metadata = user.publicMetadata || {};
  let customerId = typeof metadata.stripeCustomerId === 'string'
    ? metadata.stripeCustomerId.trim()
    : null;
  const returnPath = readReturnPath(req);

  try {
    if (customerId) {
      try {
        const customer = await stripe.customers.retrieve(customerId);
        if (customer?.deleted) {
          customerId = null;
        }
      } catch {
        customerId = null;
      }
    }

    // Fallback: look up customer by primary email if we don't have a valid stored customer id
    if (!customerId) {
      const email = user.primaryEmailAddress?.emailAddress;
      if (!email) {
        return res.status(400).json({ error: 'No Stripe customer found for this account.' });
      }

      const customers = await stripe.customers.list({ email, limit: 1 });
      if (!customers.data.length) {
        return res.status(404).json({ error: 'No Stripe customer found for this account.' });
      }
      customerId = customers.data[0].id;

      // Persist resolved customer id for future portal opens.
      try {
        await clerk.users.updateUserMetadata(user.id, {
          publicMetadata: {
            stripeCustomerId: customerId,
          },
        });
      } catch (metadataError) {
        console.warn('[Stripe Portal] Could not persist stripeCustomerId:', metadataError.message);
      }
    }

    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const proto = req.headers['x-forwarded-proto'] || (host && host.startsWith('localhost') ? 'http' : 'https');
    const origin = host ? `${proto}://${host}` : (process.env.SITE_URL || 'http://localhost:3000');

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}${returnPath}`,
    });

    return res.status(200).json({ url: session.url });
  } catch (error) {
    console.error('[Stripe Portal] Error creating portal session:', error.message);
    return res.status(500).json({ error: 'Failed to create billing portal session.' });
  }
}
