/**
 * Inserts tricks from tricks_non_duplicates.json into Supabase.
 * Uses same env as seed-supabase.js. New tricks are inserted as is_premium: true.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const INPUT_PATH = path.join(root, 'tricks_non_duplicates.json');
const envPath = path.join(root, '.env.local');

if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach((line) => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  });
}

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error(
    'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or anon key) in .env.local'
  );
  process.exit(1);
}

const tricks = JSON.parse(fs.readFileSync(INPUT_PATH, 'utf8'));
if (!Array.isArray(tricks) || tricks.length === 0) {
  console.log('No tricks to insert in tricks_non_duplicates.json');
  process.exit(0);
}

const rows = tricks.map((t) => ({
  trick_name: t.trick_name,
  title: t.title ?? null,
  source_link: t.source_link ?? null,
  timestamp: t.timestamp ?? null,
  timestamp_link: t.timestamp_link ?? null,
  subject: t.subject,
  category: t.category,
  subcategory: t.subcategory ?? null,
  is_spoiler: t.is_spoiler ?? false,
  is_premium: t.is_premium ?? true,
}));

const supabase = createClient(url, key, { auth: { persistSession: false } });

async function run() {
  const { data, error } = await supabase.from('tricks').insert(rows).select('id');
  if (error) {
    console.error('Insert failed:', error.message);
    process.exit(1);
  }
  console.log(`Inserted ${data?.length ?? rows.length} tricks into Supabase.`);
}

run();
