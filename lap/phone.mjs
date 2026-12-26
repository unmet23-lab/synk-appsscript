// SYNK LEVEL의 새 화면 「꾹」을 휴대폰의 진짜 브라우저에서 손가락으로 눌러 본다. 쓰는 법과 결과 읽는 법은 README.md
//   MODE=dry      이 PC의 크롬을 휴대폰 크기로 흉내 내어 순서와 문법만 맞춰 본다. ENGINE=webkit이면 사파리의 엔진으로 연다
//   MODE=android  깃허브의 리눅스: 에뮬레이터의 크롬. 손가락은 adb가 화면에 직접 넣는다
//   MODE=ios      깃허브의 맥: 시뮬레이터의 사파리. 손가락은 fingers/Fingers.swift가 cmd.json을 읽어 화면에 댄다
// SITE=<level/이 든 폴더> OUT=<결과 폴더> PORT=<포트> STEPS=<단계 이름,…> UI=ko|mn|en LIMIT_MIN=<분> SIZE=<dry의 창, 360x651> FLAT=1(그림 장치를 끈 크롬) MIC=1(가짜 마이크)
// 여기에는 손과 눈과 판정만 있고, 무엇을 누를지는 steps.mjs에 있다.
import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { serve } from './serve.mjs';

const { MODE = 'dry', UI = 'ko', FLAT = '', MIC = '' } = process.env, OUT = path.resolve(process.env.OUT || 'out'), PORT = Number(process.env.PORT || 8123), HOST = `http://127.0.0.1:${PORT}`;
const ONLY = (process.env.STEPS || '').split(',').map((s) => s.trim()).filter(Boolean), SLOW = Number(process.env.SLOW) || (MODE === 'dry' ? 1 : 3);
const START = Date.now(), LIMIT = (Number(process.env.LIMIT_MIN) || 34) * 60000, left = () => LIMIT - (Date.now() - START), sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
fs.mkdirSync(OUT, { recursive: true });

// ── 적기 ──
const word = (x) => (typeof x === 'string' ? x : JSON.stringify(x)), results = []; let now = '준비', count = 0;
const log = (...a) => { const line = `${((Date.now() - START) / 1000).toFixed(0).padStart(4)}초 ${a.map(word).join(' ')}`; console.log(line); fs.appendFileSync(`${OUT}/log.txt`, `${line}\n`); };
const put = (mark, what, detail) => { results.push({ step: now, mark, what, detail }); fs.writeFileSync(`${OUT}/result.json`, JSON.stringify(results, null, 1)); log(`${mark} ${what}${detail === '' || detail === undefined ? '' : ` — ${word(detail)}`}`); };
/** 통과와 실패. 가상 기기가 느려 판정할 수 없었던 것은 unsure로, 값만 남길 것은 note로 적는다 */
const check = (ok, what, detail = '') => { put(ok ? '통과' : '실패', what, detail); return Boolean(ok); }, unsure = (what, detail = '') => { put('못 봄', what, detail); return false; }, note = (what, detail = '') => put('기록', what, detail);
const until = async (ok, ms = 15000, gap = 120) => { const end = Date.now() + ms; for (;;) { let v = null; try { v = await ok(); } catch { v = null; } if (v) return v; if (Date.now() > end) return null; await sleep(gap); } };

// ── 기기 ── hand의 자리는 모두 기기 화면의 점이다. js는 쪽에서 식 하나를 셈해 온다(손님의 누름으로 치지 않는다)
let hand = null, js = null; const wrap = (code) => `(async()=>(${code}))()`;
let ask = null;
if (MODE === 'ios') {
  // 아이폰은 쪽이 거듭 물어 온다(serve.mjs의 POLL). 보이는 쪽에게만 시킨다. 떠나는 쪽이 일을 받아 간 채 얼어 버리면(앞으로, 뒤로) 뒤에 온 쪽에게 다시 시킨다
  let job = null, jobs = 0; const seen = new Map();
  ask = ({ page, hidden, ans }) => {
    seen.set(page, { hidden, at: Date.now() }); if (ans && job && ans.id === job.id) { const j = job; job = null; if (ans.bad) j.no(new Error(ans.bad)); else j.ok(ans.v); }
    if (!job || hidden || (job.given && (job.given === page || Date.now() - seen.get(job.given).at < 1500))) return null; job.given = page; const todo = { id: job.id, code: job.code }; if (job.fire) { const j = job; job = null; j.ok(true); } return todo;
  };
  js = (code, { ms = 25000, fire = false } = {}) => new Promise((ok, no) => { const mine = job = { id: jobs += 1, code: wrap(code), fire, ok: null, no: null, given: null }, t = setTimeout(() => { if (job === mine) job = null; no(new Error('쪽이 답하지 않음')); }, ms); mine.ok = (v) => { clearTimeout(t); ok(v); }; mine.no = (e) => { clearTimeout(t); no(e); }; });
}
const site = await serve({ site: process.env.SITE || 'site', port: PORT, ask });
/** 화면을 녹화하는 프로그램을 띄운다. 답: 그만 찍고 파일이 다 적힐 때까지 기다리는 함수. 켜지자마자 꺼지면 null */
const reel = async (cmd, args, { warm = 1200, end = (p) => p.kill('SIGINT') } = {}) => { const p = spawn(cmd, args, { stdio: 'ignore' }), over = new Promise((ok) => { p.on('exit', () => ok(true)); p.on('error', () => ok(true)); }); if (await Promise.race([over, sleep(warm)])) return null; return async () => { await end(p); await Promise.race([over, sleep(15000)]); }; };
const shLater = (cmd, args, opt = {}) => new Promise((ok) => { execFile(cmd, args, { maxBuffer: 64 << 20, encoding: 'buffer', ...opt }, (e, out) => ok(e ? null : out)); });

