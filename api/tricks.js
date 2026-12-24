import { createClerkClient, verifyToken } from '@clerk/backend';
import { existsSync } from 'node:fs';
import { hasPremium } from '../server/billing.js';
import { catalogPage, readCatalog, visibleTrick } from '../server/catalog.js';

const envPath = new URL('../.env.local', import.meta.url);
if (existsSync(envPath)) process.loadEnvFile(envPath);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  let isPremium = false;
  const auth = req.headers.authorization;
  if (auth) {
    const secretKey = process.env.CLERK_SECRET_KEY;
    let userId;
    try {
      const token = auth.match(/^Bearer (\S+)$/i)?.[1];
      if (!token) throw new Error('Missing token');
      const payload = await verifyToken(token, { secretKey });
      userId = payload.sub;
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    try {
      const clerk = createClerkClient({ secretKey });
      const user = await clerk.users.getUser(userId);
      isPremium = hasPremium(user);
    } catch {
      return res.status(503).json({ error: 'Could not check access. Please retry.' });
    }
  }

  try {
    const { rows, source } = await readCatalog();
    res.setHeader('X-Catalog-Source', source);
    if (source === 'snapshot') console.warn('Serving the private catalog backup');
    const tricks = catalogPage(rows, req.query).map(row => visibleTrick(row, isPremium));
    return res.status(200).json({ isPremium, tricks });
  } catch {
    return res.status(503).json({ error: 'The library is temporarily unavailable.' });
  }
}
