// SYNK Calm을 휴대폰의 진짜 브라우저에서 눌러 본다(시험용 가지에서만 돈다). 쓰는 법은 README.md
//   MODE=ios      깃허브의 맥에서: iOS 시뮬레이터의 모바일 사파리
//   MODE=android  깃허브의 리눅스에서: 안드로이드 에뮬레이터의 크롬. 누름은 adb가 화면에 직접 넣는다
//   MODE=dry      PC에서: 같은 순서를 크롬의 휴대폰 흉내로 미리 돌려 순서만 본다
// PAGE=<주소>를 주면 그 주소를 그대로 연다(공개한 판). 없으면 site/calm의 사본을 연다.
import { execFile, execFileSync, spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MODE = process.env.MODE || 'dry', SITE = path.resolve(process.env.SITE || 'site'), OUT = process.env.OUT || 'out';
fs.mkdirSync(OUT, { recursive: true });
const WD = 4723, WEB = +(process.env.WEB || 8123), HOST = `http://${MODE === 'android' ? 'localhost' : '127.0.0.1'}:${WEB}`, PAGE = process.env.PAGE || `${HOST}/calm/`;
const START = Date.now(), LIMIT = (Number(process.env.LIMIT_MIN) || 34) * 60000, left = () => LIMIT - (Date.now() - START);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => { const line = `${((Date.now() - START) / 1000).toFixed(0).padStart(4)}초 ` + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); console.log(line); fs.appendFileSync(`${OUT}/log.txt`, line + '\n'); };
const sh = (cmd, args, opt = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opt });
const shLater = (cmd, args, opt = {}) => new Promise((ok) => execFile(cmd, args, { maxBuffer: 64 << 20, encoding: 'buffer', ...opt }, (e, out) => ok(e ? null : out)));
const results = [];
const check = (ok, what, detail = '') => { results.push({ ok: !!ok, what, detail }); fs.writeFileSync(`${OUT}/result.json`, JSON.stringify(results, null, 1)); log(`${ok ? '통과' : '실패'} ${what}${detail ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); return !!ok; };

// ── 쪽 서버. 앱의 사본을 그대로 주고, 문서 맨 앞에 기록만 하는 짧은 대본을 끼운다 ──
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
// 오류, 소리 장치가 바뀐 때, 화면 꺼짐 막기, 창이 숨은 때를 적는다. 앱이 하는 일은 바꾸지 않는다
const PROBE = `(()=>{if(window.__probe)return;window.__probe=1;window.__err=[];window.__ev=[];const t=()=>Math.round(performance.now()),put=(...a)=>window.__ev.push([t(),...a]);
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
const server = http.createServer((q, s) => {
  const u = new URL(q.url, HOST); let p = decodeURIComponent(u.pathname);
  if (p === '/ok') { s.writeHead(200, { 'content-type': MIME['.html'] }); s.end('<!doctype html><meta name="viewport" content="width=device-width"><title>ok</title><body style="margin:0;height:100vh;background:#123">ok<script>window.__hit=[];addEventListener("pointerdown",e=>__hit.push([e.clientX,e.clientY,innerWidth,innerHeight,devicePixelRatio]))</script>'); return; }
  if (p === '/gl') { s.writeHead(200, { 'content-type': MIME['.html'] }); s.end(PLAIN); return; }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(SITE, p); let b;
  try { if (!f.startsWith(SITE)) throw 0; b = fs.readFileSync(f); } catch { if (!/favicon\.ico|apple-touch-icon/.test(p)) missing.add(p); s.writeHead(404); s.end(); return; }
  if (p.endsWith('.html')) b = Buffer.from(String(b).replace(/<head[^>]*>/, (m) => `${m}<script>${PROBE}</script>`));
  s.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b.length }); s.end(b);
}).listen(WEB, '127.0.0.1');

// ── 기기 ──
// page = { go(주소), js(대본, …값) }, press(이름) = 단추 누르기, finger(점들, 밀리초) = 손가락, shot(이름), away(밀리초) = 다른 앱에 갔다 오기, turn('left'|'up')
let page, press, finger, shot, away = null, turn = null, load = () => '', closeAll = async () => {}, extra = {};
/** 단추의 가운데. 움직이는 중이면 멈출 때까지 기다린다. 느린 기기에서는 시트가 다 올라오기 전에 옛 자리를 누르게 된다 */
const still = async (sel) => { let a = await at(sel); for (let i = 0; i < 24; i++) { await sleep(250); const b = await at(sel); if (a && b && Math.abs(a[0] - b[0]) < .5 && Math.abs(a[1] - b[1]) < .5) return b; a = b; } return a; };
const at = (sel) => page.js(`const e=document.querySelector(arguments[0]);if(!e)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.width,r.height];`, sel);

if (MODE === 'dry') {
  const { createRequire } = await import('node:module'), { chromium } = createRequire(new URL('../../../../package.json', import.meta.url))('playwright');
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
  shot = async (n) => { const b = await shLater(adbPath, ['exec-out', 'screencap', '-p'], { timeout: 60000 }); if (b && b.length > 1000) fs.writeFileSync(`${OUT}/${n}.png`, b); else log('캡처 못 함', n); };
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
}
/** 화면 가운데(위아래 막대를 뺀 곳)에서 그 색인 점의 몫 */
function share(name, is) { const { w, h, dot } = pixels(name); let n = 0, hit = 0; for (let y = Math.round(h * .22); y < h * .82; y += 6) for (let x = 3; x < w; x += 6) { n++; if (is(dot(x, y))) hit++; } return +(hit / n).toFixed(3); }
const tinted = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) > 30;
let shows3d = true; // 이 가상 기기가 3D 판을 화면에 올리는가
const seen = async (name, what) => { await sleep(300); let v = 0; try { v = share(name, tinted); } catch (e) { log('그림을 못 읽음', name, String(e).slice(0, 120)); return; } if (!shows3d && (await read()).brush === 'webgl2') { log(`${what}: 이 가상 기기는 3D 판을 화면에 못 올려 눈으로 볼 수 없음`, { 빛깔몫: v }); return; } check(v > .04, `${what}: 젤리가 화면에 실제로 보인다`, { 빛깔몫: v }); };

// ── 앱에서 읽는 것 ──
const READ = `const d=window.__synkCalmDebug;if(!d)return {ready:false};const t=d.getTelemetry(),s=d.getState(),st=d.app.stage,c=document.querySelector('canvas.stage'),txt=(q)=>(document.querySelector(q)||{}).textContent;
return {ready:true,view:d.getView(),focus:d.getFocus(),frames:d.getFrameCount(),status:s.status,sec:+s.elapsedSec.toFixed(1),num:txt('#kNum'),phase:txt('#kPhase'),breath:+(s.breath&&s.breath.breathValue||0).toFixed(3),hold:s.touchHolding,bead:st?[Math.round(st.bead.x),Math.round(st.bead.y)]:null,audio:t.contextState,run:t.running,paused:t.paused,level:+t.level.toFixed(4),clock:window.__ctx?+window.__ctx.currentTime.toFixed(2):null,scale:st?+st.resolution.toFixed(2):null,brush:c&&c.getContext('webgl2')?'webgl2':'납작한 붓',quiet:d.app.root.classList.contains('is-ambient'),sheet:d.getOpenDrawer(),menu:d.isMenuOpen()};`;
const read = () => page.js(READ);
const sound = (s) => ({ 소리장치: s.audio, 시계: s.clock, 크기: s.level });
/** 보이는 화면에서 단추와 글이 화면 밖으로 나갔거나, 다른 것에 덮였거나, 잘렸는지 */
const LAYOUT = `const bad=[],W=innerWidth,H=innerHeight,root=document.querySelector('.calm'),open=document.querySelector('.sheet.is-open'),box=open||document.querySelector('.view:not([inert])');
const seen=(e)=>{let o=1;for(let n=e;n&&n!==document;n=n.parentElement){const c=getComputedStyle(n);if(c.display==='none'||c.visibility==='hidden')return 0;o*=+c.opacity;}return o;};
const words=(e)=>{const g=document.createRange();g.selectNodeContents(e);return g.getBoundingClientRect();};
for(const e of box.querySelectorAll('button,a,[role=slider],h1,h2,p,.clock,.num,.lift-end,.lift-now')){if(e.closest('[hidden]')||seen(e)<.3)continue;const r=e.getBoundingClientRect(),name=(e.id||e.className||e.tagName)+' '+(e.textContent||'').trim().slice(0,16);if(r.width<2||r.height<2)continue;
if(!open&&(r.left<-1||r.right>W+1||r.top<-1||r.bottom>H+1))bad.push('화면 밖 '+name+' '+[r.left,r.top,r.right,r.bottom].map(Math.round));
if(e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflow!=='visible')bad.push('글이 잘림 '+name);
for(let n=e.parentElement;n&&n!==document.body;n=n.parentElement){if(getComputedStyle(n).clipPath==='none')continue;const c=n.getBoundingClientRect(),t=words(e);if(t.width&&(t.bottom-3>c.bottom||t.top+3<c.top))bad.push('칸에 잘림 '+name+' '+Math.round(Math.max(t.bottom-c.bottom,c.top-t.top))+'px');}
if(/^(BUTTON|A)$/.test(e.tagName)&&r.top>=0&&r.bottom<=H){const x=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(x&&!e.contains(x)&&!x.contains(e))bad.push('덮임 '+name+' ← '+(x.id||x.className||x.tagName));if(Math.min(r.width,r.height)<40)bad.push('손가락에 작음 '+name+' '+Math.round(r.width)+'x'+Math.round(r.height));}}
const logo=box.querySelector('.brand'),title=box.querySelector('.head .title');if(!open&&logo&&title&&seen(logo)>.3){const a=logo.getBoundingClientRect(),t=words(title);if(t.left<a.right&&t.top<a.bottom+4)bad.push('제목이 로고에 붙음 '+Math.round(t.top-a.bottom)+'px');}
const cs=getComputedStyle(root),v=window.visualViewport;return {흠:bad,넘침:document.documentElement.scrollWidth-document.documentElement.clientWidth,창:[W,H],보이는창:v?[Math.round(v.width),Math.round(v.height),v.scale]:null,문서높이:document.documentElement.clientHeight,안전자리:[cs.paddingTop,cs.paddingRight,cs.paddingBottom,cs.paddingLeft].join(' ')};`;
const layout = async (name) => { const r = await page.js(LAYOUT); check(!r.흠.length && r.넘침 <= 0, `${name}: 밖으로 나가거나 덮이거나 잘린 것이 없다`, r); return r; };
const events = async (name) => { const e = await page.js('const e=window.__ev||[];return e.splice(0).map(x=>x.join(" "));'); log(`기록(${name})`, e); return e; };
const jelly = async () => page.js(`const s=__synkCalmDebug.app.stage.spot;return [Math.min(innerWidth*.62,s.nowX+s.ppu*2.4),(s.crest+s.floor)/2,s.ppu];`);
/** 가상 기기는 몹시 느릴 때가 있다. 정한 시간 대신 그 모습이 될 때까지 기다린다(길어야 ms) */
const becomes = async (ok, ms = MODE === 'ios' ? 20000 : 10000) => { const t = Date.now(); for (;;) { const s = await read(); if (ok(s)) return s; if (Date.now() - t > ms) return null; await sleep(250); } };
/** 느린 맥에서는 하나씩 보는 사이에 숨이 끝나기도 한다. 끝나 있으면 다시 시작한다 */
const alive = async () => { const s = await read(); if (s.view === 'session' && s.status === 'running') return; log('숨이 끝나 있어 다시 시작함', s.view, s.status, s.sec); if (s.view === 'done') { await press('#doneHomeBtn'); await becomes((v) => v.view === 'home'); await sleep(900); } if (s.view === 'session') await press('#primaryActionBtn'); else await press('#playBtn'); await becomes((v) => v.status === 'running'); await sleep(1500); };
const ready = () => until(async () => { const s = await read(); return s.ready && s.frames > 3 ? s : null; }, MODE === 'dry' ? 15000 : 120000);

await page.go(`${HOST}/ok`);
log('엔진', await page.js(`const v=getComputedStyle(document.documentElement);return {ua:navigator.userAgent,창:[innerWidth,innerHeight,devicePixelRatio],안전한곳:isSecureContext,움직임줄이기:matchMedia('(prefers-reduced-motion: reduce)').matches,굵은손가락:matchMedia('(pointer: coarse)').matches,화면켜두기:'wakeLock' in navigator,소리묶음:navigator.audioSession?navigator.audioSession.type:'없음',전체화면:!!document.fullscreenEnabled,linear:CSS.supports('transition-timing-function','linear(0,1)'),balance:CSS.supports('text-wrap','balance'),has:CSS.supports('selector(:has(a))'),svh:CSS.supports('height','1svh'),진동:'vibrate' in navigator};`));

/* 그림 장치 */
await step('그림 장치', async () => {
  await page.go(`${HOST}/gl`); await sleep(5000); await shot('00-plain'); const v = await page.js('return window.__gl||null;'), near = (a) => (p) => a.every((c, i) => Math.abs(c - p[i]) < 60);
  const s = { 파랑: share('00-plain', near([32, 64, 255])), 초록: share('00-plain', near([0, 204, 51])), 빨강: share('00-plain', near([255, 26, 26])) }; log('색 판', v, s); if (v && v.안에서읽은빨강) shows3d = s.빨강 > .1; log(shows3d ? '색 판이 화면에 보인다' : '색 판도 화면에 안 보인다. 이 가상 기기의 한계다');
});
/* 첫 화면 */
await step('첫 화면', async () => {
  const t0 = Date.now(); await page.go(PAGE); if (process.env.PAGE) await page.js(PROBE);
  const s = await ready(); check(s, '첫 화면: 젤리가 그려진다', { ...s, 걸린초: +((Date.now() - t0) / 1000).toFixed(1) }); 
  for (let i = 0; i < 12; i++) { await sleep(700); await shot('01-home'); if (share('01-home', tinted) > .04) break; } log('여는 때부터 젤리가 눈에 보일 때까지', +((Date.now() - t0) / 1000).toFixed(1), '초'); await seen('01-home', '첫 화면');
  const a = await read(); await sleep(3000); const b = await read(); log('3초 동안 그린 장', b.frames - a.frames, '그리는 크기', b.scale, b.brush);
  log('글꼴', await page.js(`return [...document.fonts].map(f=>f.family+' '+f.weight+' '+f.status);`)); await layout('첫 화면'); await events('첫 화면');
});
await step('장면 넘기기', async () => {
  const [x, y] = await jelly(), before = await read(); await finger([[x + 60, y], [x - 20, y], [x - 90, y]], MODE === 'ios' ? 500 : 260); await sleep(1800);
  const s = await read(); check(s.focus !== before.focus, '손가락으로 밀면 장면이 바뀐다', { 앞: before.focus, 뒤: s.focus }); log('민 뒤의 소리', sound(s)); await events('민 뒤'); await shot('02-swipe');
  if (MODE !== 'ios') check(await becomes((v) => v.audio === 'running' || !v.run, 6000), '밀기만 해도 그 장면의 소리가 난다', sound(await read())); // 사파리는 밀었다 뗀 것을 누름으로 치지 않아 톡 눌러야 열린다
  for (const i of [2, 3, 0, 1]) { await press(`.scenes [data-idx="${i}"]`); await becomes((v) => v.focus === i, 6000); await sleep(1700); const v = await read(); check(v.focus === i, `장면 ${i + 1}을 누르면 바뀐다`, sound(v)); await shot(`03-scene-${i + 1}`); if (i === 2) { await layout('셋째 장면'); await seen('03-scene-3', '셋째 장면'); } }
  await events('장면을 누른 뒤');
  await press('#previewToggle'); await sleep(900); const off = await read(); await press('#previewToggle'); await sleep(900); const on = await read(); check(!off.run && on.run, '소리 단추로 끄고 켠다', { 끔: sound(off), 켬: sound(on) }); await events('소리 단추');
});
await step('첫 화면 메뉴', async () => {
  await press('#homeMoreBtn'); check(await becomes((s) => s.menu), '더 보기가 열린다'); await sleep(700); await shot('04-home-menu'); await press('#homeMenu [data-open-sheet="records"]');
  check(await becomes((s) => s.sheet === 'records'), '기록이 열린다'); await sleep(1500); await shot('05-records'); await layout('기록'); await press('.sheet.is-open .sheet-close'); check(await becomes((s) => !s.sheet), '기록이 닫힌다'); await sleep(900);
});
/* 숨 */
await step('구슬부터 누른 손님', async () => { // 손가락으로 만진 새 쪽에서 구슬이 부르는 코드를 그대로 불러, 초점 표시가 서서 단추가 안 물러나는지 본다
  await page.go(PAGE); if (process.env.PAGE) await page.js(PROBE); await ready(); await sleep(1500); const [x, y] = await jelly(); await finger([[x, y]], 60); await sleep(800);
  await page.js('__synkCalmDebug.app.startFocused();return 1;'); await sleep(6500); const v = await page.js(`const e=document.querySelector('.session :focus-visible');return {물러남:__synkCalmDebug.app.root.classList.contains('is-ambient'),글쇠초점:e?e.id:'-',초점:document.activeElement&&document.activeElement.id};`);
  check(v.물러남, '구슬부터 누르고 가만히 두면 단추가 물러난다', v); await page.go(PAGE); if (process.env.PAGE) await page.js(PROBE); await ready(); await sleep(1200);
});
await step('시작', async () => {
  await press(`.scenes [data-idx="${MODE === 'ios' ? 1 : 0}"]`); await sleep(1200); await press('#playBtn'); const s = await until( /* 맥에서는 10분짜리로 */async () => { const v = await read(); return v.status === 'running' ? v : null; }, 20000);
  check(s, '시작하면 숨이 흐른다', s && sound(s)); await sleep(700); await shot('10-session-0');
  await page.js(`window.__rec=[];window.__recT=setInterval(()=>{const d=__synkCalmDebug,s=d.getState(),b=d.app.stage.bead;__rec.push([+s.elapsedSec.toFixed(2),document.querySelector('#kNum').textContent,document.querySelector('#kPhase').textContent,+s.breath.breathValue.toFixed(3),Math.round(b.y)]);},200);return 1;`);
  for (let i = 1; i <= 4; i++) { await sleep(2400); await shot(`10-session-${i}`); }
  await seen('10-session-4', '숨 화면');
  const r = await page.js('clearInterval(window.__recT);return window.__rec;'), ys = r.map((v) => v[4]), nums = [...new Set(r.map((v) => v[1]))], ph = [...new Set(r.map((v) => v[2]))];
  check(Math.max(...ys) - Math.min(...ys) > 20, '구슬이 숨을 따라 오르내린다', { 위: Math.min(...ys), 아래: Math.max(...ys), 잰수: r.length }); if (MODE === 'ios') check(nums.length >= 5, '남은 시간이 흐른다', { nums }); else check(nums.length >= 3 && ph.length >= 2, '남은 초와 들숨, 날숨이 바뀐다', { nums, ph }); // 맥에서 고른 장면은 숨을 세지 않고 남은 시간을 보인다
  const v = await read(); check(v.audio === 'running' && v.clock > 1, '숨 소리가 난다', sound(v)); log('지금', v); await events('시작');
  if (MODE === 'ios') check(!v.quiet, '글쇠(Enter)로 시작한 숨에서는 단추가 그대로 남는다'); else check(v.quiet, '3초쯤 지나면 단추가 물러난다', { 물러남: v.quiet });
});
await step('손길과 멈춤', async () => {
  await alive();
  const [x, y] = await jelly(); await finger([[x, y]], 60); await sleep(500); let v = await read(); check(!v.quiet, '젤리를 누르면 단추가 다시 보인다'); await shot('11-touch'); await layout('숨 화면');
  log('글자가 골라졌나', await page.js('return String(getSelection());')); await press('#primaryActionBtn'); await sleep(1500); v = await read(); check(v.status === 'paused' && v.audio !== 'running', '잠시 멈추면 소리도 멎는다', sound(v)); await shot('12-paused');
  await press('#primaryActionBtn'); await sleep(1600); v = await read(); check(v.status === 'running' && v.audio === 'running', '이어 하면 소리도 돌아온다', sound(v)); await events('멈춤과 이어 하기');
});
if (away) await step('다른 앱에 갔다 오기', async () => {
  const a = await read(); await away(9000); const back = await until(async () => { const v = await read(); return v.ready ? v : null; }, 60000); await sleep(2500); const b = await read(); await shot('13-back');
  log('갔다 온 동안', { 앞: sound(a), 돌아온직후: back && sound(back), 뒤: sound(b), 초: [a.sec, b.sec], 상태: b.status }); await events('갔다 오기'); check(b.audio === 'running', '돌아오면 소리가 이어진다', sound(b));
  const [x, y] = await jelly(); await finger([[x, y]], 60); await sleep(1500); const c = await read(); check(c.audio === 'running', '돌아와서 젤리를 누른 뒤에는 소리가 난다', sound(c)); await events('돌아와서 누른 뒤');
  if (c.audio !== 'running') { await press('#primaryActionBtn'); await sleep(1500); await press('#primaryActionBtn'); await sleep(1500); const e = await read(); log('멈췄다 이어 하면', sound(e), e.status); await events('멈췄다 이어 하기'); }
});
await step('밖에서 소리를 멈췄을 때', async () => { // 잠금 화면의 멈춤, 이어폰, 전화는 창을 그대로 두고 소리 장치만 세운다
  await alive(); const both = (s) => ({ 숨: s.status, 소리: s.audio });
  await page.js('window.__ctx.suspend();return 1;'); await becomes((s) => s.status === 'paused'); const a = await read(); check(a.status === 'paused' && a.audio === 'suspended', '밖에서 소리를 멈추면 숨도 멈춘다', both(a)); await sleep(600); await shot('14-cut');
  await page.js('window.__ctx.resume();return 1;'); await becomes((s) => s.status === 'running'); await sleep(600); const b = await read(); check(b.status === 'running' && b.audio === 'running', '밖에서 다시 틀면 숨과 소리가 함께 이어진다', both(b)); await events('밖에서 멈춘 뒤');
  if (b.status !== 'running') { await press('#primaryActionBtn'); await sleep(1200); }
});
await step('소리 고르기', async () => {
  await alive();
  const [x, y] = await jelly(); await finger([[x, y]], 60); await sleep(300); await press('#soundBtn'); check(await becomes((s) => s.sheet === 'sound'), '사운드 공간이 열린다'); await sleep(1500); await shot('14-sound'); await layout('사운드 공간');
  const v = () => page.js(`return [...document.querySelectorAll('#soundBars .bar')].map(b=>+b.getAttribute('aria-valuenow'));`), a = await v(), r = await page.js(`const b=document.querySelectorAll('#soundBars .bar')[1].getBoundingClientRect(),p=document.querySelector('#soundBars canvas').getBoundingClientRect();return [p.left,p.width,b.top,b.height];`);
  await finger([[r[0] + r[1] * .2, r[2] + r[3] * .72], [r[0] + r[1] * .5, r[2] + r[3] * .72], [r[0] + r[1] * .8, r[2] + r[3] * .72]], 700); await sleep(900); const b = await v(); check(b[1] !== a[1], '손가락으로 끌면 소리 크기가 바뀐다', { 앞: a, 뒤: b }); await shot('15-sound-drag');
  await press('[data-intensity="deep"], [data-intensity]:last-child'); await sleep(700); await page.js(`const e=document.querySelector('.sheet-body');if(e)e.scrollTop=9999;const s=document.querySelector('#presetsSection');s&&s.scrollIntoView({block:'end'});return 1;`); await sleep(600); await shot('16-sound-bottom');
  await press('.sheet.is-open .sheet-close'); check(await becomes((s) => !s.sheet), '사운드 공간이 닫힌다'); await sleep(900); await events('소리 고르기');
});
await step('직접 호흡 맞추기', async () => {
  await alive();
  const [x, y] = await jelly(); await finger([[x, y]], 60); await sleep(300); await press('#moreBtn'); await becomes((s) => s.menu); await sleep(700); await shot('17-more'); await press('#touchBreathSwitch'); await sleep(700); await page.js('__synkCalmDebug.app.menus.hide();return 1;'); await sleep(500);
  await page.js(`window.__rec=[];window.__recT=setInterval(()=>{const s=__synkCalmDebug.getState();__rec.push([s.touchHolding?1:0,+s.breath.breathValue.toFixed(2)]);},150);return 1;`);
  const f0 = (await read()).frames, w0 = Date.now(), hold = finger([[x, y]], 4200); await sleep(2600); await shot('18-hold'); await hold; await sleep(2600); const r = await page.js('clearInterval(window.__recT);return {r:window.__rec,sel:String(getSelection())};');
  const on = r.r.filter((v) => v[0]), last = r.r[r.r.length - 1], fps = ((await read()).frames - f0) / ((Date.now() - w0) / 1000); // 숨은 한 장에 길어야 0.25초씩 찬다. 1초에 네 장도 못 그리는 기계에서는 그만큼 늦다
  check(on.length > 12 && Math.max(...on.map((v) => v[1])) > (fps < 6 ? .3 : .6), '누르는 동안 들이쉰다', { 누른칸: on.length, 가장큰숨: Math.max(0, ...on.map((v) => v[1])), 초당장: +fps.toFixed(1) }); if (MODE !== 'ios') check(last && !last[0] && last[1] < Math.max(...r.r.map((v) => v[1])), '떼면 내쉰다', last); /* safaridriver는 손을 뗀 신호를 안 보낸다. 손가락 갈래가 본다 */ check(!r.sel, '길게 눌러도 글자가 골라지지 않는다', r.sel); await events('길게 누르기');
  await press('#moreBtn'); await sleep(700); await press('#touchBreathSwitch'); await sleep(500); await page.js('__synkCalmDebug.app.menus.hide();return 1;');
});
/* 끝 */
await step('끝 화면', async () => {
  await alive();
  const [x, y] = await jelly(); await finger([[x, y]], 60); await sleep(300); await press('#primaryActionBtn'); await sleep(1300); await press('#stopBtn'); await sleep(2600); check((await read()).view === 'done', '끝 화면으로 간다'); await shot('20-done'); await layout('끝 화면'); await seen('20-done', '끝 화면');
  const s = await page.js(`const e=document.querySelector('.view.done [role=slider], .done [role=slider], .lift'),h=__synkCalmDebug.app.stage.hill;const r=e.getBoundingClientRect();return {r:[r.left,r.top,r.width,r.height],hill:h,v:__synkCalmDebug.getLift()};`); log('손잡이', s);
  const b = (await read()).bead; await finger([[b[0], b[1]], [b[0] + (b[0] > 180 ? -70 : 70), b[1]]], 700); await sleep(1500); const v = await page.js('return __synkCalmDebug.getLift();'); check(v !== s.v, '구슬을 끌면 남기는 값이 바뀐다', { 앞: s.v, 뒤: v }); await shot('21-done-drag'); await events('끝 화면');
});
if (turn) await step('가로로 눕히기', async () => {
  await page.go(PAGE); if (process.env.PAGE) await page.js(PROBE); await ready(); await sleep(1200); const ok = await turn('left'); await sleep(3500); const w = await page.js('return [innerWidth,innerHeight];'); log('돌린 뒤 창', ok, w); await shot('30-wide-home'); if (w[0] > w[1]) await layout('가로 첫 화면');
  if (MODE === 'android') await page.js('__synkCalmDebug.app.startFocused();return 1;'); else await press('#playBtn'); await sleep(4200); await shot('31-wide-session'); await page.js('__synkCalmDebug.app.wake();return 1;'); await sleep(500); await shot('32-wide-session-buttons'); if (w[0] > w[1]) await layout('가로 숨 화면');
  await page.js('__synkCalmDebug.session.stop();return 1;'); await sleep(2600); await shot('33-wide-done'); if (w[0] > w[1]) await layout('가로 끝 화면'); await turn('up'); await sleep(3000); await shot('34-back-upright'); await layout('다시 세운 끝 화면');
});
if (MODE === 'android') await step('화면 꺼짐과 전화', async () => {
  const { shell, adb } = extra; await page.go(PAGE); if (process.env.PAGE) await page.js(PROBE); await ready(); await sleep(1000); const wasOff = shell('settings get system screen_off_timeout').trim(); shell('settings put system screen_off_timeout 15000'); await press('#playBtn'); await sleep(27000);
  const awake = shell('dumpsys power | grep -m1 mWakefulness=').trim(); check(/Awake/.test(awake), '숨 쉬는 동안 화면이 꺼지지 않는다(15초로 맞춰 두고 27초)', awake); await events('화면 켜 두기'); shell(`settings put system screen_off_timeout ${/^\d+$/.test(wasOff) ? wasOff : 60000}`);
  adb('emu', 'gsm', 'call', '5551234'); await sleep(5000); await shot('40-call'); const a = await read().catch(() => null); adb('emu', 'gsm', 'cancel', '5551234'); await sleep(4000); const b = await read(); log('전화가 온 동안과 끊은 뒤', a && sound(a), sound(b)); await shot('41-after-call'); check(b.audio === 'running', '전화가 끊기면 소리가 이어진다', sound(b)); await events('전화');
  shell('input keyevent KEYCODE_POWER'); await sleep(8000); shell('input keyevent KEYCODE_WAKEUP'); await sleep(1500); shell('wm dismiss-keyguard'); await sleep(3000); const c = await until(async () => { const v = await read(); return v.ready ? v : null; }, 30000); log('화면을 껐다 켠 뒤', c && sound(c), c && c.sec); await shot('42-after-lock'); check(c && c.audio === 'running', '화면을 껐다 켜도 소리가 이어진다', c && sound(c)); await events('화면 껐다 켜기');
});
if (MODE === 'android') await step('뒤로 가기', async () => {
  await page.go(`${HOST}/ok`); await sleep(500); await page.go(PAGE); if (process.env.PAGE) await page.js(PROBE); await ready(); await sleep(1000); const at2 = async () => { await sleep(1800); return page.js('return {쪽:location.pathname,보기:window.__synkCalmDebug?__synkCalmDebug.getView():null,시트:window.__synkCalmDebug?__synkCalmDebug.getOpenDrawer():null};').catch((e) => String(e).slice(0, 80)); };
  await press('#homeMoreBtn'); await becomes((s) => s.menu); await sleep(700); await press('#homeMenu [data-open-sheet="records"]'); check(await becomes((s) => s.sheet === 'records'), '뒤로 가기 앞에서 기록이 열린다'); await sleep(1500); extra.back(); const a = await at2(); log('기록을 열고 뒤로', a); check(a.쪽 !== '/ok' && !a.시트, '기록을 열고 뒤로 가면 기록만 닫힌다', a); await shot('50-back-sheet');
  if (a.쪽 === '/ok') { await page.go(PAGE); await ready(); await sleep(800); }
  await press('#playBtn'); await sleep(2500); extra.back(); const b = await at2(); log('숨 쉬다 뒤로', b); check(b.쪽 !== '/ok' && b.보기 === 'home', '숨 쉬다 뒤로 가면 첫 화면으로 간다', b); await shot('51-back-session');
  if (b.쪽 !== '/ok') { extra.back(); const c = await at2(); log('첫 화면에서 뒤로', c); check(c.쪽 === '/ok', '첫 화면에서 뒤로 가면 앞 쪽으로 나간다', c); }
});
await step('오류', async () => { const e = await page.js('return window.__err||[];'); check(!e.length, '오류가 없다', e.slice(0, 8)); check(!missing.size, '못 받은 파일이 없다', [...missing]); });

const bad = results.filter((r) => r.ok === false);
log('끝', { 통과: results.filter((r) => r.ok).length, 실패: bad.length, 건너뜀: results.filter((r) => r.skip).length }); for (const b of bad) log('  실패', b.what);
await closeAll(); server.close(); setTimeout(() => process.exit(0), 1500);
