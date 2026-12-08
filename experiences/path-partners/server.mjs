// Local preview server for the SYNK PATH partners page (public address /path/partners/).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PORT = 4305;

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
  '.mp4': 'video/mp4',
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

export function parseRange(header, size) {
  if (!header || typeof header !== 'string') return null;
  const trimmed = header.trim();
  if (!trimmed.startsWith('bytes=')) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(trimmed);
  if (!m) return null;
  if (size <= 0) return 'invalid';
  if (m[1] === '' && m[2] === '') return 'invalid';
  let start;
  let end;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= size || start > end) return 'invalid';
  return { start, end };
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
    const mime = MIME[ext] || 'application/octet-stream';
    const parsedRange = parseRange(req.headers.range, stat.size);
    if (parsedRange === 'invalid') {
      return send(res, 416, 'Range not satisfiable', {
        'Content-Range': `bytes */${stat.size}`,
        'Accept-Ranges': 'bytes',
        'X-Content-Type-Options': 'nosniff'
      });
    }
    if (parsedRange) {
      const { start, end } = parsedRange;
      res.writeHead(206, {
        'Content-Type': mime,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': String(end - start + 1),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      });
      if (req.method === 'HEAD') { res.end(); return; }
      const stream = fs.createReadStream(target.full, { start, end });
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': String(stat.size),
      'Accept-Ranges': 'bytes',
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

export function createPartnersServer(port = DEFAULT_PORT) {
  const server = http.createServer(handle);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const idx = process.argv.indexOf('--port');
  const port = idx !== -1 && process.argv[idx + 1] ? Number(process.argv[idx + 1]) : DEFAULT_PORT;
  createPartnersServer(port).then(() => {
    console.log(`SYNK PATH PARTNERS LIVE http://127.0.0.1:${port}/`);
  });
}
