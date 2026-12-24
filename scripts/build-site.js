import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { readLiveCatalog } from '../server/catalog.js';

// Publish a whitelist. Raw exports, maintenance scripts, and the function's
// private recovery copy must never be served from the static site.
const files = [
  'index.html', 'app.js', 'styles.css',
  'sign-up/index.html', 'log-in/index.html', 'tricks/index.html',
  'tricks/styles.css', 'pricing/index.html', 'public/demo.gif', 'public/logo.png',
];
for (const file of files) {
  const output = 'dist/' + file;
  await mkdir(dirname(output), { recursive: true });
  await copyFile(file, output);
}

// Fail a production build on an incomplete export. The prior deployment keeps
// its verified recovery copy even if Supabase is paused during a redeploy.
const snapshot = process.env.VERCEL_ENV === 'production' ? await readLiveCatalog() : [];
if (process.env.VERCEL_ENV === 'production' &&
    (snapshot.length < 140 || snapshot.filter(t => !t.is_premium).length < 40 ||
     snapshot.some(t => !t.trick_name || !t.timestamp_link))) {
  throw new Error('Incomplete catalog. Keeping the previous deployment.');
}
await writeFile('server/catalog-snapshot.json', JSON.stringify(snapshot), {mode: 0o600});
console.log('Static site assembled. Private backup entries:', snapshot.length);
