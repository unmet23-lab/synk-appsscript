import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Read-only mounts of the on-device Korean speech assets that already live in ../path-vr/.
// Keeping the same interview/models/vendor siblings lets whisper-worker.mjs resolve ../models and ../vendor unchanged.
const SPEECH_MOUNTS = {
  '/speech/interview/': path.resolve(ROOT, '../path-vr/interview'),
  '/speech/models/': path.resolve(ROOT, '../path-vr/models'),
  '/speech/vendor/': path.resolve(ROOT, '../path-vr/vendor')
};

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
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.bin': 'application/octet-stream'
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

/** Resolve a URL path inside base; null when it would leave base. */
function inside(base, rel) {
  const full = path.resolve(base, rel);
  const fromBase = path.relative(base, full);
  if (fromBase.startsWith('..') || path.isAbsolute(fromBase)) return null;
  return full;
}

export function resolveRequestPath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return { forbidden: true };
  }
  if (decoded.includes('\0')) return { forbidden: true };
  // Reject any traversal segment outright, before normalisation can hide it.
  if (decoded.split(/[\\/]+/).some((seg) => seg === '..')) return { forbidden: true };
  for (const [prefix, base] of Object.entries(SPEECH_MOUNTS)) {
    if (decoded.startsWith(prefix)) {
      const full = inside(base, decoded.slice(prefix.length));
      return full ? { full } : { forbidden: true };
    }
  }
  if (decoded === '/speech' || decoded.startsWith('/speech/')) return { notFound: true };
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const full = inside(ROOT, rel);
  return full ? { full } : { forbidden: true };
}

/** Parse a single "bytes=a-b" range. Returns {start,end}, 'invalid' (416) or null (ignore). */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m) return null; // multi-range or unknown unit: serve the full body
  let start;
  let end;
  if (m[1] === '' && m[2] === '') return 'invalid';
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (suffix === 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return 'invalid';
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
    const size = stat.size;
    const base = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Accept-Ranges': 'bytes',
      'Last-Modified': stat.mtime.toUTCString()
    };
    const range = parseRange(req.headers.range, size);
    if (range === 'invalid') {
      return send(res, 416, 'Range not satisfiable', { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes' });
    }
    const status = range ? 206 : 200;
    const start = range ? range.start : 0;
    const end = range ? range.end : size - 1;
    const headers = { ...base, 'Content-Length': String(size === 0 ? 0 : end - start + 1) };
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || size === 0) {
      res.end();
      return;
    }
    const stream = fs.createReadStream(target.full, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}

export function createMedicalServer(port = 4300) {
  const server = http.createServer(handle);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const idx = process.argv.indexOf('--port');
  const port = idx !== -1 && process.argv[idx + 1] ? Number(process.argv[idx + 1]) : 4300;
  createMedicalServer(port).then(() => {
    console.log(`SYNK PATH MEDICAL VR LIVE: http://127.0.0.1:${port}/`);
  });
}
