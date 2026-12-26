// 앱의 사본(SITE)을 주면서 html 맨 앞에 look.js를 끼운다.
//   안드로이드와 PC는 phone.mjs가 불러 쓴다: serve({ site, port })
//   아이폰은 그대로 켠다(node serve.mjs). 쪽이 400ms마다 적어 보내는 모습을 SHARE에 파일로 남기면 손가락(fingers/)이 읽고, 손가락이 적어 둔 할 일을 답에 실어 보낸다
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const { look, LISTS } = createRequire(import.meta.url)(fs.existsSync(new URL('./layout.cjs', import.meta.url)) ? './layout.cjs' : '../layout.cjs');
const EYES = `${fs.readFileSync(new URL('./look.js', import.meta.url), 'utf8')};window.__fit=(view)=>(${look})({list:(${JSON.stringify(LISTS)})[view]||[],tag:view});`;
// 바쁜 맥에서는 답이 20초 넘게 안 닿기도 한다. 오래 붙들지 않고 다시 묻고, 시킨 일은 했다고(did) 적어 보낼 때까지 거듭 받는다
const REPORT = `(()=>{let did=0;const tick=async()=>{const o=__look();o.lag=window.__lag||0;o.did=did;o.born=performance.timeOrigin;const t=Date.now();try{const r=await fetch('/state',{method:'POST',body:JSON.stringify(o),signal:AbortSignal.timeout(5000)});const id=Number(r.headers.get('x-todo'))||0;const todo=id>did?await r.text():'';if(todo){did=id;(0,eval)(todo);}}catch(e){}window.__lag=Date.now()-t;setTimeout(tick,400);};tick();})();`;
// 화면의 점과 쪽의 점을 맞추는 빈 쪽. 누른 자리를 적고, next가 있으면 그 주소로 간다
const OK = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ok</title><body style="margin:0;height:100vh;background:#123;color:#fff;font:20px system-ui">ok<script>window.__hit=[];const next=new URLSearchParams(location.search).get('next');addEventListener('pointerdown',(e)=>{__hit.push([e.clientX,e.clientY,innerWidth,innerHeight,devicePixelRatio]);fetch('/state',{method:'POST',body:JSON.stringify({wall:Date.now(),hitX:e.clientX,hitY:e.clientY})}).catch(()=>{});if(next)setTimeout(()=>{location.href=next;},2500);});</script>`;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };

/** onState는 쪽이 적어 보낸 모습을 받고, 시킬 일이 있으면 { id, code }를 준다 */
export function serve({ site, port, report = false, onState = () => null }) {
  const missing = new Set();
  const server = http.createServer((q, s) => {
    const p0 = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p0 === '/state') {
      let b = '';
      q.on('data', (d) => { b += d; });
      q.on('end', () => { let todo = null; try { todo = onState(JSON.parse(b)); } catch (e) { console.log('못 적음', String(e).slice(0, 200)); } s.writeHead(todo ? 200 : 204, { 'content-type': 'text/plain; charset=utf-8', 'x-todo': todo?.id || 0, connection: 'close' }); s.end(todo?.code); });
      return;
    }
    if (p0 === '/ok') { s.writeHead(200, { 'content-type': MIME['.html'] }); s.end(OK); return; }
    const f = path.join(site, p0.endsWith('/') ? `${p0}index.html` : p0);
    let b;
    try { if (!f.startsWith(site + path.sep)) throw new Error('밖'); b = fs.readFileSync(f); } catch { if (!/favicon\.ico|apple-touch-icon/.test(p0)) missing.add(p0); s.writeHead(404); s.end(); return; }
    if (f.endsWith('.html')) b = Buffer.from(String(b).replace(/<head[^>]*>/, (m) => `${m}<script>${EYES}${report ? REPORT : ''}</script>`));
    const head = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
    // 사파리는 영상을 토막으로 달라고 한다. 토막으로 주지 않으면 영상이 아예 안 뜬다
    const r = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '');
    const [a, z] = r ? [Number(r[1]), Math.min(b.length - 1, r[2] ? Number(r[2]) : b.length - 1)] : [0, b.length - 1];
    s.writeHead(r ? 206 : 200, { ...head, 'content-length': z - a + 1, ...(r ? { 'content-range': `bytes ${a}-${z}/${b.length}` } : {}) });
    s.end(b.subarray(a, z + 1));
  });
  return new Promise((ok) => { server.listen(port, '127.0.0.1', () => ok({ missing, close: () => server.close() })); });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const SHARE = process.env.SHARE || '/Users/Shared/calm';
  const TODO = `${SHARE}/todo.txt`;
  const asked = () => { try { return fs.readFileSync(TODO, 'utf8'); } catch { return ''; } };
  let newest = 0;
  let last = { key: '', wall: 0 };
  let todo = { id: 0, code: '', born: 0 }; // 쪽에 건넨 일. 했다고 알려 오거나 그 일로 새 쪽이 열리면 지운다
  function errand({ did, born }) {
    if (todo.code && (did === todo.id || (todo.born && born > todo.born))) { if (asked() === todo.code) fs.rmSync(TODO, { force: true }); todo.code = ''; }
    const code = asked();
    if (code && code !== todo.code) { todo = { id: todo.id + 1, code, born: 0 }; console.log('시킴', todo.id, code.slice(0, 120)); }
    if (!code) return null;
    todo.born = born;
    return todo;
  }
  const { missing } = await serve({
    site: path.resolve(process.env.SITE || 'site'), port: 8123, report: true,
    onState(o) {
      // 바쁜 맥에서는 글이 순서를 바꿔 닿는다. 늦게 온 옛 모습이 새 모습을 덮지 않게 한다
      const late = o.wall < newest;
      if (!late) { newest = o.wall; fs.writeFileSync(`${SHARE}/state.새`, JSON.stringify(o)); fs.renameSync(`${SHARE}/state.새`, `${SHARE}/state.json`); }
      const { at, wall, clock, sec, left, frames, db, amount, clips, clear, lag, ev, did, born, ...rest } = o;
      const key = JSON.stringify(rest);
      if (ev?.length || key !== last.key || wall - last.wall > 2000) { last = { key, wall }; fs.appendFileSync(`${SHARE}/page.log`, `${wall} ${JSON.stringify({ ...rest, clips, sec, clock, db, amount, clear, frames, lag, ev })}\n`); }
      return late || o.hitX !== undefined ? null : errand(o);
    },
  });
  console.log('서버 켜짐');
  setInterval(() => { if (missing.size) { console.log('없는 파일', [...missing].join(' ')); missing.clear(); } }, 5000);
}