// 흉내의 edge는 iOS 18의 왼쪽 끝 밀기를 따라 한다. 진짜 사파리에서도 미는 손가락이 쪽에 먼저 닿고, 뗀 지 23~70밀리초 뒤에 popstate가 왔다. 끝까지 끌면 크롬은 스스로 한 번 더 뒤로 가고 웹킷의 마우스는 click을 만들어서, 대고만 있다가 거둔다
if (MODE === 'dry' && process.env.ENGINE === 'webkit') {
  // 사파리의 엔진으로 연다. 스타일을 기다리지 않고 코드를 돌리는 것, 단추와 꼴의 셈처럼 엔진에서 갈리는 흠을 맥 없이 먼저 본다. 소리의 허락과 떠 있는 막대, 기기 자판은 진짜 아이폰에만 있다
  const { createRequire } = await import('node:module'), { webkit } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), [width, height] = (process.env.SIZE || '402x714').split('x').map(Number);
  const browser = await webkit.launch(), ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, locale: 'ko-KR' }); let page = await ctx.newPage(), { mouse } = page; const slide = async (a, b, n, gap) => { for (let i = 1; i <= n; i += 1) { await mouse.move(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); await sleep(gap); } }, down = async (at) => { await mouse.move(...at); await mouse.down(); };
  js = (code, { fire = false } = {}) => (fire ? page.evaluate(`void ${wrap(code)}`).then(() => true) : page.evaluate(wrap(code)));
  hand = {
    open: (u) => page.goto(u, { waitUntil: 'load', timeout: 60000 }), tap: async (at) => { await down(at); await sleep(45); await mouse.up(); }, double: async (at) => { for (let i = 0; i < 2; i += 1) { await down(at); await sleep(35); await mouse.up(); await sleep(70); } }, taps: async (list, gap = 90) => { for (const at of list) { await down(at); await sleep(35); await mouse.up(); await sleep(gap); } },
    press: async (at, sec, mid) => { await down(at); await sleep(sec * 600); await mid?.(); await sleep(sec * 400); await mouse.up(); }, drag: async (a, b, { ms = 300, hold = 0, stay = 0, mid } = {}) => { const n = Math.max(3, Math.round(ms / 24)); await down(a); await sleep(hold * 1000); await slide(a, b, n, ms / n); if (stay) { await sleep(stay * 500); await mid?.(); await sleep(stay * 500); } await mouse.up(); },
    two: null, pinch: null, type: (t) => page.keyboard.insertText(t), shot: (n) => page.screenshot({ path: `${OUT}/${n}.png` }).catch((e) => log('못 찍음', e.message.slice(0, 80))), back: () => page.goBack({ timeout: 4000 }).catch(() => {}), forward: () => page.goForward({ timeout: 4000 }).catch(() => {}),
    edge: async (y) => { for (const type of ['pointerdown', 'pointercancel']) { await js(`(document.elementFromPoint(1, ${y}).dispatchEvent(new PointerEvent('${type}', { bubbles: true, cancelable: true, clientX: 1, clientY: ${y}, pointerId: 91, pointerType: 'touch', isPrimary: true })), 1)`); await sleep(type === 'pointerdown' ? 200 : 29); } await hand.back(); }, fresh: async (u) => { const old = page; [page] = await Promise.all([ctx.waitForEvent('page'), old.evaluate((x) => { window.open(x, '_blank', 'noopener'); }, u)]); ({ mouse } = page); await page.waitForLoadState('load'); await old.close(); }, turn: (d) => page.setViewportSize(d === 'wide' ? { width: height + 160, height: width - 106 } : { width, height }), away: null, lock: null, alert: async () => null, keys: async () => null, close: () => browser.close(),
  };
} else if (MODE === 'dry') {
  const { createRequire } = await import('node:module'), { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), [width, height] = (process.env.SIZE || '360x651').split('x').map(Number);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--autoplay-policy=document-user-activation-required', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...(FLAT ? ['--disable-3d-apis'] : []), ...(MIC ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] : [])] });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' }); let page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); const touch = (type, pts, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })), ...(at ? { timestamp: at } : {}) });
  js = async (code, { fire = false } = {}) => { const r = await cdp.send('Runtime.evaluate', { expression: wrap(code), returnByValue: true, awaitPromise: !fire }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return fire ? true : r.result.value; };
  hand = {
    open: (u) => page.goto(u, { waitUntil: 'load', timeout: 60000 }), tap: async (p) => { await touch('touchStart', [p]); await sleep(45); await touch('touchEnd', []); }, double: async (p) => { for (let i = 0; i < 2; i += 1) { await touch('touchStart', [p]); await sleep(35); await touch('touchEnd', []); await sleep(70); } },
    taps: async (list, gap = 90) => { const jobs = []; for (const p of list) { jobs.push(touch('touchStart', [p])); await sleep(25); jobs.push(touch('touchEnd', [])); await sleep(gap === 90 ? 45 : gap); } await Promise.all(jobs); }, // 쪽이 바빠도 손가락은 기다리지 않는다
    press: async (p, s, mid) => { await touch('touchStart', [p]); await sleep(s * 600); await mid?.(); await sleep(s * 400); await touch('touchEnd', []); },
    drag: async (a, b, { ms = 300, hold = 0, stay = 0, mid } = {}) => { const n = Math.max(3, Math.round(ms / 24)); await touch('touchStart', [a]); await sleep(hold * 1000); let born = Date.now() / 1000; for (let i = 1; i <= n; i += 1) { await touch('touchMove', [[a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]], born + ms * i / n / 1000); await sleep(ms / n); } born += ms / 1000; if (stay) { await sleep(stay * 500); await mid?.(); await sleep(stay * 500); born = Date.now() / 1000; } await touch('touchEnd', [], born + .004); },
    two: async (a, b, { ms = 500 } = {}) => { await touch('touchStart', [a]); await sleep(120); await touch('touchStart', [a, b]); await sleep(ms); await touch('touchEnd', [b]); await sleep(200); await touch('touchEnd', []); },
    pinch: async ([x, y], k = 2) => { const at = (d) => [[x - d, y - d], [x + d, y + d]]; await touch('touchStart', at(30)); for (let i = 1; i <= 12; i += 1) { await touch('touchMove', at(30 + (30 * k - 30) * i / 12)); await sleep(20); } await touch('touchEnd', []); },
    type: (t) => page.keyboard.insertText(t), shot: (n) => page.screenshot({ path: `${OUT}/${n}.png` }).catch((e) => log('못 찍음', e.message.slice(0, 80))), back: () => page.goBack({ timeout: 4000 }).catch(() => {}), forward: () => page.goForward({ timeout: 4000 }).catch(() => {}),
    edge: async (y) => { await touch('touchStart', [[1, y]]); await sleep(200); await touch('touchCancel', []); await sleep(29); await hand.back(); }, fresh: async (u) => { const old = page; [page] = await Promise.all([ctx.waitForEvent('page'), old.evaluate((x) => { window.open(x, '_blank', 'noopener'); }, u)]); cdp = await ctx.newCDPSession(page); await page.waitForLoadState('load'); await old.close(); }, turn: (d) => page.setViewportSize(d === 'wide' ? { width: height + 88, height: width - 104 } : { width, height }), away: null, lock: null, alert: async () => null, keys: async () => null, close: () => browser.close(),
  };
}
if (MODE === 'ios') {
  const { UDID, SHARE = '/Users/Shared/level' } = process.env; let id = 0;
  const order = async (what, ms = 90000) => { const mine = id += 1; fs.writeFileSync(`${SHARE}/cmd.new`, JSON.stringify({ id: mine, ...what })); fs.renameSync(`${SHARE}/cmd.new`, `${SHARE}/cmd.json`); const r = await until(() => { const d = JSON.parse(fs.readFileSync(`${SHARE}/done.json`, 'utf8')); return d.id === mine ? d : null; }, ms, 30); if (!r) log('손가락이 답하지 않음', what); else if (r.note !== '됨') log('손가락', what.do, r.note); return r?.note ?? null; };
  if (!await until(() => fs.existsSync(`${SHARE}/done.json`), 32 * 60000, 1000)) { unsure('손가락이 켜지지 않음'); process.exit(1); }
  log('손가락 켜짐');
  hand = {
    order, open: (url) => order({ do: 'open', url }), fresh: (url) => order({ do: 'open', url }), tap: ([x, y]) => order({ do: 'tap', x, y }), double: ([x, y]) => order({ do: 'double', x, y }), taps: (list) => order({ do: 'taps', list }),
    press: async ([x, y], s, mid) => { const p = order({ do: 'press', x, y, s }); if (mid) await mid(); return p; },
    drag: async (a, b, { ms = 300, hold = .05, stay = 0, mid } = {}) => { const p = order({ do: 'drag', x: a[0], y: a[1], x2: b[0], y2: b[1], v: Math.max(60, Math.hypot(b[0] - a[0], b[1] - a[1]) / ms * 1000), hold, stay }); if (mid) await mid(); return p; },
    two: null, pinch: ([x, y], k = 2) => order({ do: 'pinch', x, y, k }), type: (text) => order({ do: 'type', text }), shot: async (n) => { if (!await shLater('xcrun', ['simctl', 'io', UDID, 'screenshot', `${OUT}/${n}.png`], { timeout: 60000 })) log('못 찍음', n); }, film: (n) => reel('xcrun', ['simctl', 'io', UDID, 'recordVideo', '--codec=h264', '--force', `${OUT}/${n}.mp4`], { warm: 2500 }),
    back: () => order({ do: process.env.IOS === '18' ? 'edge' : 'bar' }), edge: process.env.IOS === '18' ? (y) => order({ do: 'edge', y }) : null, bar: () => order({ do: 'bar' }), forward: () => order({ do: 'ahead' }), turn: (d) => order({ do: 'turn', to: d }),
    away: async (ms, mid) => { await order({ do: 'home' }); await sleep(ms); await mid?.(); await order({ do: 'back' }); }, lock: async (ms, mid) => { await order({ do: 'lock' }); await sleep(ms); await mid?.(); return order({ do: 'unlock' }); }, alert: (names) => order({ do: 'alert', names }), keys: () => order({ do: 'keys' }), tree: () => order({ do: 'tree' }), close: () => order({ do: 'end' }, 6000),
  };
}
if (MODE === 'android') {
  const ADB = `${process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT}/platform-tools/adb`, adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] }), shell = (c) => adb('shell', c), later = (c, ms = 90000) => shLater(ADB, ['shell', c], { timeout: ms });
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`); const APP = 'com.android.chrome/com.google.android.apps.chrome.Main', r = (v) => v.map((n) => Math.round(n)).join(' ');
  log('안드로이드', shell('getprop ro.build.version.release').trim(), '크롬', (shell('dumpsys package com.android.chrome | grep versionName').match(/versionName=(\S+)/) || [])[1] || '없음');
  shell(`am start -W -n ${APP} -a android.intent.action.VIEW -d '${HOST}/front'`); await sleep(6000); adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote');
  let ws = null, id = 0, aim = ''; const waiting = new Map(); // aim: 이을 창의 주소. 비었으면 맨 앞 창
  const link = async () => { for (let i = 0; ; i += 1) { try { const list = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) })).json(), line = new WebSocket((list.find((x) => x.type === 'page' && x.url === aim) ?? list.find((x) => x.type === 'page' && x.url.startsWith('http'))).webSocketDebuggerUrl); await new Promise((ok, no) => { line.onopen = ok; line.onerror = () => no(new Error('이어지지 않음')); }); line.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id); }; line.onclose = () => { if (ws === line) ws = null; }; ws = line; return; } catch (e) { if (i > 30) throw e; await sleep(2000); } } };
  const send = async (method, params = {}, ms = 30000) => { if (!ws) await link(); return new Promise((ok, no) => { const n = id += 1, t = setTimeout(() => { waiting.delete(n); no(new Error(`${method} 답이 없음`)); }, ms); waiting.set(n, (d) => { clearTimeout(t); if (d.error) no(new Error(d.error.message)); else ok(d.result); }); ws.send(JSON.stringify({ id: n, method, params })); }); };
  await link();
  js = async (code, { ms = 25000, fire = false } = {}) => { const r = await send('Runtime.evaluate', { expression: wrap(code), returnByValue: true, awaitPromise: !fire }, ms); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return fire ? true : r.result.value; };
  const move = (a, b, n, gap) => Array.from({ length: n }, (_, i) => `${gap ? `sleep ${gap}; ` : ''}input motionevent MOVE ${r([a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n])}`).join('; ');
  hand = {
    shell, adb, send, open: async (url) => { await send('Page.navigate', { url }).catch((e) => log('여는 중', e.message)); }, fresh: async (url) => { shell(`am start -W -n ${APP} -a android.intent.action.VIEW -d '${url}'`); await sleep(5000); aim = url; const old = ws; ws = null; old?.close(); await link(); aim = ''; }, front: async () => { shell(`am start -W -n ${APP}`); }, tap: (p) => later(`input tap ${r(p)}`), double: (p) => later(`input tap ${r(p)}; input tap ${r(p)}`), taps: (list) => later(list.map((p) => `input tap ${r(p)}`).join('; ')),
    press: async (p, s, mid) => { const run = later(`input swipe ${r(p)} ${r(p)} ${Math.round(s * 1000)}`); if (mid) await mid(); return run; },
    drag: async (a, b, { ms = 300, hold = 0, stay = 0, mid } = {}) => { if (!stay && !hold) return later(`input swipe ${r(a)} ${r(b)} ${Math.round(ms)}`); const run = later(`input motionevent DOWN ${r(a)}; sleep ${hold}; ${move(a, b, 8, 0)}; sleep ${stay}; input motionevent UP ${r(b)}`); if (mid) await mid(); return run; },
    two: async (a, b, { ms = 500 } = {}) => { const { k, x, y } = fits.tall, at = ([px, py], n) => ({ x: (px - x) / k, y: (py - y) / k, id: n }), touch = (type, touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints }); await touch('touchStart', [at(a, 0)]); await sleep(150); await touch('touchStart', [at(a, 0), at(b, 1)]); await sleep(ms); await touch('touchEnd', [at(b, 1)]); await sleep(200); await touch('touchEnd', []); },
    pinch: async (p, k = 2) => { const f = fits.tall; await send('Input.synthesizePinchGesture', { x: (p[0] - f.x) / f.k, y: (p[1] - f.y) / f.k, scaleFactor: k, relativeSpeed: 400, gestureSourceType: 'touch' }); },
    type: (t) => (/^[\x20-\x7e]*$/.test(t) ? later(`input text '${t.replace(/ /g, '%s')}'`) : send('Input.insertText', { text: t })), shot: async (n) => { const b = await shLater(ADB, ['exec-out', 'screencap', '-p'], { timeout: 60000 }); if (b?.length > 1000) fs.writeFileSync(`${OUT}/${n}.png`, b); else log('못 찍음', n); },
    film: async (n) => { const go = (size) => reel(ADB, ['shell', `screenrecord ${size} --bit-rate 2500000 --time-limit 170 /sdcard/film.mp4`], { end: () => later('pkill -2 screenrecord') }), stop = await go('--size 360x780') ?? await go(''); return stop && (async () => { await stop(); await sleep(800); await shLater(ADB, ['pull', '/sdcard/film.mp4', `${OUT}/${n}.mp4`], { timeout: 60000 }); }); },
    /** 나누기 창이 앱을 덮고 있으면 뒤로 단추로 닫는다. 창이 없을 때 뒤로 가면 앱 안에서 뒤로 가 버리니 맨 앞이 무엇인지부터 본다 */
    unshare: async () => { for (let i = 0; i < 4; i += 1) { const top = String(await later('dumpsys window | grep -E "mCurrentFocus"') ?? ''); if (!/chooser|resolver/i.test(top)) return i ? '닫음' : `없음 ${top.trim().slice(0, 120)}`; await later('input keyevent KEYCODE_BACK'); await sleep(1800); } return '안 닫힘'; },
    back: () => later('input keyevent KEYCODE_BACK'), forward: () => later('input keyevent KEYCODE_FORWARD'), turn: async (d) => { shell('settings put system accelerometer_rotation 0'); shell(`settings put system user_rotation ${d === 'wide' ? 1 : 0}`); await sleep(1500); },
    away: async (ms, mid) => { shell('input keyevent KEYCODE_HOME'); await sleep(ms); await mid?.(); shell(`am start -W -n ${APP}`); }, lock: async (ms, mid) => { shell('input keyevent KEYCODE_SLEEP'); await sleep(ms); await mid?.(); shell('input keyevent KEYCODE_WAKEUP'); await sleep(900); shell('wm dismiss-keyguard'); await sleep(900); },
    alert: async (names) => { for (let i = 0; i < 4; i += 1) { await later('uiautomator dump /sdcard/w.xml', 20000); const xml = String(await shLater(ADB, ['exec-out', 'cat', '/sdcard/w.xml'], { timeout: 20000 }) ?? ''); for (const name of names) { const m = new RegExp(`text="${name}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(xml); if (m) { await later(`input tap ${r([(Number(m[1]) + Number(m[3])) / 2, (Number(m[2]) + Number(m[4])) / 2])}`); return '됨'; } } await sleep(700); } return '없음'; },
    keys: async () => { const t = shell('dumpsys input_method | grep -E "mInputShown|InputShown" || true'); return /mInputShown=true|InputShown=true/.test(t) ? '있음' : '없음'; }, close: () => ws?.close(), why: async () => { fs.writeFileSync(`${OUT}/logcat.txt`, await shLater(ADB, ['logcat', '-d', '-t', '3000'], { timeout: 60000 }) || ''); },
  };
}

