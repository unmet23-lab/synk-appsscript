// Local preview server for the SYNK PATH live VR lobby (public address /path/vr/).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PORT = 4299;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

/** Map a URL path to a file inside this folder: { full }, { forbidden } or { notFound }. */
export function resolveRequestPath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return { forbidden: true };
  }
  if (decoded.includes('\0')) return { forbidden: true };
  if (decoded.split(/[\\/]+/).some((seg) => seg === '..')) return { forbidden: true };
  let rel = decoded.replace(/^\/+/, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const full = path.resolve(ROOT, rel);
  const fromRoot = path.relative(ROOT, full);
  if (fromRoot.startsWith('..') || path.isAbsolute(fromRoot)) return { forbidden: true };
  // Tests and notes stay off the preview.
  if (/^(tests|node_modules)([\\/]|$)/.test(fromRoot)) return { notFound: true };
  return { full };
}

function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    return;
  }
  const cleanUrl = (req.url || '/').split('?')[0].split('#')[0];
  if (cleanUrl === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  const target = resolveRequestPath(cleanUrl);
  if (target.forbidden) return send(res, 403, 'Forbidden');
  if (target.notFound) return send(res, 404, 'Not found');
  fs.stat(target.full, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(target.full).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': String(stat.size),
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(target.full);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}

export function createHubServer(port = DEFAULT_PORT) {
  const server = http.createServer(handle);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const idx = process.argv.indexOf('--port');
  const port = idx !== -1 && process.argv[idx + 1] ? Number(process.argv[idx + 1]) : DEFAULT_PORT;
  createHubServer(port).then(() => {
    console.log(`SYNK PATH VR LOBBY: http://127.0.0.1:${port}/`);
  });
}
