import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRICKS_PATH = path.join(root, 'tricks.json');
const OUT_PATH = path.join(root, '_tricks_data.json');

const FREE_PER_SUBJECT = 20;

const tricks = JSON.parse(fs.readFileSync(TRICKS_PATH, 'utf8'));

// Group by subject then category; store original indices so we preserve order.
const bySubject = { Math: {}, English: {} };
tricks.forEach((t, i) => {
  const subj = t.subject;
  if (!bySubject[subj]) bySubject[subj] = {};
  if (!bySubject[subj][t.category]) bySubject[subj][t.category] = [];
  bySubject[subj][t.category].push(i);
});

// Allocate free slots across categories proportionally (sum = FREE_PER_SUBJECT).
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

// First N indices in each (subject, category) are free.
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

const out = tricks.map((t, i) => ({ ...t, is_premium: !freeIndices.has(i) }));

fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2), 'utf8');
const freeCount = out.filter(t => !t.is_premium).length;
const mathFree = out.filter(t => !t.is_premium && t.subject === 'Math').length;
const engFree = out.filter(t => !t.is_premium && t.subject === 'English').length;
console.log(`Wrote _tricks_data.json: ${freeCount} free (${mathFree} Math, ${engFree} English), ${out.length - freeCount} premium.`);
