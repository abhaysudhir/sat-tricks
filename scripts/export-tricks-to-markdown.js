/**
 * Fetches all tricks from Supabase and exports them to a single markdown file.
 * Uses the official SAT topic hierarchy (English Reading & Writing, Math).
 * Run: node scripts/export-tricks-to-markdown.js
 */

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
  content.split('\n').forEach((line) => {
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

// Official SAT topic hierarchy with question counts
const HIERARCHY = {
  'English Reading & Writing': {
    total: 1587,
    categories: {
      'Craft and Structure': {
        total: 412,
        subcategories: [
          ['Cross-Text Connections', 56],
          ['Text Structure and Purpose', 130],
          ['Words in Context', 226],
        ],
      },
      'Expression of Ideas': {
        total: 343,
        subcategories: [
          ['Rhetorical Synthesis', 182],
          ['Transitions', 161],
        ],
      },
      'Information and Ideas': {
        total: 475,
        subcategories: [
          ['Central Ideas and Details', 116],
          ['Command of Evidence', 242],
          ['Inferences', 117],
        ],
      },
      'Standard English Conventions': {
        total: 357,
        subcategories: [
          ['Boundaries', 180],
          ['Form, Structure, and Sense', 177],
        ],
      },
    },
  },
  Math: {
    total: 1700,
    categories: {
      Algebra: {
        total: 569,
        subcategories: [
          ['Linear equations in one variable', 106],
          ['Linear functions', 152],
          ['Linear equations in two variables', 126],
          ['Systems of two linear equations in two variables', 112],
          ['Linear inequalities in one or two variables', 73],
        ],
      },
      'Advanced Math': {
        total: 479,
        subcategories: [
          ['Equivalent expressions', 102],
          ['Nonlinear equations in one variable and systems of equations in two variables', 148],
          ['Nonlinear functions', 229],
        ],
      },
      'Problem-Solving and Data Analysis': {
        total: 383,
        subcategories: [
          ['Ratios, rates, proportional relationships, and units', 86],
          ['Percentages', 78],
          ['One-variable data: Distributions and measures of center and spread', 74],
          ['Two-variable data: Models and scatterplots', 63],
          ['Probability and conditional probability', 46],
          ['Inference from sample statistics and margin of error', 25],
          ['Evaluating statistical claims: Observational studies and experiments', 11],
        ],
      },
      'Geometry and Trigonometry': {
        total: 269,
        subcategories: [
          ['Area and volume', 86],
          ['Lines, angles, and triangles', 79],
          ['Right triangles and trigonometry', 54],
          ['Circles', 50],
        ],
      },
    },
  },
};

// Normalize DB subcategory names to canonical hierarchy names
const SUBCAT_ALIASES = {
  'Two-variable data (models/scatterplots)': 'Two-variable data: Models and scatterplots',
  'Lines/angles/triangles': 'Lines, angles, and triangles',
  Structure: 'Form, Structure, and Sense', // English "Structure" -> Form, Structure, and Sense
};

function normalizeSubcategory(sub) {
  if (!sub) return null;
  return SUBCAT_ALIASES[sub] || sub;
}

function formatTrick(trick) {
  const lines = [];
  lines.push(`##### ${trick.trick_name}`);
  if (trick.title) lines.push(`**Source:** ${trick.title}`);
  if (trick.source_link) {
    const link = trick.timestamp_link || trick.source_link;
    lines.push(`**Link:** [${link}](${link})`);
  }
  if (trick.timestamp) lines.push(`**Timestamp:** ${trick.timestamp}`);
  if (trick.is_spoiler) lines.push(`*(spoiler)*`);
  lines.push('');
  return lines.join('\n');
}

function placeTrick(trick, buckets) {
  const subject = trick.subject === 'English' ? 'English Reading & Writing' : trick.subject;
  const category = trick.category;
  const subcategory = normalizeSubcategory(trick.subcategory);

  if (!buckets[subject]) buckets[subject] = {};
  if (!buckets[subject][category]) buckets[subject][category] = {};
  const subKey = subcategory || '__uncategorized__';
  if (!buckets[subject][category][subKey]) buckets[subject][category][subKey] = [];
  buckets[subject][category][subKey].push(trick);
}

async function main() {
  console.log('Fetching tricks from Supabase…');
  const { data, error } = await supabase.from('tricks').select('*');

  if (error) {
    console.error('Failed to fetch tricks:', error);
    process.exit(1);
  }

  console.log(`Fetched ${data.length} tricks.`);

  const buckets = {};
  for (const t of data) {
    placeTrick(t, buckets);
  }

  const md = [];
  md.push('# SAT Tricks');
  md.push('');
  md.push(`*Exported ${data.length} tricks from Supabase on ${new Date().toISOString().split('T')[0]}*`);
  md.push('');

  for (const [subject, subjectData] of Object.entries(HIERARCHY)) {
    md.push(`## ${subject}`);
    md.push('');
    md.push(`*${subjectData.total} questions — All Topics*`);
    md.push('');

    for (const [category, catData] of Object.entries(subjectData.categories)) {
      md.push(`### ${category}`);
      md.push('');
      md.push(`*${catData.total} questions*`);
      md.push('');

      for (const [subcategory, qCount] of catData.subcategories) {
        const tricks = buckets[subject]?.[category]?.[subcategory] || [];
        if (tricks.length === 0) continue;

        md.push(`#### ${subcategory}`);
        md.push('');
        md.push(`*${qCount} questions*`);
        md.push('');

        for (const trick of tricks.sort((a, b) => a.trick_name.localeCompare(b.trick_name))) {
          md.push(formatTrick(trick));
        }
      }

      // Tricks with no matching subcategory (or uncategorized)
      const uncategorized = buckets[subject]?.[category]?.['__uncategorized__'] || [];
      if (uncategorized.length > 0) {
        md.push(`#### Other`);
        md.push('');
        for (const trick of uncategorized.sort((a, b) => a.trick_name.localeCompare(b.trick_name))) {
          md.push(formatTrick(trick));
        }
      }
    }
  }

  const outPath = path.join(root, 'tricks-export.md');
  fs.writeFileSync(outPath, md.join('\n'), 'utf8');
  console.log(`Written to ${outPath}`);
}

main();
