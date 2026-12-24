/**
 * One-time seed: reads tricks.json, assigns is_premium (20 Math + 20 English free),
 * and inserts into Supabase public.tricks.
 * Run: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-supabase.js
 * Or add those to .env.local and load them (e.g. dotenv or manual parse).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRICKS_PATH = path.join(root, 'tricks.json');
const FREE_PER_SUBJECT = 20;

// Load .env.local if present
const envPath = path.join(root, '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  });
}

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error('Set SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL and a server-only SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY');
  process.exit(1);
}

const tricks = JSON.parse(fs.readFileSync(TRICKS_PATH, 'utf8'));

const bySubject = { Math: {}, English: {} };
tricks.forEach((t, i) => {
  const subj = t.subject;
  if (!bySubject[subj]) bySubject[subj] = {};
  if (!bySubject[subj][t.category]) bySubject[subj][t.category] = [];
  bySubject[subj][t.category].push(i);
});

function allocateFree(counts, totalFree) {
  const total = counts.reduce((a, c) => a + c, 0);
  if (total === 0) return counts.map(() => 0);
  let slots = counts.map(c => Math.round((totalFree * c) / total));
  let sum = slots.reduce((a, b) => a + b, 0);
  while (sum !== totalFree) {
    const i = sum < totalFree ? slots.indexOf(Math.min(...slots)) : slots.indexOf(Math.max(...slots));
    slots[i] += sum < totalFree ? 1 : -1;
    sum = slots.reduce((a, b) => a + b, 0);
  }
  return slots;
}

const freeIndices = new Set();
for (const [subject, cats] of Object.entries(bySubject)) {
  const categories = Object.keys(cats);
  const counts = categories.map(cat => cats[cat].length);
  const freeSlots = allocateFree(counts, FREE_PER_SUBJECT);
  categories.forEach((cat, i) => {
    const indices = cats[cat];
    const nFree = Math.min(freeSlots[i], indices.length);
    for (let j = 0; j < nFree; j++) freeIndices.add(indices[j]);
  });
}

const rows = tricks.map((t, i) => ({
  trick_name: t.trick_name,
  title: t.title ?? null,
  source_link: t.source_link ?? null,
  timestamp: t.timestamp ?? null,
  timestamp_link: t.timestamp_link ?? null,
  subject: t.subject,
  category: t.category,
  subcategory: t.subcategory ?? null,
  is_spoiler: t.is_spoiler ?? false,
  is_premium: !freeIndices.has(i),
}));

const supabase = createClient(url, key, { auth: { persistSession: false } });

async function run() {
  const existing = await supabase.from('tricks').select('id', { count: 'exact', head: true });
  if (existing.error || existing.count !== 0) {
    console.error('Seeding requires a confirmed empty table. Resume a paused project without reseeding.');
    process.exitCode = 1;
    return;
  }
  const { data, error } = await supabase.from('tricks').insert(rows).select('id');
  if (error) {
    if (error.code === '23505') {
      console.error('Duplicate rows detected. Review the input and existing table before retrying.');
    }
    console.error('Insert failed:', error);
    process.exit(1);
  }
  console.log(`Seeded ${data?.length ?? rows.length} tricks to Supabase.`);
}

run();
