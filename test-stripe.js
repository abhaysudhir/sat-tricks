import Stripe from 'stripe';
import { existsSync } from 'node:fs';
import { billingProducts, lifetimePrice } from './server/billing.js';

const env = new URL('./.env.local', import.meta.url);
if (existsSync(env)) process.loadEnvFile(env);
const key = process.env.STRIPE_SECRET_KEY;
if (!key) throw new Error('Set STRIPE_SECRET_KEY for the intended environment.');
const live = key.startsWith('sk_live_');
const stripe = new Stripe(key);
const product = await stripe.products.retrieve(billingProducts(live).lifetime, {
  expand: ['default_price'],
});
lifetimePrice(product);
console.log(live ? 'Production' : 'Sandbox', 'default price verified at USD 19, one time.');
