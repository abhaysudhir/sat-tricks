import * as esbuild from 'esbuild';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

await esbuild.build({
  entryPoints: [path.join(__dirname, 'posthog-entry.js')],
  bundle: true,
  format: 'iife',
  globalName: '__posthog_init__',
  outfile: path.join(root, 'dist', 'posthog-bundle.js'),
  platform: 'browser',
  target: ['es2020'],
});

console.log('Built posthog-bundle.js');