// ── 쪽의 모습 ──
const state = () => js('__eye.state()'), time = () => js('__eye.now()'), see = (ok, ms = 8000 * SLOW, gap = 90) => until(async () => { const s = await state(); return s && await ok(s) ? s : null; }, ms, gap);
/** 그때부터의 기록 가운데 이름이 맞는 것 */
const since = (t, kinds = /./) => js(`__eye.since(${t}, ${kinds})`), heard = async (t, ms = 3000 * SLOW) => (await until(async () => { const h = await js(`__eye.heard(${t})`); return h[1] > .01 ? h : null; }, ms, 200)) ?? [0, 0];
/** 눈의 기록을 파일에 남긴다. 쪽을 옮겨 가면 지워지므로 옮기기 앞에 부른다 */
const keep = async (tag = now) => { const all = await js('({ born: Math.round(performance.timeOrigin), log: __eye.log, err: __eye.err, asleep: __eye.audio.asleep })').catch(() => null); if (all) fs.appendFileSync(`${OUT}/eye.jsonl`, `${JSON.stringify({ step: tag, ...all })}\n`); };

// ── 자리 맞추기 ── 화면의 점 = 쪽의 점 × k + (x, y). 세웠을 때와 눕혔을 때가 다르다
const fits = {}; let fit = { k: 1, x: 0, y: 0 };
const toDevice = async (points) => { const [ox, oy, z] = await js('__eye.sight()') ?? [0, 0, 1]; return points.map(([x, y]) => [(x - ox) * z * fit.k + fit.x, (y - oy) * z * fit.k + fit.y]); };
/** 화면의 한 점을 진짜로 눌러 쪽이 받은 자리와 견준다 */
const calibrate = async (way, spots) => { for (const [i, [sx, sy]] of [...spots, ...spots].entries()) { const t = await time(); await hand.tap([sx, sy]); const e = await until(async () => (await since(t, /^pointerdown$/))[0], 9000, 150); if (e) { const k = MODE === 'android' ? 2 : 1, z = (await js('__eye.vv()'))?.[4] ?? 1; fit = fits[way] = { k, x: sx - e[2] * k * z, y: sy - e[3] * k * z }; log('자리 맞춤', way, fit); return true; } log('맞추는 누름이 닿지 않음', way, i); } return false; };

