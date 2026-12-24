import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';

const aliases = new Map([
  ['Two-variable data (models/scatterplots)', 'Two-variable data: Models and scatterplots'],
  ['Lines/angles/triangles', 'Lines, angles, and triangles'],
  ['Structure', 'Form, Structure, and Sense'],
]);

export function normalizeSubcategory(value) {
  return aliases.get(value) || value || null;
}

// Only these columns belong in a library response or its offline copy.
export function catalogEntry(row) {
  // Keep the original reference intact in Supabase. A replacement lesson
  // can supply media and notes, but never change the access level.
  const media = row.alternate_lesson?.timestamp_link ? row.alternate_lesson : row;
  return {
    trick_name: row.trick_name,
    subject: row.subject === 'English Reading & Writing' ? 'English' : row.subject,
    category: row.category,
    subcategory: normalizeSubcategory(row.subcategory),
    is_spoiler: row.is_spoiler === true,
    is_premium: row.is_premium !== false,
    title: media.title,
    source_link: media.source_link,
    timestamp: media.timestamp,
    timestamp_link: media.timestamp_link || media.source_link,
    ...(media.lesson ? { lesson: media.lesson } : {}),
  };
}

export function visibleTrick(row, premium) {
  const entry = catalogEntry(row);
  if (premium || !entry.is_premium) return entry;
  const { trick_name, subject, category, subcategory, is_spoiler } = entry;
  return { trick_name, subject, category, subcategory, is_spoiler, locked: true };
}

export function catalogPage(rows, { limit, offset } = {}) {
  const n = Number.parseInt(limit, 10);
  const start = Math.max(0, Number.parseInt(offset, 10) || 0);
  return rows.slice(start, n > 0 ? start + n : undefined);
}

export async function readLiveCatalog() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!url || !key) throw new Error('Server database configuration missing');
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const rows = [];
  const signal = AbortSignal.timeout(5500);
  do {
    const { data, error, count } = await db.from('tricks')
      .select('*', { count: 'exact' })
      .order('created_at').order('id')
      .range(rows.length, rows.length + 999)
      .abortSignal(signal);
    if (error || !data?.length) throw new Error('Catalog read failed');
    rows.push(...data.map(catalogEntry));
    if (rows.length >= count) return rows;
  } while (!signal.aborted);
  throw new Error('Catalog read timed out');
}

async function readSnapshot() {
  const raw = await readFile(new URL('./catalog-snapshot.json', import.meta.url), 'utf8');
  return JSON.parse(raw);
}

// Only the data source changes. Clerk checks and field filtering always run.
export async function readCatalog(live = readLiveCatalog, backup = readSnapshot) {
  try {
    const rows = await live();
    if (!Array.isArray(rows) || !rows.length) throw new Error('Catalog unavailable');
    return { source: 'supabase', rows };
  } catch {
    const rows = await backup();
    if (!Array.isArray(rows) || !rows.length) throw new Error('Catalog unavailable');
    return { source: 'snapshot', rows };
  }
}
