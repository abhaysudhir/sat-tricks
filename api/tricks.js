import { createClerkClient, verifyToken } from '@clerk/backend';
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadEnvLocal() {
  const path = join(__dirname, '..', '.env.local');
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
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ error: 'Supabase not configured', detail: 'API did not receive NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. For vercel dev, copy .env.local to .env or run: vercel env pull .env.local' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

    const authHeader = req.headers['authorization'] || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    let isPremium = false;
    let userId;
    try {
      const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
      userId = payload.sub;
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    console.log('[Billing] Checking subscription for user:', userId);
    console.log('[Billing] clerk.billing available:', !!clerk.billing);
    
    if (clerk.billing && typeof clerk.billing.getUserBillingSubscription === 'function') {
      try {
        const subscription = await clerk.billing.getUserBillingSubscription(userId);
        console.log('[Billing] Subscription response:', JSON.stringify(subscription, null, 2));
        
        if (subscription && (subscription.status === 'active' || subscription.status === 'past_due')) {
          const paidSubscriptionItem = subscription.subscriptionItems?.find(item => {
            const plan = item.plan;
            if (!plan) return false;
            const hasFee = plan.fee?.amount > 0 || plan.annualFee?.amount > 0;
            const isPremiumPlan = plan.name?.toLowerCase().includes('premium') || 
                                  plan.slug?.toLowerCase().includes('premium');
            return hasFee || isPremiumPlan;
          });
          isPremium = !!paidSubscriptionItem;
          console.log('[Billing] Found paid subscription item:', !!paidSubscriptionItem);
        } else {
          isPremium = false;
        }
        console.log('[Billing] isPremium set to:', isPremium);
      } catch (billingError) {
        const errorMessage = billingError.message || '';
        const errorStatus = billingError.status || billingError.clerkError?.status;
        console.log('[Billing] Error:', errorStatus, errorMessage);
        
        if (errorStatus === 404 || errorMessage.includes('not found') || errorMessage.includes('No subscription')) {
          isPremium = false;
        } else {
          console.error('[Billing] Unexpected error:', errorMessage);
          isPremium = false;
        }
      }
    } else {
      console.log('[Billing] Billing API not available, isPremium = false');
      isPremium = false;
    }

    const { limit, offset } = req.query || {};
    let limitNum = Number.parseInt(limit, 10);
    let offsetNum = Number.parseInt(offset, 10);
    if (!Number.isFinite(limitNum) || limitNum <= 0) {
      limitNum = null;
    }
    if (!Number.isFinite(offsetNum) || offsetNum < 0) {
      offsetNum = 0;
    }

    let query = supabase
      .from('tricks')
      .select('*')
      .order('created_at', { ascending: true });

    if (limitNum) {
      query = query.range(offsetNum, offsetNum + limitNum - 1);
    }

    const { data: rows, error } = await query;

    if (error) {
      return res.status(500).json({ error: 'Failed to load tricks', message: error.message });
    }

    const allTricks = (rows || []).map(row => ({
      trick_name: row.trick_name,
      title: row.title,
      source_link: row.source_link,
      timestamp: row.timestamp,
      timestamp_link: row.timestamp_link,
      subject: row.subject,
      category: row.category,
      subcategory: row.subcategory,
      is_spoiler: row.is_spoiler ?? false,
      is_premium: row.is_premium ?? true,
    }));

    const payload = allTricks.map(trick => {
      if (!trick.is_premium || isPremium) return trick;
      return {
        trick_name: trick.trick_name,
        subject: trick.subject,
        category: trick.category,
        subcategory: trick.subcategory,
        is_spoiler: trick.is_spoiler,
        locked: true,
      };
    });

    res.setHeader('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
    return res.status(200).json({ isPremium, tricks: payload });
  } catch (err) {
    return res.status(500).json({ error: 'API error', message: err.message, stack: process.env.NODE_ENV === 'development' ? err.stack : undefined });
  }
}