// ── 손 ── 자리는 쪽의 자리로 말한다
const shot = async (tag) => { count += 1; const name = `${String(count).padStart(2, '0')}-${now}-${tag}`.replace(/[\s/]+/g, '_'); await hand.shot(name); return name; };
/** 다 선 화면을 찍는다. 안드로이드의 가상 기기는 쪽이 바뀐 뒤 화면이 몇 초 늦게 따라온다. 쪽이 장을 몇 번 더 그릴 때까지 기다리고, 같은 그림이 이어 나올 때까지 같은 이름으로 다시 찍는다(움직이는 그림이면 다섯 번에서 그친다). 그 순간을 잡아야 하는 것은 shot이다 */
const still = async (tag) => {
  if (MODE !== 'android') return shot(tag); await js('new Promise((r) => { let n = 0; const go = () => ((n += 1) > 4 ? setTimeout(r, 100) : requestAnimationFrame(go)); requestAnimationFrame(go); setTimeout(r, 5000); })', { ms: 8000 }).catch(() => {}); await sleep(1500);
  const name = await shot(tag), size = () => fs.statSync(`${OUT}/${name}.png`, { throwIfNoEntry: false })?.size ?? 0; let was = size(); for (let i = 0; i < 4; i += 1) { await sleep(1100); await hand.shot(name); const n = size(); if (Math.abs(n - was) < was * .004) break; was = n; } return name;
};
/** 녹화를 켠다. 답: at(말)은 그때가 녹화의 몇 ms인지 적고, stop()은 끄고 기록에 남긴다. 까만 장이 번쩍였는지는 받은 뒤 flash.py로 본다. 이 PC의 흉내에서는 찍지 않는다 */
const film = async (tag) => { if (!hand.film) return { at() {}, stop: async () => null }; count += 1; const name = `${String(count).padStart(2, '0')}-${now}-${tag}`.replace(/[\s/]+/g, '_'), stop = await hand.film(name), t0 = Date.now(), marks = []; if (!stop) log('녹화가 안 켜짐', name); return { at(what) { marks.push([Date.now() - t0, what]); }, stop: async () => { if (!stop) return null; await stop(); note('녹화', { 파일: name, '때(ms)': marks }); return name; } }; };
/** 톡. 쪽이 받았는지 보고, 안 닿았으면 한 번 더 누른다(느린 가상 기기에서는 톡이 사라진다) */
async function tap([x, y], name = '', again = null) {
  for (let n = 0; n < 3; n += 1) {
    if (n && again) [x, y] = await again() ?? [x, y];
    const t = await time(), [p] = await toDevice([[x, y]]); await hand.tap(p); const got = await until(async () => (await since(t, /^pointerdown$/))[0], 5000, 60).catch(() => null);
    if (got) { if (Math.hypot(got[2] - x, got[3] - y) > 12) log('누른 자리가 어긋남', name, [Math.round(got[2] - x), Math.round(got[3] - y)]); return got[0]; } log('누름이 쪽에 닿지 않음', name, n ? '' : '다시 누름');
  }
  return null;
}
const press = async (at, s, mid = null) => { const [p] = await toDevice([at]), t = await time(); await hand.press(p, s, mid && (async () => { if (await until(async () => (await since(t, /^pointerdown$/))[0], 9000, 40)) await sleep(Math.min(700, s * 500)); await mid(); })); return t; };
const drag = async (a, b, opt = {}) => { const [p, q] = await toDevice([a, b]), t = await time(), { mid } = opt; await hand.drag(p, q, { ...opt, mid: mid && (async () => { await until(async () => (await since(t, /^pointerdown$/))[0], 9000, 40); await sleep((opt.hold ?? 0) * 1000 + (opt.ms ?? 300) + 250); await mid(); }) }); return t; };
/** 다 솟아 제자리에 선 젤리. q는 차례, 말, 고르는 함수 */
const pad = async (q = 0, ms = 8000 * SLOW) => { let was = null; return until(async () => { const all = (await js('__eye.pads()')).filter((p) => !p.off), p = typeof q === 'function' ? all.find(q) : typeof q === 'string' ? all.find((x) => x.word === q) : all[q], ok = p?.up && was && Math.hypot(p.x - was.x, p.y - was.y) < 1.2; was = p; return ok ? p : null; }, ms, 60); };
const tapPad = async (q = 0, ms) => { const p = await pad(q, ms); if (!p) { unsure(`누를 젤리가 없음 ${typeof q === 'function' ? '' : q}`, (await js('__eye.pads()')).map((x) => [x.word, x.up, x.off])); return null; } const t = await tap([p.x, p.y], p.word); return t === null ? null : { ...p, t }; };
const at = (sel, i = 0) => js(`__eye.at(${JSON.stringify(sel)}, ${i})`), tapEl = async (sel, i = 0, ms = 5000 * SLOW) => {
  // 종이에 실려 솟는 중이면 자리가 아직 창 밖이거나 움직인다. 느린 기기는 장이 1초에 한두 번 바뀌어 움직이는 도중에도 두 번 같게 나온다. 창 안에서 한동안 멎어 있는 자리만 누르고, 안 닿았으면 다시 잰다
  const rest = MODE === 'android' ? 600 : 100, find = async () => { let was = null, from = 0; return until(async () => { const { v, H } = await js(`({ v: __eye.at(${JSON.stringify(sel)}, ${i}), H: innerHeight })`), same = v && was && v.every((n, j) => Math.abs(n - was[j]) < 1.2); was = v; if (!same || v[1] < 0 || v[1] > H) { from = Date.now(); return null; } return Date.now() - from >= rest ? v : null; }, ms, 60); };
  const p = await find(); if (!p) { unsure(`누를 것이 없음 ${sel}`); return null; } return tap([p[0], p[1]], sel, find);
};
/** 찍고, 글과 젤리가 가리거나 잘리지 않았는지 잰다 */
const mark = async (tag, { faults = true } = {}) => { const name = await still(tag); if (!faults) return name; const f = await js('__eye.faults()').catch(() => ['못 잼']); if (f.length) check(false, `${tag}: 가리거나 잘린 것`, f); else log(`${tag}: 가리거나 잘린 것 없음`); return name; };
/** 손길 하나 뒤에 생기면 안 되는 일: 글이 골라짐, 메뉴, 확대, 밀림, 새로고침 */
const calm = async (t, born, what) => { const s = await state(), bad = []; if (Math.abs(s.born - born) > 1000) bad.push('쪽이 다시 열림'); else { const l = await since(t, /글이 골라짐|contextmenu|메뉴 막음|쪽 밀림/), menu = l.some((x, i) => x[1] === 'contextmenu' && /^(img|a|video|textarea|input)\b/.test(x[4] ?? '') && l[i + 1]?.[2] !== true), real = l.filter((x) => menu || !/contextmenu|메뉴 막음/.test(x[1])); if (real.length) bad.push(...real.slice(0, 6).map((x) => x.slice(1).join(' '))); } if (Math.abs((s.vv?.[4] ?? 1) - 1) > .01) bad.push(`확대 ${s.vv[4]}배`); if (s.vv && (Math.abs(s.vv[2]) > 1 || Math.abs(s.vv[3]) > 1)) bad.push(`화면이 밀림 ${s.vv.slice(2, 4)}`); if (Math.abs(s.scroll[1]) > 1) bad.push(`쪽이 밀림 ${s.scroll}`); check(!bad.length, `${what}: 골라짐, 메뉴, 확대, 밀림, 새로고침이 없다`, bad.length ? bad : ''); return bad; };

