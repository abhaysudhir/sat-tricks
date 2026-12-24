import { receiptForUser, siteOrigin, verifiedEmail } from '../../server/billing.js';
import Stripe from 'stripe';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { existsSync } from 'node:fs';
const envPath = new URL('../../.env.local', import.meta.url);
if (existsSync(envPath)) process.loadEnvFile(envPath);

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const clerkSecretKey = process.env.CLERK_SECRET_KEY;

const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;
const clerk = clerkSecretKey ? createClerkClient({ secretKey: clerkSecretKey }) : null;

function readOptions(req) {
  if (typeof req.body !== 'string') return req.body || {};
  try {
    return JSON.parse(req.body) || {};
  } catch {
    return {};
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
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
    console.error('[Stripe Portal] Auth error:', error.code || error.name);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const metadata = user.publicMetadata || {};
  let customerId = typeof metadata.stripeCustomerId === 'string'
    ? metadata.stripeCustomerId.trim()
    : null;
  const options = readOptions(req);
  const returnPath = options.returnPath === '/tricks' ? '/tricks' : '/pricing';

  try {
    if (stripeSecretKey.startsWith('sk_live_') !== clerkSecretKey.startsWith('sk_live_')) {
      return res.status(503).json({ error: 'Billing is not configured.' });
    }
    if (options.action === 'receipt') {
      const url = await receiptForUser(stripe, user);
      if (!url) return res.status(404).json({ error: 'A receipt is not available for this purchase.' });
      return res.status(200).json({ url });
    }
    if (customerId) {
      try {
        const customer = await stripe.customers.retrieve(customerId);
        if (customer?.deleted || customer.email?.toLowerCase() !== verifiedEmail(user)?.toLowerCase()) {
          customerId = null;
        }
      } catch (error) {
        if (error.code !== 'resource_missing') throw error;
        customerId = null;
      }
    }

    // Fallback: look up customer by primary email if we don't have a valid stored customer id
    if (!customerId) {
      const email = verifiedEmail(user);
      if (!email) {
        return res.status(400).json({ error: 'No Stripe customer found for this account.' });
      }

      const customers = await stripe.customers.list({ email, limit: 2 });
      if (customers.data.length !== 1) {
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
        console.warn('[Stripe Portal] Could not persist stripeCustomerId:', metadataError.code || metadataError.name);
      }
    }

    const origin = siteOrigin(req);

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}${returnPath}`,
    });

    return res.status(200).json({ url: session.url });
  } catch (error) {
    console.error('[Stripe Portal] Error creating portal session:', error.code || error.name);
    return res.status(500).json({ error: 'Failed to create billing portal session.' });
  }
}
