#!/usr/bin/env node
'use strict';
/**
 * SYNK 통합 워크플로우, GitHub, 허깅페이스 계기판 CLI 겸 로컬 웹 서버.
 *
 * 사용법:
 *   node tools/워크플로우계기판.js --serve [--port 8795] [--저장소 <경로>]
 *   node tools/워크플로우계기판.js --json [--저장소 <경로>]
 *   node tools/워크플로우계기판.js --html <출력.html> [--저장소 <경로>]
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { scanAll } = require('./workflow-board/scanner.js');

const UI_DIR = path.join(__dirname, 'workflow-board');
const DEFAULT_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = { serve: false, port: 8795, json: false, html: '', repoRoot: DEFAULT_ROOT };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--serve') opts.serve = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--port') opts.port = Number(argv[++i]) || 8795;
    else if (a === '--html') opts.html = argv[++i] || '';
    else if (a === '--저장소') opts.repoRoot = path.resolve(argv[++i] || DEFAULT_ROOT);
  }
  return opts;
}

function isLocalHostHeader(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  const hostOk = /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host);
  const originOk = !origin || /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin);
  return hostOk && originOk;
}

function buildStandaloneHtml(repoRoot = DEFAULT_ROOT) {
  const { snapshot } = scanAll({ repoRoot });
  const html = fs.readFileSync(path.join(UI_DIR, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(UI_DIR, 'style.css'), 'utf8')
    .replace(/@font-face\s*\{[^}]*\/asset\/[^}]*\}\s*/g, '');
  const adapterCode = fs.readFileSync(path.join(UI_DIR, 'solio-adapter.mjs'), 'utf8')
    .replace(/export\s+function\s+createWorkflowBoardAdapter/, 'function createWorkflowBoardAdapter');
  const appCode = fs.readFileSync(path.join(UI_DIR, 'board-app.mjs'), 'utf8')
    .replace(/^\s*import\s*\{[^}]*\}\s*from\s*['"]\.\/solio-adapter\.mjs['"];?\r?\n?/m, '');

  const safeJson = JSON.stringify(snapshot).replace(/<\/script/gi, '<\\/script');

  return html
    .replace('<link rel="stylesheet" href="/style.css">', `<style>\n${css}\n</style>`)
    .replace(
      '<script id="inline-snapshot" type="application/json">null</script>',
      `<script id="inline-snapshot" type="application/json">${safeJson}</script>`
    )
    .replace(
      '<script type="module" src="/board-app.mjs"></script>',
      `<script>\n(function(){\n${adapterCode}\n${appCode}\n})();\n</script>`
    );
}