// ── 옮겨 가기 ──
/** 앞 쪽을 하나 두고 진짜로 눌러 앱에 들어간다. 그래야 사파리와 크롬이 뒤로 갈 데를 손님이 만든 것으로 친다. clear면 기록을 지우고 처음 온 사람으로 들어간다 */
async function enter(query = '', { clear = false, run = '' } = {}) {
  await keep(); await hand.open(`${HOST}/front?n=${Date.now()}&go=${encodeURIComponent(`/synk-rally/${query}`)}`); const f = await until(async () => { const s = await state(); return s.url.startsWith('/front') && s.url.includes('go=') && !s.hidden ? s : null; }, 90000, 200); if (!f) { unsure('앞 쪽이 열리지 않음'); return null; }
  if (clear) await js('(localStorage.clear(), sessionStorage.clear(), 1)'); if (run) await js(run); await sleep(MODE === 'dry' ? 200 : 900);
  for (let n = 0; n < 3; n += 1) { const go = await at('#go'), [p] = await toDevice([[go[0], go[1]]]); await hand.tap(p); const s = await until(async () => { const v = await state(); return v.url.startsWith('/synk-rally/') && v.ready ? v : null; }, 60000 + 15000 * SLOW, 200); if (s) return s; if (!(await state().catch(() => null))?.url.startsWith('/front')) break; log('들어가기가 안 눌림'); }
  unsure('앱이 열리지 않음', await state().catch(() => null)); return null;
}
/** 계획을 넣고 오늘 화면에 세운다 */
const PLAN = `press.store.set({ plan: { round: 111, start: press.seoulDay(), blocks: 2, at: Date.now() }, seat: { at: 4, from: 'lv3', when: Date.now() } })`;
const jump = async (name, arg = {}) => { await js(`(press.jump(${JSON.stringify(name)}, ${JSON.stringify(arg)}), 1)`); }, study = async (id, from) => { await js(`(press.store.set({ now: null }), press.jump('study', ${JSON.stringify({ id, from })}), 1)`); // 하던 공부가 남아 있으면 섞인 차례로 이어져 다른 걸음이 나온다
  return see((s) => s.where === 'study' && s.id === id && s.at === from); };
