import { createClerkClient, verifyToken } from '@clerk/backend';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  let isPremium = false;
  let debug = null;
  if (token) {
    try {
      const { sub: userId } = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
      const user = await clerk.users.getUser(userId);
      const p = user.publicMetadata?.premium;
      isPremium = p === true || p === 'true';
      // Temporary: so you can see what Clerk returns (check Network tab → api/tricks response)
      debug = { userId, publicMetadata: user.publicMetadata, premiumValue: p, isPremium };
    } catch (err) {
      debug = { error: err.message || String(err) };
    }
  }

  const tricksPath = join(__dirname, '..', '_tricks_data.json');
  const allTricks = JSON.parse(readFileSync(tricksPath, 'utf8'));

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

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ isPremium, tricks: payload, debug });
}
