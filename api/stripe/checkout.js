import { billingProducts, hasPremium, lifetimePrice, siteOrigin, verifiedEmail } from '../../server/billing.js';
import Stripe from 'stripe';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { existsSync } from 'node:fs';
const envPath = new URL('../../.env.local', import.meta.url);
if (existsSync(envPath)) process.loadEnvFile(envPath);

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const clerkSecretKey = process.env.CLERK_SECRET_KEY;

const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;
const clerk = clerkSecretKey ? createClerkClient({ secretKey: clerkSecretKey }) : null;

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
    console.error('[Stripe Checkout] Auth error:', error.code || error.name);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const metadata = user.publicMetadata || {};
  const customerId = typeof metadata.stripeCustomerId === 'string'
    ? metadata.stripeCustomerId.trim()
    : null;

  try {
    if (hasPremium(user)) return res.status(409).json({ error: 'You already have full access.' });
    const email = verifiedEmail(user);
    if (!email) return res.status(403).json({ error: 'Verify your email before checkout.' });
    const live = stripeSecretKey.startsWith('sk_live_');
    if (live !== clerkSecretKey.startsWith('sk_live_')) throw new Error('Billing and auth environments differ');
    const product = await stripe.products.retrieve(billingProducts(live).lifetime, { expand: ['default_price'] });
    const priceId = lifetimePrice(product);

    const origin = siteOrigin(req);

    const sessionParams = {
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'payment',
      client_reference_id: user.id,
      metadata: { clerk_user_id: user.id },
      success_url: `${origin}/pricing?success=true`,
      cancel_url: `${origin}/pricing?canceled=true`,
    };

    if (customerId) {
      sessionParams.customer = customerId;
    } else {
      sessionParams.customer_email = email;
      sessionParams.customer_creation = 'always';
    }

    const session = await stripe.checkout.sessions.create(sessionParams);

    return res.status(200).json({ url: session.url });
  } catch (error) {
    console.error('[Stripe Checkout] Error creating checkout session:', error.code || error.name);
    return res.status(500).json({ error: 'Failed to create checkout session.' });
  }
}
