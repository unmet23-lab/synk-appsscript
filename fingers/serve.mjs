// 앱의 사본을 주고, 쪽이 300ms마다 적어 보내는 제 모습을 파일로 남긴다(진짜 손가락 시험이 그 파일을 읽는다)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const SITE = path.resolve(process.env.SITE || '../site'), SHARE = process.env.SHARE || '/Users/Shared/seoul', WEB = 8123;
const PROBE = fs.readFileSync(new URL('../check.mjs', import.meta.url), 'utf8').match(/const PROBE = `([\s\S]*?)`;/)[1].replace(/\$\{process\.env\.HIDE[^\n]*? : ''\}/, ''); // 이름 숨기기는 안드로이드 갈래에서만 쓴다
const REPORT = `(()=>{let last=null;setInterval(()=>{let o={ready:0,wall:Date.now(),err:(window.__err||[]).slice(0,6)};
try{if(window.__see){const s=window.__see(),v=s.ready?1:0;o={...o,...s,ready:v,does:s.does.join(' / '),win:s.win.join('x'),canvas:s.canvas.join('x'),near:s.near,gpu:s.gpu?1:0,plain:s.plain?1:0,rested:s.rested?1:0,on:s.on?1:0,play:s.play?1:0,box:s.table,bar:s.ruler,scale:s.vv?s.vv[2]:1,sheet:s.sheet||'-',bad:window.__layout().흠.join(' | ')||'-'};delete o.table;delete o.ruler;delete o.vv;}}catch(e){o.err.push(String(e));}
fetch('/state?tag=seoul',{method:'POST',body:JSON.stringify(o)}).catch(()=>{});},300);})();`;
const OK = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ok</title><body style="margin:0;height:100vh;background:#123;color:#fff;font:20px system-ui">ok<script>const q=new URLSearchParams(location.search),post=(o)=>fetch('/state?tag='+q.get('tag'),{method:'POST',body:JSON.stringify({wall:Date.now(),...o})});post({ok:1});addEventListener('pointerdown',(e)=>{post({hitX:e.clientX,hitY:e.clientY});if(q.get('next'))setTimeout(()=>{location.href=q.get('next');},2500);},{once:true});</script>`;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const last = {};
http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'), p0 = decodeURIComponent(u.pathname);
  if (p0 === '/state') {
    let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
      s.writeHead(204); s.end(); const tag = String(u.searchParams.get('tag') || 'x').replace(/\W/g, '');
      try {
        const o = JSON.parse(b), file = `${SHARE}/${tag}.json`; fs.writeFileSync(`${file}.새`, b); fs.renameSync(`${file}.새`, file);
        const { at, wall, box, bar, paints, busy, slow, m, goal, minute, night, on, ...rest } = o, key = JSON.stringify(rest);
        if (key !== last[tag]?.key || wall - last[tag].wall > 2000) { last[tag] = { key, wall }; fs.appendFileSync(`${SHARE}/page-${tag}.log`, `${wall} ${JSON.stringify({ ...rest, m, paints, on, 늦음: Date.now() - wall })}\n`); }
      } catch (e) { console.log('못 적음', String(e).slice(0, 200)); }
    }); return;
  }
  if (p0 === '/probe.js') { s.writeHead(200, { 'content-type': MIME['.mjs'] }); s.end(PROBE + REPORT); return; }
  if (p0 === '/eye.mjs') { s.writeHead(200, { 'content-type': MIME['.mjs'] }); s.end(fs.readFileSync(new URL('../eye.mjs', import.meta.url))); return; }
  if (p0 === '/ok') { s.writeHead(200, { 'content-type': MIME['.html'] }); s.end(OK); return; }
  const f = path.join(SITE, p0.endsWith('/') ? `${p0}index.html` : p0); let b;
  try { if (!f.startsWith(SITE)) throw 0; b = fs.readFileSync(f); } catch { console.log('없는 파일', p0); s.writeHead(404); s.end(); return; }
  if (f.endsWith('.html')) b = Buffer.from(String(b).replace(/<head[^>]*>/, (m) => `${m}<script src="/probe.js"></script>`).replace('</body>', '<script type="module" src="/eye.mjs"></script></body>'));
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b.length }); s.end(b);
}).listen(WEB, '127.0.0.1', () => console.log('서버 켜짐'));
