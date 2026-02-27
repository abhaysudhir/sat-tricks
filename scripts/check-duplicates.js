/**
 * Compares a candidate tricks JSON file against existing tricks (tricks.json).
 * Outputs which candidates are NOT duplicates (exact or same-topic).
 *
 * Duplicate rules:
 * - Exact: same source_link + timestamp (same video moment).
 * - Same-topic: same subject, category, subcategory + similar trick_name
 *   (normalized name match or high word overlap).
 *
 * Usage: node scripts/check-duplicates.js [path-to-candidates.json]
 * Default path: ../output_tricks (2).json (or pass full path)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const EXISTING_PATH = path.join(ROOT, 'tricks.json');

// Normalize for comparison
function norm(s) {
  return (s ?? '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
}

function normName(name) {
  return norm(name).replace(/[^\w\s]/g, ' ');
}

// Word-set similarity (Jaccard-like): share / union
function wordSimilarity(a, b) {
  const wa = new Set(normName(a).split(/\s+/).filter(Boolean));
  const wb = new Set(normName(b).split(/\s+/).filter(Boolean));
  if (wa.size === 0 && wb.size === 0) return 1;
  if (wa.size === 0 || wb.size === 0) return 0;
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter++;
  return inter / (wa.size + wb.size - inter);
}

function exactKey(t) {
  return `${(t.source_link || '').trim()}|${(t.timestamp || '').trim()}`;
}

function topicKey(t) {
  return `${norm(t.subject)}|${norm(t.category)}|${norm(t.subcategory)}`;
}

function loadJson(p) {
  const raw = fs.readFileSync(p, 'utf8');
  return JSON.parse(raw);
}

function loadCsv(p) {
  const raw = fs.readFileSync(p, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row = {};
    headers.forEach((h, j) => {
      row[h] = values[j] ?? '';
    });
    rows.push(row);
  }
  return rows;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if ((c === ',' && !inQuotes) || c === '\n' || c === '\r') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur.trim());
  return out;
}

function loadCandidates(p) {
  const ext = path.extname(p).toLowerCase();
  if (ext === '.csv') return loadCsv(p);
  const data = loadJson(p);
  return Array.isArray(data) ? data : [data];
}

function main() {
  const candidatePath = process.argv[2]
    ? path.resolve(process.cwd(), process.argv[2])
    : path.join(ROOT, 'output_tricks (2).json');

  if (!fs.existsSync(candidatePath)) {
    console.error('File not found:', candidatePath);
    console.error('Usage: node scripts/check-duplicates.js <path-to-candidates.json|.csv>');
    process.exit(1);
  }

  const existing = loadJson(EXISTING_PATH);
  let candidates = loadCandidates(candidatePath);

  // Dedupe within candidates by (source_link, timestamp)
  const seenKey = new Set();
  const dedupedCandidates = candidates.filter((t) => {
    const k = exactKey(t);
    if (seenKey.has(k)) return false;
    seenKey.add(k);
    return true;
  });

  const exactKeys = new Set(existing.map(exactKey));
  const topicToNames = new Map();
  for (const t of existing) {
    const key = topicKey(t);
    if (!topicToNames.has(key)) topicToNames.set(key, []);
    topicToNames.get(key).push({ name: t.trick_name, norm: normName(t.trick_name) });
  }

  const SIMILARITY_THRESHOLD = 0.5;

  const duplicates = [];
  const nonDuplicates = [];

  for (const t of dedupedCandidates) {
    const exKey = exactKey(t);
    if (exactKeys.has(exKey)) {
      duplicates.push({ trick: t, reason: 'exact', match: exKey });
      continue;
    }

    const tKey = topicKey(t);
    const existingInTopic = topicToNames.get(tKey) || [];
    const newName = normName(t.trick_name);
    let sameTopic = false;
    for (const { name, norm: existingNorm } of existingInTopic) {
      if (existingNorm === newName) {
        sameTopic = true;
        break;
      }
      if (wordSimilarity(t.trick_name, name) >= SIMILARITY_THRESHOLD) {
        sameTopic = true;
        break;
      }
    }
    if (sameTopic) {
      duplicates.push({ trick: t, reason: 'same-topic', topicKey: tKey });
      continue;
    }

    nonDuplicates.push(t);
  }

  // Report
  console.log('--- Duplicate check ---');
  console.log('Existing tricks (tricks.json):', existing.length);
  console.log('Candidate tricks (after removing in-file dupes):', dedupedCandidates.length);
  console.log('Duplicates (exact + same-topic):', duplicates.length);
  console.log('Non-duplicates (safe to add):', nonDuplicates.length);
  console.log('');

  const exactDupes = duplicates.filter((d) => d.reason === 'exact');
  const topicDupes = duplicates.filter((d) => d.reason === 'same-topic');
  if (exactDupes.length) {
    console.log('Exact duplicates (same video + timestamp):', exactDupes.length);
    exactDupes.slice(0, 5).forEach((d) => console.log('  -', d.trick.trick_name, d.trick.timestamp));
    if (exactDupes.length > 5) console.log('  ... and', exactDupes.length - 5, 'more');
    console.log('');
  }
  if (topicDupes.length) {
    console.log('Same-topic duplicates (similar name in same category):', topicDupes.length);
    topicDupes.slice(0, 10).forEach((d) => console.log('  -', d.trick.trick_name));
    if (topicDupes.length > 10) console.log('  ... and', topicDupes.length - 10, 'more');
    console.log('');
  }

  const outPath = path.join(ROOT, 'tricks_non_duplicates.json');
  fs.writeFileSync(outPath, JSON.stringify(nonDuplicates, null, 2), 'utf8');
  console.log('Wrote non-duplicate tricks to:', outPath);
  console.log('Total non-duplicates:', nonDuplicates.length);
}

main();