const turn = async (d) => { await hand.turn(d); const s = await until(async () => { const v = await state(); return (d === 'wide') === (v.win[0] > v.win[1]) ? v : null; }, 25000, 200); if (fits[d]) fit = fits[d]; await sleep(500 * SLOW); return s; };
/** 두 언어의 화면 글 */
const T = (id, vars) => js(`press.T(${JSON.stringify(id)}${vars ? `, ${JSON.stringify(vars)}` : ''})`);

const kit = { MODE, UI, HOST, SLOW, IOS: process.env.IOS ?? '', FLAT: Boolean(FLAT), MIC: Boolean(MIC), hand, js, state, time, see, since, heard, keep, until, sleep, log, check, unsure, note, shot, still, film, mark, calm, tap, press, drag, pad, tapPad, at, tapEl, toDevice, enter, jump, study, turn, calibrate, T, PLAN, left, fits };
const { STEPS } = await import('./steps.mjs');
try {
  await hand.open(`${HOST}/front?n=0`); if (!await until(async () => (await state()).url.startsWith('/front'), 180000, 300)) { unsure('앞 쪽이 열리지 않음'); throw new Error('쪽과 이어지지 않음'); }
  await sleep(700 * SLOW); if (!await calibrate('tall', MODE === 'dry' ? [[150, 420]] : MODE === 'ios' ? [[180, 440], [150, 420], [200, 460]] : [[360, 1100], [360, 1000]])) throw new Error('손가락이 쪽에 닿지 않음'); { const s = await state(); note('창', { win: s.win, vv: s.vv, safe: s.safe, dpr: s.dpr, 움직임줄이기: s.calm, 보안: await js('[isSecureContext, Boolean(navigator.mediaDevices), typeof MediaRecorder, navigator.userAgent]') }); }
  for (const [name, work] of STEPS(kit)) {
    if (ONLY.length ? !ONLY.includes(name) : name === '훑기') continue; if (left() < 60000) { now = name; unsure('시간이 모자라 건너뜀'); continue; } now = name; log(`■ ${name}`);
    try { await work(); const s = await state().catch(() => null); if (s?.err?.length) check(false, '오류가 났다', s.err); } catch (e) { unsure('단계가 멈춤', String(e?.stack ?? e).slice(0, 500)); await shot('멈춤').catch(() => {}); } await keep();
  }
} catch (e) { unsure('대본이 멈춤', String(e?.stack ?? e).slice(0, 500)); }
if (site.missing.size) note('없는 파일을 불렀다', [...site.missing].slice(0, 20));
const n = (m) => results.filter((r) => r.mark === m).length; log(`끝: 통과 ${n('통과')}, 실패 ${n('실패')}, 못 봄 ${n('못 봄')}`); for (const r of results.filter((x) => x.mark === '실패')) log(`  실패 [${r.step}] ${r.what}`);
await hand.why?.(); await Promise.race([hand.close(), sleep(8000)]); site.close(); process.exit(0);
