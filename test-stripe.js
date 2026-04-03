import Stripe from 'stripe';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const path = join(__dirname, '.env.local');
let secret = process.env.STRIPE_SECRET_KEY;
if (existsSync(path)) {
  const content = readFileSync(path, 'utf8');
  content.split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m && m[1].trim() === 'STRIPE_SECRET_KEY') {
      secret = m[2].trim().replace(/^["']|["']$/g, '');
    }
  });
}
const stripe = new Stripe(secret);
const prices = await stripe.prices.list({ product: 'prod_UGYUE7w5chpDkg', active: true });
console.log(JSON.stringify(prices.data, null, 2));
