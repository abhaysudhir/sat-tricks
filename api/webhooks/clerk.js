import { createClerkClient, verifyWebhook } from '@clerk/backend';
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

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, svix-id, svix-timestamp, svix-signature');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('CLERK_WEBHOOK_SECRET not configured');
    return res.status(500).json({ error: 'Webhook secret not configured' });
  }

  try {
    const payload = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const headers = {
      'svix-id': req.headers['svix-id'],
      'svix-timestamp': req.headers['svix-timestamp'],
      'svix-signature': req.headers['svix-signature'],
    };

    let event;
    try {
      event = await verifyWebhook(payload, headers, webhookSecret);
    } catch (err) {
      console.error('Webhook verification failed:', err.message);
      return res.status(400).json({ error: 'Invalid webhook signature' });
    }

    const { type, data } = event;

    switch (type) {
      case 'commerce.subscription.created':
        console.log('Subscription created:', {
          userId: data.user_id,
          subscriptionId: data.id,
          status: data.status,
          planId: data.plan_id,
        });
        break;

      case 'commerce.subscription.updated':
        console.log('Subscription updated:', {
          userId: data.user_id,
          subscriptionId: data.id,
          status: data.status,
        });
        break;

      case 'commerce.subscription.canceled':
        console.log('Subscription canceled:', {
          userId: data.user_id,
          subscriptionId: data.id,
        });
        break;

      case 'commerce.payment_attempt.succeeded':
        console.log('Payment succeeded:', {
          userId: data.user_id,
          amount: data.amount,
          currency: data.currency,
        });
        break;

      case 'commerce.payment_attempt.failed':
        console.log('Payment failed:', {
          userId: data.user_id,
          amount: data.amount,
          failureReason: data.failure_reason,
        });
        break;

      default:
        console.log(`Unhandled webhook event: ${type}`);
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('Webhook handler error:', err);
    return res.status(500).json({ error: 'Webhook handler error' });
  }
}
