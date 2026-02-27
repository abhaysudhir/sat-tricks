import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.join(__dirname, '..');

function loadEnvLocal() {
  const envPath = path.join(root, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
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

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error(
    'Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and one of: SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY'
  );
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

function makeSignature(row) {
  return JSON.stringify({
    trick_name: row.trick_name,
    title: row.title,
    source_link: row.source_link,
    timestamp: row.timestamp,
    timestamp_link: row.timestamp_link,
    subject: row.subject,
    category: row.category,
    subcategory: row.subcategory,
    is_spoiler: row.is_spoiler ?? false,
  });
}

async function main() {
  console.log('Loading tricks from Supabase…');
  const { data, error } = await supabase.from('tricks').select('*');
  if (error) {
    console.error('Failed to load tricks:', error);
    process.exit(1);
  }

  console.log(`Fetched ${data.length} tricks from Supabase.`);

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupName = `supabase_tricks_backup_${ts}.json`;
  const backupPath = path.join(root, backupName);
  fs.writeFileSync(backupPath, JSON.stringify(data, null, 2), 'utf8');
  console.log(`Backup written to ${backupName}`);

  const seen = new Map();
  const duplicateIds = [];

  for (const row of data) {
    const sig = makeSignature(row);
    if (!seen.has(sig)) {
      seen.set(sig, row.id);
    } else {
      duplicateIds.push(row.id);
    }
  }

  console.log(`Detected ${duplicateIds.length} duplicate rows (keeping the first of each group).`);

  if (duplicateIds.length === 0) {
    console.log('No duplicates to delete.');
    return;
  }

  console.log('Deleting duplicate rows…');
  const { error: delError, count } = await supabase
    .from('tricks')
    .delete({ count: 'exact' })
    .in('id', duplicateIds);

  if (delError) {
    console.error('Failed to delete duplicates:', delError);
    process.exit(1);
  }

  console.log(`Deleted ${count ?? duplicateIds.length} duplicate rows.`);
}

main();

