import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT || '3000', 10);

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

async function handleApiTricks(req, res) {
  const mod = await import('./api/tricks.js');
  const handler = mod.default;
  res.setHeader = res.setHeader.bind(res);
  const fakeRes = {
    _statusCode: 200,
    _headers: {},
    _body: null,
    setHeader(k, v) { res.setHeader(k, v); },
    status(code) { this._statusCode = code; return this; },
    json(data) { this._body = JSON.stringify(data); this._done = true; return this; },
    end() { this._done = true; return this; },
  };
  try {
    await handler(req, fakeRes);
  } catch (err) {
    fakeRes._statusCode = 500;
    fakeRes._body = JSON.stringify({ error: err.message });
  }
  res.writeHead(fakeRes._statusCode, { 'Content-Type': 'application/json' });
  res.end(fakeRes._body || '');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === '/api/tricks') {
    req.query = Object.fromEntries(url.searchParams);
    return handleApiTricks(req, res);
  }

  let filePath = path.join(__dirname, url.pathname);
  if (url.pathname.endsWith('/')) filePath = path.join(filePath, 'index.html');

  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch {}

  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  try {
    const data = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
});

server.listen(PORT, () => {
  console.log(`Dev server running at http://localhost:${PORT}`);
});
