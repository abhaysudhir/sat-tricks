import Stripe from 'stripe';
import { createClerkClient } from '@clerk/backend';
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

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

export const config = {
  api: {
    bodyParser: false,
  },
};

async function buffer(readable) {
  const chunks = [];
  for await (const chunk of readable) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function findClerkUserByEmail(email) {
  try {
    const users = await clerk.users.getUserList({
      emailAddress: [email],
    });
    return users.data?.[0] || null;
  } catch (error) {
    console.error('[Webhook] Error finding user by email:', error.message);
    return null;
  }
}

async function updateUserPremiumStatus(userId, isPremium, subscriptionData = {}) {
  try {
    await clerk.users.updateUserMetadata(userId, {
      publicMetadata: {
        premium: isPremium,
        stripeCustomerId: subscriptionData.customerId || null,
        stripeSubscriptionId: subscriptionData.subscriptionId || null,
        subscriptionStatus: subscriptionData.status || null,
        subscribedAt: isPremium ? new Date().toISOString() : null,
      },
    });
    console.log(`[Webhook] Updated user ${userId} premium status to ${isPremium}`);
    return true;
  } catch (error) {
    console.error('[Webhook] Error updating user metadata:', error.message);
    return false;
  }
}

export default async function handler(req, res) {
  console.log('[Webhook] Stripe webhook called, method:', req.method);
  
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  console.log('[Webhook] Webhook secret configured:', !!webhookSecret);
  
  if (!webhookSecret) {
    console.error('[Webhook] STRIPE_WEBHOOK_SECRET not configured');
    return res.status(500).json({ error: 'Webhook secret not configured' });
  }

  const signature = req.headers['stripe-signature'];
  console.log('[Webhook] Signature present:', !!signature);
  
  if (!signature) {
    return res.status(400).json({ error: 'Missing stripe-signature header' });
  }

  let event;
  try {
    const buf = await buffer(req);
    console.log('[Webhook] Body length:', buf.length);
    event = stripe.webhooks.constructEvent(buf, signature, webhookSecret);
  } catch (err) {
    console.error('[Webhook] Signature verification failed:', err.message);
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  console.log(`[Webhook] ✓ Received event: ${event.type}`);

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        console.log('[Webhook] Checkout completed:', session.id);

        if (session.mode === 'subscription' && session.customer_email) {
          const user = await findClerkUserByEmail(session.customer_email);
          if (user) {
            await updateUserPremiumStatus(user.id, true, {
              customerId: session.customer,
              subscriptionId: session.subscription,
              status: 'active',
            });
          } else {
            console.warn('[Webhook] No Clerk user found for email:', session.customer_email);
          }
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object;
        console.log('[Webhook] Subscription updated:', subscription.id, 'Status:', subscription.status);

        const customer = await stripe.customers.retrieve(subscription.customer);
        if (customer.email) {
          const user = await findClerkUserByEmail(customer.email);
          if (user) {
            const isActive = ['active', 'trialing'].includes(subscription.status);
            await updateUserPremiumStatus(user.id, isActive, {
              customerId: subscription.customer,
              subscriptionId: subscription.id,
              status: subscription.status,
            });
          }
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object;
        console.log('[Webhook] Subscription canceled:', subscription.id);

        const customer = await stripe.customers.retrieve(subscription.customer);
        if (customer.email) {
          const user = await findClerkUserByEmail(customer.email);
          if (user) {
            await updateUserPremiumStatus(user.id, false, {
              customerId: subscription.customer,
              subscriptionId: subscription.id,
              status: 'canceled',
            });
          }
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object;
        console.log('[Webhook] Payment failed for subscription:', invoice.subscription);
        break;
      }

      default:
        console.log(`[Webhook] Unhandled event type: ${event.type}`);
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('[Webhook] Handler error:', error);
    return res.status(500).json({ error: 'Webhook handler failed' });
  }
}