function createServer({ repoRoot = DEFAULT_ROOT, scanOptions = {} } = {}) {
  let state = scanAll({ repoRoot, ...scanOptions });

  const fontFiles = {
    '/asset/suit': path.join(repoRoot, 'docs', '브랜드_폰트', 'SUIT', 'SUIT-Variable.woff2'),
    '/asset/inter': path.join(repoRoot, 'docs', '브랜드_폰트', 'InterTight', 'InterTight-Regular.ttf'),
    '/asset/inter-bold': path.join(repoRoot, 'docs', '브랜드_폰트', 'InterTight', 'InterTight-Bold.ttf'),
    '/asset/mono': path.join(repoRoot, 'docs', '브랜드_폰트', 'DM_Mono', 'DMMono-Regular.ttf'),
  };

  const staticFiles = {
    '/': { file: path.join(UI_DIR, 'index.html'), type: 'text/html; charset=utf-8' },
    '/index.html': { file: path.join(UI_DIR, 'index.html'), type: 'text/html; charset=utf-8' },
    '/style.css': { file: path.join(UI_DIR, 'style.css'), type: 'text/css; charset=utf-8' },
    '/board-app.mjs': { file: path.join(UI_DIR, 'board-app.mjs'), type: 'text/javascript; charset=utf-8' },
    '/solio-adapter.mjs': { file: path.join(UI_DIR, 'solio-adapter.mjs'), type: 'text/javascript; charset=utf-8' },
  };

  const sendJson = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && staticFiles[pathname]) {
      try {
        const entry = staticFiles[pathname];
        const buf = fs.readFileSync(entry.file);
        res.writeHead(200, { 'Content-Type': entry.type, 'Cache-Control': 'no-store' });
        res.end(buf);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
      return;
    }

    if (req.method === 'GET' && fontFiles[pathname]) {
      try {
        const buf = fs.readFileSync(fontFiles[pathname]);
        const ext = path.extname(fontFiles[pathname]);
        res.writeHead(200, {
          'Content-Type': ext === '.woff2' ? 'font/woff2' : 'font/ttf',
          'Cache-Control': 'public, max-age=86400',
        });
        res.end(buf);
      } catch {
        res.writeHead(404);
        res.end('');
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/snapshot') {
      sendJson(res, 200, state.snapshot);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/rescan') {
      if (!isLocalHostHeader(req)) {
        sendJson(res, 403, { ok: false, error: '허용되지 않은 요청 출처입니다.' });
        return;
      }
      state = scanAll({ repoRoot, ...scanOptions });
      sendJson(res, 200, state.snapshot);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/open-folder') {
      if (!isLocalHostHeader(req)) {
        sendJson(res, 403, { ok: false, error: '허용되지 않은 요청 출처입니다.' });
        return;
      }
      let rawBody = '';
      req.on('data', (chunk) => {
        rawBody += chunk;
        if (rawBody.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(rawBody || '{}'); } catch { parsed = {}; }
        const targetPath = state.allowedPaths.get(String(parsed.id || ''));
        if (!targetPath || !fs.existsSync(targetPath)) {
          sendJson(res, 404, { ok: false, error: '허용된 자산 폴더를 찾지 못했습니다.' });
          return;
        }
        try {
          if (process.platform === 'win32') {
            const st = fs.statSync(targetPath);
            const args = st.isFile() ? [`/select,${targetPath}`] : [targetPath];
            const child = spawn('explorer.exe', args, { detached: true, stdio: 'ignore', windowsHide: true });
            child.unref();
          }
          sendJson(res, 200, { ok: true });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: err.message });
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.serve) {
    const server = createServer({ repoRoot: opts.repoRoot });
    server.listen(opts.port, '127.0.0.1', () => {
      console.log(`SYNK 워크플로우 계기판 실행 중: http://127.0.0.1:${opts.port}`);
    });
    return;
  }

  if (opts.html) {
    const outPath = path.resolve(opts.html);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buildStandaloneHtml(opts.repoRoot), 'utf8');
    console.log(`HTML 생성 완료: ${outPath}`);
    return;
  }

  const { snapshot } = scanAll({ repoRoot: opts.repoRoot });
  if (opts.json) {
    console.log(JSON.stringify(snapshot, null, 2));
    return;
  }

  const s = snapshot.summary;
  console.log(`=== SYNK 워크플로우 계기판 (${snapshot.scannedAtKst}, ${snapshot.scanDurationMs}ms) ===`);
  console.log(`워크플로우: 전체 ${s.totalWorkflows}개 (가동 ${s.activeWorkflows}, 주의 ${s.attentionWorkflows}, 꺼짐 ${s.pausedWorkflows}, 1회성 ${s.oneOffWorkflows})`);
  console.log(`GitHub 자산: ${s.githubTotal}개 (외부 ${s.githubExternalCount}개 ${s.githubTotalSizeLabel}, 내 저장소 ${s.githubOwnRepoCount}개)`);
  console.log(`허깅페이스/로컬 AI: ${s.hfTotal}개 (총 ${s.hfTotalSizeLabel} | 모델 ${s.hfModelsCount}, 스페이스 ${s.hfSpacesCount}, 로컬/LoRA ${s.loraCount}, Ollama ${s.ollamaCount})`);
  console.log(`RSI 연동: ${snapshot.rsi.connected ? `연결됨 (${snapshot.rsi.snapshotDate})` : '스냅샷 대기 중'}`);
}

if (require.main === module) main();

module.exports = { createServer, buildStandaloneHtml, parseArgs };
