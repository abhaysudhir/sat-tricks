import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Load .env.local into process.env so local dev gets the key without Vercel
const envPath = path.join(root, '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
  });
}

const key = process.env.CLERK_PUBLISHABLE_KEY || '';
const out = `// Injected at build time from CLERK_PUBLISHABLE_KEY. Do not commit real keys.
window.CLERK_PUBLISHABLE_KEY = "${key.replace(/"/g, '\\"')}";
`;

fs.writeFileSync(path.join(root, 'clerk-config.js'), out, 'utf8');
console.log('Injected CLERK_PUBLISHABLE_KEY into clerk-config.js');
