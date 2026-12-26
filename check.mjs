// 서울 하루를 휴대폰의 진짜 브라우저에서 눌러 본다(시험용 가지에서만 돈다)
//   MODE=ios 맥의 iOS 시뮬레이터 사파리, MODE=android 리눅스의 안드로이드 에뮬레이터 크롬, MODE=dry PC에서 같은 순서를 미리 본다
import { execFile, execFileSync, spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MODE = process.env.MODE || 'dry', SITE = path.resolve(process.env.SITE || 'site'), OUT = process.env.OUT || 'out';
fs.mkdirSync(OUT, { recursive: true });
const WD = 4723, WEB = +(process.env.WEB || 8123), HOST = `http://${MODE === 'android' ? 'localhost' : '127.0.0.1'}:${WEB}`, PAGE = process.env.PAGE || `${HOST}/try/travel/`;
const START = Date.now(), LIMIT = (Number(process.env.LIMIT_MIN) || 34) * 60000, left = () => LIMIT - (Date.now() - START);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => { const line = `${((Date.now() - START) / 1000).toFixed(0).padStart(4)}초 ` + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); console.log(line); fs.appendFileSync(`${OUT}/log.txt`, line + '\n'); };
const sh = (cmd, args, opt = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opt });
const shLater = (cmd, args, opt = {}) => new Promise((ok) => execFile(cmd, args, { maxBuffer: 64 << 20, encoding: 'buffer', ...opt }, (e, out) => ok(e ? null : out)));
const results = [];
const check = (ok, what, detail = '') => { results.push({ ok: !!ok, what, detail }); fs.writeFileSync(`${OUT}/result.json`, JSON.stringify(results, null, 1)); log(`${ok ? '통과' : '실패'} ${what}${detail ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); return !!ok; };

// ── 쪽 서버. 앱의 사본을 그대로 주고, 문서 맨 앞에 기록만 하는 짧은 대본을 끼운다 ──
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
// 오류, 소리 장치가 바뀐 때, 화면 꺼짐 막기, 창이 숨은 때를 적는다. 앱이 하는 일은 바꾸지 않는다
const T0C = Date.now();
// 그리기 명령마다 발자국을 남긴다. 기기가 굳으면 서버에 남은 마지막 발자국이 멎은 자리다
const CRUMB = `(()=>{const P=WebGL2RenderingContext.prototype,sync=${process.env.CRUMB === 'sync'};let n=0,box=[],prog=new Map(),src=new Map(),cur='';
const put=(t)=>{n++;try{const x=new XMLHttpRequest();x.open('POST','/crumb',false);x.send(n+' '+t);}catch(e){}};
const ss=P.shaderSource,at=P.attachShader,up=P.useProgram;P.shaderSource=function(s,t){src.set(s,t.length+':'+((t.match(/uniform sampler2D [^;]+/g)||[]).length)+'칸');return ss.call(this,s,t);};P.attachShader=function(p,s){prog.set(p,src.get(s));return at.call(this,p,s);};P.useProgram=function(p){cur=prog.get(p);return up.call(this,p);};
const brief=(a)=>[...a].map(v=>v==null?'-':typeof v==='object'?(v.constructor&&v.constructor.name||'obj')+(v.width?v.width+'x'+v.height:v.length||''):v).join(',').slice(0,120);
for(const k of ['drawArrays','texImage2D','texSubImage2D','texStorage2D','generateMipmap','framebufferTexture2D','linkProgram','readPixels','clear','blitFramebuffer','copyTexSubImage2D','deleteTexture','fenceSync']){const f=P[k];if(!f)continue;P[k]=function(...a){const c=this.canvas,t=k+'('+brief(a)+') 판'+c.width+'x'+c.height+(k==='drawArrays'?' 셰이더 '+cur+' 창 '+[...this.getParameter(this.VIEWPORT)]+' 칼 '+[...this.getParameter(this.SCISSOR_BOX)]:'');put('앞 '+t);const r=f.apply(this,a);if(sync){this.finish();put('뒤');}return r;};}
})();`;
const PROBE = `(()=>{if(window.__probe)return;window.__probe=1;${process.env.HIDE ? "for(const C of [window.WebGL2RenderingContext])if(C){const g=C.prototype.getParameter;C.prototype.getParameter=function(k){const v=g.call(this,k);return typeof v==='string'&&/swiftshader|llvmpipe|lavapipe/i.test(v)?'이름 숨김':v;};}" : ''}window.__err=[];window.__ev=[];const t=()=>Math.round(performance.now()),put=(...a)=>window.__ev.push([t(),...a]);
addEventListener('error',e=>__err.push(e.target&&e.target!==window?('못 받음 '+(e.target.currentSrc||e.target.src||e.target.href||e.target.tagName)):String(e.message)+' '+(e.filename||'').split('/').pop()+':'+e.lineno),true);
addEventListener('unhandledrejection',e=>__err.push('promise '+String(e.reason&&e.reason.message||e.reason)));
for(const n of ['visibilitychange'])document.addEventListener(n,()=>put(n,document.visibilityState),true);for(const n of ['pagehide','pageshow','blur','focus','contextmenu'])addEventListener(n,()=>put(n),true);
const active=()=>navigator.userActivation?(navigator.userActivation.isActive?'누름 안':'누름 밖'):'';
const C=window.AudioContext;if(C)window.AudioContext=class extends C{constructor(...a){super(...a);window.__ctx=this;put('소리 장치 만듦',this.state,active());this.addEventListener('statechange',()=>put('소리 장치',this.state));}
resume(){put('깨우기 부름',this.state,active());const p=super.resume();p.then(()=>put('깨우기 됨',this.state),e=>put('깨우기 막힘',String(e&&e.name||e)));return p;}suspend(){put('재우기 부름',this.state);return super.suspend();}};
const W=navigator.wakeLock;if(W){const ask=W.request.bind(W);try{W.request=async(k)=>{try{const l=await ask(k);put('화면 켜 둠');l.addEventListener('release',()=>put('화면 켜 둠 풀림'));return l;}catch(e){put('화면 켜 두기 막힘',String(e&&e.name||e));throw e;}};}catch(e){put('화면 켜 두기 기록 못 함');}}
})();`;
// 앱과 상관없는 색 판 셋: 파랑은 평면 그림판, 초록은 WebGL, 빨강은 앱과 같은 설정의 WebGL2. 색이 안 찍히면 그 가상 기기가 3D 판을 화면에 못 올리는 것이다
const PLAIN = `<!doctype html><meta name="viewport" content="width=device-width"><title>gl</title><body style="margin:0;background:#0a0a0a"><canvas></canvas><canvas></canvas><canvas></canvas><style>canvas{display:block;width:100vw;height:26vh;margin-bottom:3vh}</style><script>
const [a,b,c]=document.querySelectorAll('canvas');for(const e of [a,b,c]){e.width=innerWidth*devicePixelRatio;e.height=innerHeight*.26*devicePixelRatio;}
const p=a.getContext('2d'),g=b.getContext('webgl'),h=c.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'});let n=0;
const dot=(x)=>{const d=new Uint8Array(4);x.readPixels(9,9,1,1,x.RGBA,x.UNSIGNED_BYTE,d);return [...d].join();};
(function draw(){n++;p.fillStyle='#2040ff';p.fillRect(0,0,a.width,a.height);if(g){g.clearColor(0,.8,.2,1);g.clear(g.COLOR_BUFFER_BIT);}if(h){h.clearColor(1,.1,.1,1);h.clear(h.COLOR_BUFFER_BIT);}
if(n===5){const r=h||g,i=r&&r.getExtension('WEBGL_debug_renderer_info');window.__gl={장치:r?String(r.getParameter(i?i.UNMASKED_RENDERER_WEBGL:r.RENDERER)):'없음',안에서읽은초록:g&&dot(g),안에서읽은빨강:h&&dot(h)};}requestAnimationFrame(draw);})();
</script>`;
const missing = new Set();
// 느린 통신 흉내. hold에 드는 것은 풀 때까지 붙들고, refuse에 드는 것은 500을 준다
const asked = [], net = { hold: null, refuse: null, held: [], free() { this.hold = this.refuse = null; this.held.splice(0).forEach((f) => f()); } };
const server = http.createServer((q, s) => {
  const u = new URL(q.url, HOST); let p = decodeURIComponent(u.pathname);
  if (p === '/ok') { s.writeHead(200, { 'content-type': MIME['.html'] }); s.end('<!doctype html><meta name="viewport" content="width=device-width"><title>ok</title><body style="margin:0;height:100vh;background:#123">ok<script>window.__hit=[];addEventListener("pointerdown",e=>__hit.push([e.clientX,e.clientY,innerWidth,innerHeight,devicePixelRatio]))</script>'); return; }
  if (p === '/gl') { s.writeHead(200, { 'content-type': MIME['.html'] }); s.end(PLAIN); return; }
  if (p === '/probe.js') { s.writeHead(200, { 'content-type': MIME['.mjs'] }); s.end((process.env.CRUMB ? CRUMB : '') + PROBE); return; }
  if (p === '/crumb') { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { fs.appendFileSync(`${OUT}/crumb.txt`, `${((Date.now() - T0C) / 1000).toFixed(2)} ${b}\n`); s.end('1'); }); return; }
  if (p === '/eye.mjs') { s.writeHead(200, { 'content-type': MIME['.mjs'] }); s.end(fs.readFileSync(new URL('./eye.mjs', import.meta.url))); return; }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(SITE, p); let b;
  try { if (!f.startsWith(SITE)) throw 0; b = fs.readFileSync(f); } catch { if (!/favicon\.ico|apple-touch-icon/.test(p)) missing.add(p); s.writeHead(404); s.end(); return; }
  if (p.endsWith('.html')) b = Buffer.from(String(b).replace(/<head[^>]*>/, (m) => `${m}<script src="/probe.js"></script>`).replace('</body>', '<script type="module" src="/eye.mjs"></script></body>'));
  const send = () => { s.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b.length }); s.end(b); };
  asked.push(p.split('/').pop());
  if (net.refuse?.test(p)) { s.writeHead(500); s.end(); } else if (net.hold?.test(p)) net.held.push(send); else send();
}).listen(WEB, '127.0.0.1');

// ── 기기 ──
// page = { go(주소), js(대본, …값) }, press(이름) = 단추 누르기, finger(점들, 밀리초) = 손가락, shot(이름), away(밀리초) = 다른 앱에 갔다 오기, turn('left'|'up')
let page, press, finger, shot, away = null, turn = null, load = () => '', closeAll = async () => {}, extra = {};
/** 단추의 가운데. 움직이는 중이면 멈출 때까지 기다린다. 느린 기기에서는 시트가 다 올라오기 전에 옛 자리를 누르게 된다 */
const still = async (sel) => { let a = await at(sel); for (let i = 0; i < 24; i++) { await sleep(250); const b = await at(sel); if (a && b && Math.abs(a[0] - b[0]) < .5 && Math.abs(a[1] - b[1]) < .5) return b; a = b; } return a; };
const at = (sel) => page.js(`const e=document.querySelector(arguments[0]);if(!e)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.width,r.height];`, sel);

if (MODE === 'dry') {
  const { createRequire } = await import('node:module'), { chromium } = createRequire(process.env.REPO || import.meta.url)('playwright');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=document-user-activation-required', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 375, height: 548 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), pg = await ctx.newPage(), cdp = await ctx.newCDPSession(pg);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  page = { go: (u) => pg.goto(u, { waitUntil: 'load', timeout: 60000 }), js: (c, ...a) => pg.evaluate(([c, a]) => new Function(c).apply(null, a), [c, a]) };
  finger = async (pts, ms) => { await touch('touchStart', [pts[0]]); const n = Math.max(1, Math.round(ms / 16)); for (let i = 1; i <= n; i++) { const k = i / n * (pts.length - 1), a = Math.min(pts.length - 2, Math.floor(k)); if (pts.length > 1) await touch('touchMove', [[pts[a][0] + (pts[a + 1][0] - pts[a][0]) * (k - a), pts[a][1] + (pts[a + 1][1] - pts[a][1]) * (k - a)]]); await sleep(16); } await touch('touchEnd', []); };
  press = async (sel) => { const p = await still(sel); if (!p || p[2] < 2) { log('보이는 단추가 없음', sel); return false; } await finger([[p[0], p[1]]], 50); return true; };
  shot = (n) => pg.screenshot({ path: `${OUT}/${n}.png` }).catch((e) => log('캡처 못 함', n, e.message.slice(0, 100)));
  const [wideW, wideH] = (process.env.WIDE || '667x331').split('x').map(Number); // 눕힌 창. 갤럭시의 크롬은 739x256쯤이다
  turn = async (d) => { await pg.setViewportSize(d === 'left' ? { width: wideW, height: wideH } : { width: 375, height: 548 }); return true; };
  closeAll = () => browser.close();
}

if (MODE === 'ios') {
  load = () => { try { return '부하 ' + sh('sysctl', ['-n', 'vm.loadavg'], { timeout: 20000 }).trim(); } catch { return ''; } };
  const json = JSON.parse(sh('xcrun', ['simctl', 'list', '-j'], { timeout: 600000 }));
  const runtime = json.runtimes.filter((r) => r.isAvailable && /iOS/.test(r.name) && (!process.env.IOS || r.version.startsWith(process.env.IOS + '.'))).sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0];
  let udid = '';
  for (const want of (process.env.DEVICE || 'iPhone SE (3rd generation),iPhone 16e,iPhone 17').split(',')) {
    const type = json.devicetypes.find((d) => d.name === want); if (!type) continue;
    try { udid = sh('xcrun', ['simctl', 'create', 'check', type.identifier, runtime.identifier], { timeout: 300000 }).trim(); log('기기', want, runtime.version); break; } catch (e) { log('기기 못 만듦', want, String(e.stderr || e.message).slice(0, 200)); }
  }
  if (!udid) { check(false, '기기 만들기'); process.exit(1); }
  sh('xcrun', ['simctl', 'boot', udid], { timeout: 600000 }); sh('xcrun', ['simctl', 'bootstatus', udid, '-b'], { timeout: 900000, stdio: 'pipe' }); log('켜짐', load());
  try { sh('xcrun', ['simctl', 'openurl', udid, `${HOST}/ok`], { timeout: 240000, stdio: 'pipe' }); log('Safari 데우기', load()); } catch (e) { log('데우기 실패', String(e.stderr || e.message).slice(0, 200)); }
  for (let i = 0; i < 16; i++) { await sleep(15000); const v = Number((load().match(/[\d.]+/) || [0])[0]); if (i >= 3 && v < 6) break; }
  log('기다림 끝', load());
  shot = async (n) => { const b = await shLater('xcrun', ['simctl', 'io', udid, 'screenshot', `${OUT}/${n}.png`], { timeout: 60000 }); if (!b) log('캡처 못 함', n); };
  let gui = false; const openGui = async () => { if (gui) return; gui = true; try { sh('open', ['-a', 'Simulator', '--args', '-CurrentDeviceUDID', udid], { timeout: 60000 }); log('시뮬레이터 창 엶'); await sleep(20000); } catch (e) { log('창 못 엶', String(e.message).slice(0, 160)); } };
  turn = async (dir) => {
    await openGui(); const key = dir === 'left' ? 123 : 124, name = dir === 'left' ? 'Rotate Left' : 'Rotate Right';
    for (const s of [['-e', 'tell application "Simulator" to activate', '-e', 'delay 0.6', '-e', `tell application "System Events" to key code ${key} using command down`], ['-e', `tell application "System Events" to tell process "Simulator" to click menu item "${name}" of menu "Device" of menu bar 1`]]) {
      try { sh('osascript', s, { stdio: 'pipe', timeout: 30000 }); return true; } catch (e) { log('돌리기 못 함', String(e.stderr || e.message).slice(0, 200)); }
    }
    return false;
  };
// 다른 앱으로 가면 사파리가 원격 조작 창을 닫는다. 갔다 오기는 fingers/가 본다
  const driver = spawn('safaridriver', ['-p', String(WD)], { stdio: ['ignore', 'pipe', 'pipe'] }); driver.stderr.on('data', (d) => log('safaridriver!', String(d).trim().slice(0, 300))); process.on('exit', () => { try { driver.kill(); } catch {} });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${WD}/status`, { signal: AbortSignal.timeout(3000) })).ok) break; } catch {} await sleep(1000); }
  const wd = async (method, p, body, timeout = 120000) => {
    for (let k = 0; ; k++) {
      try {
        const res = await fetch(`http://127.0.0.1:${WD}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout) }), j = await res.json().catch(() => ({}));
        if (!res.ok || j?.value?.error) throw new Error(`${method} ${p.replace(/session\/[^/]+/, 'session')} → ${res.status} ${j?.value?.error || ''} ${String(j?.value?.message || '').slice(0, 300)}`);
        return j.value;
      } catch (e) { if (k || !/fetch failed/.test(e.message)) throw e; await sleep(3000); }
    }
  };
  let s, last;
  for (let i = 0; i < 8 && !s; i++) {
    if (i === 2) await openGui();
    try { const v = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': udid } } }, 240000); log('연결', v.capabilities?.['safari:platformVersion'] || '', v.capabilities?.browserVersion || '', load()); s = '/session/' + v.sessionId; } catch (e) { last = e; log('연결 다시', e.message.slice(0, 260)); await sleep(10000); }
  }
  if (!s) { check(false, '사파리 연결', String(last)); process.exit(1); }
  await wd('POST', s + '/timeouts', { pageLoad: 180000, script: 60000 }).catch(() => {});
  const act = (actions) => wd('POST', s + '/actions', { actions });
  page = { go: (url) => wd('POST', s + '/url', { url }, 240000), js: (script, ...args) => wd('POST', s + '/execute/sync', { script, args }) };
  // 느린 가상 기계에서는 손가락 누름이 늘 길게 누름이 되어 단추가 눌리지 않는다. 단추는 초점을 두고 Enter로 누른다(사파리가 진짜 누름으로 친다)
  press = async (sel) => { const on = await page.js(`const e=document.querySelector(arguments[0]);if(!e)return false;e.focus({preventScroll:true});return document.activeElement===e;`, sel); if (!on) { log('초점을 못 둠', sel); return false; } await act([{ type: 'key', id: 'keys', actions: [{ type: 'keyDown', value: '\uE007' }, { type: 'keyUp', value: '\uE007' }] }]); return true; };
  finger = (pts, ms) => act([{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(pts[0][0]), y: Math.round(pts[0][1]) }, { type: 'pointerDown', button: 0 }, ...(pts.length > 1 ? pts.slice(1).map(([x, y]) => ({ type: 'pointerMove', duration: Math.round(ms / (pts.length - 1)), origin: 'viewport', x: Math.round(x), y: Math.round(y) })) : [{ type: 'pause', duration: Math.round(ms) }]), { type: 'pointerUp', button: 0 }] }]);
  closeAll = async () => { await wd('DELETE', s, undefined, 60000).catch(() => {}); driver.kill(); };
}

if (MODE === 'android') {
  const adbPath = `${process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT}/platform-tools/adb`, adb = (...a) => sh(adbPath, a, { timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] }), shell = (c) => adb('shell', c);
  load = () => { try { return '부하 ' + fs.readFileSync('/proc/loadavg', 'utf8').trim(); } catch { return ''; } };
  adb('reverse', `tcp:${WEB}`, `tcp:${WEB}`);
  log('안드로이드', shell('getprop ro.build.version.release').trim(), shell('getprop ro.product.model').trim(), '크롬', (shell('dumpsys package com.android.chrome | grep versionName').match(/versionName=(\S+)/) || [])[1] || '없음');
  shot = async (n) => { const b = await shLater(adbPath, ['exec-out', 'screencap', '-p'], { timeout: 60000 }); if (b && b.length > 1000) fs.writeFileSync(`${OUT}/${n}.png`, b); else { log('캡처 못 함', n); log('바깥 컴퓨터', String(await shLater('bash', ['-c', 'uptime; top -b -n1 | sed -n 7,12p'], { timeout: 15000 }) || '').replace(/\s+/g, ' ').slice(0, 500)); } };
  const open = (u) => shell(`am start -W -n com.android.chrome/com.google.android.apps.chrome.Main -a android.intent.action.VIEW -d '${u}'`);
  log(open(`${HOST}/ok`).split('\n').filter((l) => /Status|Error|TotalTime/.test(l)).join(' ')); await sleep(6000); await shot('00-chrome');
  adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote');
  let ws, id = 0; const wait = new Map();
  const attach = async () => {
    for (let i = 0; i < 30; i++) {
      try {
        const list = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) })).json(), t = list.filter((x) => x.type === 'page' && x.url.startsWith('http'))[0]; if (!t) throw new Error('쪽 없음');
        ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('이어지지 않음')); });
        ws.onmessage = (m) => { const d = JSON.parse(m.data), w = wait.get(d.id); if (w) { wait.delete(d.id); w(d); } }; return;
      } catch (e) { if (i === 29) throw e; await sleep(2000); }
    }
  };
  await attach();
  const send = (method, params = {}, ms = 30000) => new Promise((ok, no) => { const n = ++id, to = setTimeout(() => { wait.delete(n); no(new Error(method + ' 답이 없음')); }, ms); wait.set(n, (d) => { clearTimeout(to); d.error ? no(new Error(d.error.message)) : ok(d.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (code, ...args) => { const r = await send('Runtime.evaluate', { expression: `(function(){${code}}).apply(null,${JSON.stringify(args)})`, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  page = { js, go: async (u) => { const t = Date.now(); await send('Page.enable'); await send('Page.navigate', { url: u }).catch((e) => log('여는 중', e.message)); while (Date.now() - t < 120000) { await sleep(500); try { if (await js('return document.readyState==="complete"&&location.href!=="about:blank"')) return; } catch {} } throw new Error('쪽이 2분 동안 답하지 않음'); } };
  // 화면의 점과 쪽의 점을 맞춘다: 화면 가운데를 한 번 눌러 쪽이 받은 자리와 견준다
  const [, sw, sh2] = shell('wm size').match(/(\d+)x(\d+)\s*$/) || [0, 720, 1560]; let k = 2, ox = 0, oy = 0;
  const fit = async () => { const was = await js('return location.href'); if (!/\/ok$/.test(was)) return; for (let i = 0; i < 5; i++) { shell(`input tap ${Math.round(sw / 2)} ${Math.round(sh2 / 2)}`); await sleep(1200); const h = await js('return window.__hit&&__hit.pop()'); if (h) { k = h[4]; ox = sw / 2 - h[0] * k; oy = sh2 / 2 - h[1] * k; log('자리 맞춤', { 배율: k, 옆: ox, 위: oy, 쪽: [h[2], h[3]] }); return; } await shot('00-tap-' + i); } check(false, '손가락 자리 맞춤'); };
  await fit();
  const dev = ([x, y]) => `${Math.round(x * k + ox)} ${Math.round(y * k + oy)}`;
  finger = async (pts, ms) => { if (pts.length === 1 && ms < 150) await shLater(adbPath, ['shell', `input tap ${dev(pts[0])}`]); else await shLater(adbPath, ['shell', `input swipe ${dev(pts[0])} ${dev(pts[pts.length - 1])} ${Math.round(ms)}`], { timeout: 60000 }); };
  press = async (sel) => { const p = await still(sel); if (!p || p[2] < 2) { log('보이는 단추가 없음', sel); return false; } await finger([[p[0], p[1]]], 50); return true; };
  away = async (ms) => { shell('input keyevent KEYCODE_HOME'); await sleep(ms); await shot('away'); shell('am start -W -n com.android.chrome/com.google.android.apps.chrome.Main'); };
  turn = async (d) => { shell('settings put system accelerometer_rotation 0'); shell(`settings put system user_rotation ${d === 'left' ? 1 : 0}`); await sleep(2500); return true; };
  extra = { shell, adb, attach, why: async () => { fs.writeFileSync(`${OUT}/logcat.txt`, await shLater(adbPath, ['logcat', '-d', '-t', '3000'], { timeout: 60000 }) || ''); fs.writeFileSync(`${OUT}/top.txt`, await shLater(adbPath, ['shell', 'top -b -n 1 -m 12'], { timeout: 30000 }) || ''); }, back: () => shell('input keyevent KEYCODE_BACK'), refit: async (h) => { oy = h; } };
  closeAll = async () => { try { ws.close(); } catch {} };
}

const until = async (fn, ms, step = 400) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() - t > ms) return null; await sleep(step); } };
let dead = 0; // 기기가 굳으면 남은 단계를 하나씩 기다리지 않고 끝낸다
const step = async (name, fn) => { if (dead > 1) { results.push({ skip: name }); return; } if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return; if (left() < 60000) { log('시간이 모자라 건너뜀', name); results.push({ skip: name }); return; } log(`── ${name}`, load());
  let to; const late = new Promise((_, no) => { to = setTimeout(() => no(new Error('이 단계가 5분을 넘김')), 300000); });
  try { await Promise.race([fn(), late]); dead = 0; } catch (e) { dead = /답이 없음|답하지 않음|넘김/.test(String(e)) ? dead + 1 : 0; check(false, `${name}: 점검이 도중에 멈춤`, String(e.stack || e).slice(0, 400)); await shot(`err-${name.replace(/\s/g, '-')}`); await extra.why?.(); } finally { clearTimeout(to); } };

// ── 찍힌 그림에서 읽는 것 ── 앱이 「그렸다」고 해도 화면이 검을 수 있어, 눈에 보이는지는 찍힌 그림의 색으로 가른다
function pixels(name) {
  const b = fs.readFileSync(`${OUT}/${name}.png`); let at = 8, w = 0, h = 0, deep = 8, kind = 6; const parts = [];
  while (at < b.length) { const n = b.readUInt32BE(at), t = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); deep = d[8]; kind = d[9]; } else if (t === 'IDAT') parts.push(d); at += n + 12; }
  const by = deep / 8, step = (kind === 6 ? 4 : 3) * by, row = w * step, raw = zlib.inflateSync(Buffer.concat(parts)), out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], from = y * (row + 1) + 1, o = y * row;
    for (let i = 0; i < row; i++) { const l = i >= step ? out[o + i - step] : 0, u = y ? out[o + i - row] : 0, c = i >= step && y ? out[o + i - row - step] : 0; let p = 0; if (f === 1) p = l; else if (f === 2) p = u; else if (f === 3) p = (l + u) >> 1; else if (f === 4) { const q = l + u - c, pa = Math.abs(q - l), pb = Math.abs(q - u), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? l : pb <= pc ? u : c; } out[o + i] = raw[from + i] + p; }
  }
  return { w, h, dot: (x, y) => { const i = y * row + x * step; return [out[i], out[i + by], out[i + 2 * by]]; } };
}/** 화면 위쪽(모형 자리)에 그림이 있는가. 색이 고르면 책상만 보이는 것이다. 이웃한 점끼리의 밝기 차이를 잰다 */
function grain(name, from = .16, to = .4) {
  const { w, h, dot } = pixels(name); let n = 0, d = 0;
  for (let y = Math.round(h * from); y < h * to; y += 3) for (let x = 3; x < w - 6; x += 3) { const a = dot(x, y), b = dot(x + 3, y); d += Math.abs(a[0] - b[0]); n += 1; }
  return +(d / n).toFixed(2);
}
const share = (name, is) => { const { w, h, dot } = pixels(name); let n = 0, hit = 0; for (let y = Math.round(h * .12); y < h * .95; y += 6) for (let x = 3; x < w; x += 6) { n += 1; if (is(dot(x, y))) hit += 1; } return +(hit / n).toFixed(3); };
let shows3d = true;
const see = () => page.js('return window.__see?window.__see():{ready:false};');
const slowly = MODE === 'dry' ? 1 : 3;
const becomes = (ok, ms = 12000 * slowly) => until(async () => { const s = await see(); return ok(s) ? s : null; }, ms, 300);
const rest = () => becomes((s) => !s.on, 20000 * slowly);
const pick = (s, ...k) => Object.fromEntries(k.map((x) => [x, s?.[x]]));
const looks = async (name, what) => {
  await shot(name); const st = await see(); log('  상태', pick(st, 'gpu', 'plain', 'why', 'lost', 'grade', 'on', 'paints', 'busy', 'slow', 'minute', 'night'), '일기', await page.js('return (window.__diary||[]).slice(-6);')); let v = 0; try { v = grain(name); } catch (e) { log('그림을 못 읽음', name, String(e).slice(0, 120)); return; }
  if (!shows3d && v <= 1.2 && (await see()).gpu) return void log(`${what}: 이 가상 기기는 3D 판을 화면에 못 올려 눈으로 볼 수 없음`, { 결: v });
  if (v <= 1.2) { for (let i = 0; i < 6; i += 1) { await sleep(1500); await shot(`${name}-뒤${i}`); let g = 0; try { g = grain(`${name}-뒤${i}`); } catch {} log('  비어 보인 뒤', (i + 1) * 1.5, '초', { 결: g }, pick(await see(), 'gpu', 'plain', 'on', 'paints'), await page.js('return (window.__diary||[]).slice(-3);')); if (g > 1.2) break; } await page.js('window.__s=null;window.__still().then(v=>{window.__s=v;},e=>{window.__s=String(e);});return 1;'); await sleep(4000); log('  앱이 그린 그림의 결', await page.js('return window.__s;')); }
  check(v > 1.2, `${what}: 모형이 화면에 실제로 보인다`, { 결: v });
};
const layout = async (what) => { const r = await page.js('return window.__layout();'); check(!r.흠.length && r.넘침 <= 0, `${what}: 밖으로 나가거나 덮이거나 잘린 것이 없다`, r); };
const DO = '#do button:not([hidden])';
const main = async () => { await press(DO); };

await page.go(`${HOST}/ok`);
log('엔진', await page.js(`const c=document.createElement('canvas').getContext('webgl2');return {ua:navigator.userAgent,창:[innerWidth,innerHeight,devicePixelRatio],화면:[screen.width,screen.height],움직임줄이기:matchMedia('(prefers-reduced-motion: reduce)').matches,webgl2:!!c,높이칸:c?!!(c.getExtension('EXT_color_buffer_float')||c.getExtension('EXT_color_buffer_half_float')):null,뒤에서짓기:c?!!c.getExtension('KHR_parallel_shader_compile'):null,가장큰그림:c?c.getParameter(c.MAX_TEXTURE_SIZE):0};`));

await step('그림 장치', async () => {
  await page.go(`${HOST}/gl`); await sleep(4000); await shot('00-plain'); const v = await page.js('return window.__gl||null;'), near = (a) => (p) => a.every((c, i) => Math.abs(c - p[i]) < 60);
  const s = { 파랑: share('00-plain', near([32, 64, 255])), 초록: share('00-plain', near([0, 204, 51])), 빨강: share('00-plain', near([255, 26, 26])) }; log('색 판', v, s); if (v && v.안에서읽은빨강) shows3d = s.빨강 > .1;
  log(shows3d ? '색 판이 화면에 보인다' : '색 판도 화면에 안 보인다. 이 가상 기기의 한계다');
});

await step('첫 화면', async () => {
  const t = Date.now(); await page.go(PAGE); const s = await becomes((v) => v.ready, 150000); check(s, '앱이 열리고 모형이 선다', { ...s, 걸린초: +((Date.now() - t) / 1000).toFixed(1) });
  check(s?.gpu || s?.plain, '해를 비추거나, 못 비추면 흐린 날 모형으로라도 선다', pick(s, 'gpu', 'plain', 'why', 'gl')); if (s?.plain) log('3D를 못 써 흐린 날 모형으로 섰다', s.why);
  await rest(); await sleep(1500); await looks('01-home', '첫 화면'); await layout('첫 화면');
  const a = await see(); await sleep(2500); const b = await see(); check(b.paints - a.paints <= 1, '가만히 두면 그리지 않는다', { 그린장: b.paints - a.paints });
  check(s && s.canvas[0] <= 900 && s.canvas[0] >= s.win[0], '그리는 크기가 화면에 맞는다', pick(s, 'canvas', 'win', 'vv', 'form'));
});

await step('그림이 늦게 올 때', async () => {
  const six = /all-[zhnxyb]\.webp/; net.hold = six; asked.length = 0; const t = Date.now(); await page.go(PAGE); let s = await becomes((v) => v.opened && v.plain, 60000);
  check(s, '하늘빛 한 장만 와도 흐린 날 모형으로 먼저 선다', { ...pick(s || await see(), 'gpu', 'plain', 'why'), 걸린초: +((Date.now() - t) / 1000).toFixed(1) }); await rest(); await sleep(1500); await looks('01b-first', '그림이 다 오기 전');
  if (!s?.gpu) return void net.free();
  net.free(); await sleep(250); await shot('01c-between'); s = await becomes((v) => v.gpu && !v.plain, 40000 * slowly); check(s, '나머지가 오면 해 비추는 모형으로 넘어간다', pick(s || await see(), 'gpu', 'plain', 'grade')); await rest(); await sleep(900); await looks('01d-sunny', '넘어간 뒤');
  check(asked.filter((f) => f === 'all-s.webp').length === 1, '하늘빛 그림은 한 번만 받는다', { 번: asked.filter((f) => f === 'all-s.webp').length });
});

await step('자리 자료가 안 올 때', async () => {
  net.refuse = /sets\.json|spots\.json/; await page.go(PAGE); const s = await becomes((v) => v.opened && v.plain, 60000); check(s, '작은 자료 둘이 안 와도 모형이 선다', pick(s || await see(), 'gpu', 'plain')); await rest(); await sleep(1200);
  const a = await see(), [x, y, w, h] = a.ruler, fx = (m) => x + w * .02 + (w * .96) * (m - 360) / 1080; await finger([[fx(a.m), y + h / 2], [fx((a.m + 1020) / 2), y + h / 2], [fx(1020), y + h / 2]], 700); await rest(); const e = await see();
  check(e.m !== a.m && !/-\d/.test(e.title), '그래도 시각이 바뀐다', { 앞: a.m, 뒤: e.m, 글: e.title }); net.free(); await page.js("window.dispatchEvent(new Event('online')); return 1;");
  const b = await becomes((v) => v.ready, 40000 * slowly); check(b, '이어지면 곧 제 모습으로 선다', pick(b || await see(), 'gpu', 'plain', 'grade')); await page.go(PAGE); await becomes((v) => v.ready, 90000); await rest(); await sleep(900);
});

await step('모형 밀기', async () => {
  const s = await see(), [x, y, w, h] = s.table, my = y + Math.min(h, s.win[1]) * .4;
  await finger([[x + w * .75, my], [x + w * .5, my], [x + w * .25, my]], 700); let now = await see(); await rest(); let e = await see();
  if (e.m === s.m) { log('오늘은 이보다 이른 시각이 없어 반대로 민다'); await finger([[x + w * .25, my], [x + w * .5, my], [x + w * .75, my]], 700); now = await see(); await rest(); e = await see(); }
  check(e.m !== s.m, '모형을 옆으로 밀면 시각이 흐른다', { 앞: s.m, 뒤: e.m, 민동안그린장: now.paints - s.paints, 한장평균ms: +((e.busy - s.busy) / Math.max(1, e.paints - s.paints)).toFixed(1), 등급: e.grade });
  await sleep(600); await looks('02-scrub', '민 뒤');
});

await step('시각 자', async () => {
  const s = await see(), [x, y, w, h] = s.ruler, to = 960, fx = (m) => x + w * .02 + (w * .96) * (m - 360) / 1080;
  await finger([[fx(s.m), y + h / 2], [fx((s.m + to) / 2), y + h / 2], [fx(to), y + h / 2]], 700); await rest(); const e = await see();
  check(e.m !== s.m, '노란 점을 끌면 시각이 바뀐다', { 앞: s.m, 뒤: e.m, 바란것: to }); await sleep(500); await looks('03-ruler', '자로 옮긴 뒤');
});

await step('묻고 짜기', async () => {
  for (let i = 0; i < 16; i += 1) {
    const s = await see(); if (s.scene === 'day') break;
    if (s.scene === 'ask') {
      const area = s.q === 'area', sel = area ? '.town.show' : '.pane:not(.gone)';
      await until(async () => { const p = await at(sel); return p && p[1] > 70; }, 8000 * slowly); await sleep(900);
      if (area || s.panes > 1) { await press(sel); await sleep(700); if (s.q === 'who') { await sleep(600 * slowly); if ((await see()).scene === 'day') break; } /* 누구와는 고르면 저절로 넘어간다 */ }
      if (area) await layout('동네 고르기'); else if (s.q === 'do') await layout('사진에서 고르기');
      await shot(`04-ask-${i}-${s.q}`);
    }
    const was = JSON.stringify(pick(s, 'scene', 'q', 'step')); await main(); const t = await becomes((v) => JSON.stringify(pick(v, 'scene', 'q', 'step')) !== was, 9000 * slowly);
    log('눌러서', { 앞: was, 뒤: pick(t || await see(), 'scene', 'q', 'step', 'does') }); if (!t) await sleep(800);
  }
  const s = await becomes((v) => v.scene === 'day' && v.stops >= 2, 15000 * slowly); check(s, '몇 가지를 고르면 하루가 짜인다', pick(s || await see(), 'scene', 'q', 'step', 'stops', 'does', 'title'));
});

await step('하루', async () => {
  await sleep(3500); await becomes((s) => !s.play && !s.on, 40000 * slowly); await sleep(1500); const s = await see(); check(s.stops >= 2 && (s.near >= 1 || (s.plain && (s.pics || []).some(n => s.sets.includes(n.replace(/-s$/, ''))))), '짠 하루에 맞는 동네 그림이 온다', pick(s, 'stops', 'near', 'sets', 'minute', 'gpu', 'plain')); await looks('05-day', '짠 하루'); await layout('짠 하루');
  const [x, y, w] = s.table, my = y + s.win[1] * .22; await finger([[x + w * .85, my], [x + w * .5, my], [x + w * .3, my]], 700); await rest(); let e = await see();
  if (e.m === s.m) { log('왼쪽으로는 더 갈 시각이 없어 오른쪽으로 민다'); const f = await page.js('return window.__free();') || [x + w * .2, my]; await finger([f, [x + w * .5, f[1]], [x + w * .8, f[1]]], 700); await rest(); e = await see(); }
  check(e.m !== s.m, '하루에서도 밀면 시각이 흐른다', { 앞: s.m, 뒤: e.m, 한장평균ms: +((e.busy - s.busy) / Math.max(1, e.paints - s.paints)).toFixed(1) }); await sleep(600); await looks('06-day-scrub', '하루에서 민 뒤');
  await finger([[x + w * .85, my], [x + w * .5, my], [x + w * .1, my]], 700); await rest(); await looks('06-day-noon', '하루의 처음');
});

await step('이름표에서 밀기', async () => {
  const tag = () => page.js("for (const e of document.querySelectorAll('#table button')) { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (r.width < 8 || y < 60 || getComputedStyle(e).visibility === 'hidden') continue; const h = document.elementFromPoint(x, y); if (h && h.closest('button') === e) return [x, y]; } return null;");
  const s = await see(); let p = await tag(); if (!p) return void log('보이는 이름표가 없음'); const W = s.win[0]; let e = s;
  for (const to of [W * .9, W * .1]) { p = await tag(); if (!p) break; await finger([p, [(p[0] + to) / 2, p[1]], [to, p[1]]], 700); await rest(); e = await see(); if (e.m !== s.m) break; }
  check(e.m !== s.m && e.sel < 0 && !e.sheet, '이름표 위에서 시작해 밀어도 시각이 흐르고, 그곳이 열리지 않는다', { 앞: s.m, 뒤: e.m, 곳: e.sel, 종이: e.sheet }); await sleep(500);
});

await step('곳 누르기', async () => { const s = await see(); await press('.pane:not(.gone)'); const e = await becomes((v) => v.sel >= 0 || v.sheet, 8000 * slowly); check(e, '사진을 누르면 그곳이 열린다', pick(e || s, 'sel', 'sheet', 'does', 'title')); await sleep(1200); await shot('07-stop'); await layout('곳을 연 화면'); });

await step('종이', async () => {
  await press('#mini'); const s = await becomes((v) => v.sheet, 10000 * slowly); check(s, '「내 취향」을 누르면 종이가 펴진다', pick(s || await see(), 'sheet', 'rested')); await sleep(900); await shot('08-sheet'); if (s) await layout('종이');
  const a = await see(); await sleep(1500); const b = await see(); check(a.rested && b.paints === a.paints, '종이가 덮은 동안 모형을 그리지 않는다', { 그린장: b.paints - a.paints });
  await press('dialog.sheet .shut'); const e = await becomes((v) => !v.sheet && !v.rested, 8000 * slowly); check(e, '닫으면 모형으로 돌아온다', pick(e || await see(), 'sheet', 'rested', 'scene'));
});

if (turn) await step('눕히기', async () => {
  await turn('left'); const s = await becomes((v) => v.win[0] > v.win[1], 15000 * slowly); if (!s) return void log('이 가상 기기는 눕혀지지 않음', pick(await see(), 'win')); await rest(); await sleep(1500);
  const e = await see(); check(e.form === 'flat' && e.canvas[0] > e.canvas[1] * .8, '눕히면 눕힌 꼴로 바뀐다', pick(e, 'form', 'win', 'canvas')); await shot('09-flat'); let v = 0; try { v = grain('09-flat', .2, .7); } catch {} log('눕힌 화면의 결', v); await layout('눕힌 화면');
  await turn('up'); const u = await becomes((x) => x.win[0] < x.win[1], 15000 * slowly); await rest(); await sleep(1200); check(u && u.form === 'tall', '세우면 돌아온다', pick(u || await see(), 'form', 'win')); await looks('10-up', '다시 세운 뒤');
});

if (away) await step('다른 앱에 갔다 오기', async () => {
  const s = await see(); await away(7000); await sleep(3000); const e = await becomes((v) => v.ready, 20000 * slowly); check(e && (e.gpu || e.plain), '돌아와도 모형이 있다', pick(e || {}, 'gpu', 'plain', 'lost', 'scene')); check(e?.scene === s.scene && e.stops === s.stops, '하던 하루가 그대로다', pick(e || {}, 'scene', 'stops'));
  await sleep(800); await looks('11-back', '돌아온 뒤');
});

await step('그래픽을 잃었을 때', async () => {
  const s = await see(); if (!s.gpu) return void log('처음부터 3D를 못 써 건너뜀');
  await page.js('return window.__lose();'); const a = await becomes((v) => v.plain, 20000 * slowly); check(a, '그래픽을 잃으면 흐린 날 모형으로 이어 간다', pick(a || await see(), 'gpu', 'plain')); await rest(); await sleep(900); await looks('12-lost', '그래픽을 잃은 뒤');
  await page.js('return window.__back();'); const b = await becomes((v) => v.gpu && !v.plain, 40000 * slowly); check(b, '되찾으면 해를 다시 비춘다', pick(b || await see(), 'gpu', 'plain')); await rest(); await sleep(900); await looks('13-found', '그래픽을 되찾은 뒤');
});

await step('새로 고침', async () => { const s = await see(); await page.go(PAGE); const e = await becomes((v) => v.ready && v.scene === 'day', 90000); check(e && e.stops === s.stops, '새로 고쳐도 짜던 하루가 남아 있다', pick(e || await see(), 'scene', 'stops', 'ready')); await rest(); await sleep(1200); await looks('14-again', '새로 고친 뒤'); });

await step('오류', async () => { const e = await page.js('return window.__err||[];'); check(!e.length, '오류가 없다', e.slice(0, 8)); check(!missing.size, '못 받은 파일이 없다', [...missing]); });

const bad = results.filter((r) => r.ok === false);
log('끝', { 통과: results.filter((r) => r.ok).length, 실패: bad.length, 건너뜀: results.filter((r) => r.skip).length }); for (const b of bad) log('  실패', b.what);
await closeAll(); server.close(); setTimeout(() => process.exit(0), 1500);
