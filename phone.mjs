// SYNK Calm을 휴대폰의 크롬에서 끝까지 눌러 본다. 쓰는 법은 README.md
//   MODE=android  깃허브의 리눅스에서: 안드로이드 에뮬레이터의 크롬. 누름과 쓸기는 adb가 화면에 직접 넣는다
//   MODE=dry      PC에서: 같은 순서를 크롬의 휴대폰 흉내로 돌려 순서만 본다
// PAGE=<주소>를 주면 그 주소를 그대로 연다(공개한 판). 없으면 SITE/calm의 사본을 연다. ONLY=<단계,…>는 그 단계만, FLAT=1은 그림 장치를 끈 크롬
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { serve } from './serve.mjs';

const { MODE = 'dry', OUT = 'out', FLAT = '', ONLY = '' } = process.env;
const PORT = Number(process.env.WEB || 8123);
const HOST = `http://localhost:${PORT}`;
const PAGE = process.env.PAGE || `${HOST}/calm/`;
const LIMIT = (Number(process.env.LIMIT_MIN) || 30) * 60000;
const START = Date.now();
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
fs.mkdirSync(OUT, { recursive: true });
const site = await serve({ site: path.resolve(process.env.SITE || 'site'), port: PORT });

const results = [];
const word = (x) => (typeof x === 'string' ? x : JSON.stringify(x));
const log = (...a) => { const line = `${((Date.now() - START) / 1000).toFixed(0).padStart(4)}초 ${a.map(word).join(' ')}`; console.log(line); fs.appendFileSync(`${OUT}/log.txt`, `${line}\n`); };
const check = (ok, what, detail = '') => { results.push([Boolean(ok), what]); log(`${ok ? '통과' : '실패'} ${what}${detail === '' ? '' : ` — ${word(detail)}`}`); return Boolean(ok); };

// ---------------------------------------------------------------- 기기: js(쪽에서 돌릴 글), go(주소), path(점들, 한 마디 ms) = 떼지 않고 쓸기, flick(점, 점, 누를 점) = 빠르게 쓸고 곧바로 누르기, hold(점, 될 때까지) = 꾹 누르고 있기, shot(이름), turn(눕히기)
let phone;
if (MODE === 'dry') {
  const { createRequire } = await import('node:module');
  const { chromium } = createRequire(new URL('../../../../package.json', import.meta.url))('playwright');
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', ...(FLAT ? ['--disable-3d-apis'] : [])] });
  const up = { width: 360, height: 668 };
  const [w, h] = (process.env.WIDE || '739x256').split('x').map(Number); // 눕힌 창. 갤럭시의 크롬에서 막대를 뺀 크기
  const cx = await browser.newContext({ viewport: up, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await cx.newPage();
  const cdp = await cx.newCDPSession(pg);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  phone = {
    /** pg.evaluate는 손님이 누른 것으로 쳐서 소리를 열어 버린다 */
    async js(expression) { const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    go: (u) => pg.goto(u, { waitUntil: 'load', timeout: 60000 }),
    async path(points, ms) {
      await touch('touchStart', ...points[0]);
      if (points.length < 2) await sleep(ms);
      for (let i = 1; i < points.length; i += 1) for (let k = 1, n = Math.round(ms / 40); k <= n; k += 1) {
        await touch('touchMove', ...[0, 1].map((j) => points[i - 1][j] + (points[i][j] - points[i - 1][j]) * (k / n)));
        await sleep(36);
      }
      await touch('touchEnd');
    },
    async flick(a, b, then) {
      await touch('touchStart', ...a);
      for (let k = 1; k <= 8; k += 1) { await touch('touchMove', ...[0, 1].map((j) => a[j] + (b[j] - a[j]) * (k / 8))); await sleep(10); }
      await touch('touchEnd');
      await sleep(100);
      await phone.path([then], 40);
    },
    async hold(p, done) { await touch('touchStart', ...p); await done(); await touch('touchEnd'); },
    shot: (name) => pg.screenshot({ path: `${OUT}/${name}.png` }),
    turn: (flat) => pg.setViewportSize(flat ? { width: w, height: h } : up),
    close: () => browser.close(),
  };
} else {
  const ADB = `${process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT}/platform-tools/adb`;
  const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
  const shell = (c) => adb('shell', c);
  const later = (a, timeout = 90000) => new Promise((ok) => { execFile(ADB, a, { maxBuffer: 64 << 20, encoding: 'buffer', timeout }, (e, out) => ok(e ? null : out)); });
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  log('안드로이드', shell('getprop ro.build.version.release').trim(), shell('getprop ro.product.model').trim(), '크롬', (shell('dumpsys package com.android.chrome | grep versionName').match(/versionName=(\S+)/) || [])[1] || '없음');
  const front = (url) => shell(`am start -W -n com.android.chrome/com.google.android.apps.chrome.Main${url ? ` -a android.intent.action.VIEW -d '${url}'` : ''}`);
  front(`${HOST}/ok`);
  await sleep(6000);
  adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote');
  let ws;
  let id = 0;
  const waiting = new Map();
  for (let i = 0; !ws; i += 1) {
    try {
      const list = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) })).json();
      const line = new WebSocket(list.find((x) => x.type === 'page' && x.url.startsWith('http')).webSocketDebuggerUrl);
      await new Promise((ok, no) => { line.onopen = ok; line.onerror = () => no(new Error('이어지지 않음')); });
      line.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id); };
      ws = line;
    } catch (e) { if (i > 30) throw e; await sleep(2000); }
  }
  const send = (method, params = {}) => new Promise((ok, no) => {
    const n = ++id;
    const to = setTimeout(() => { waiting.delete(n); no(new Error(`${method} 답이 없음`)); }, 30000);
    waiting.set(n, (d) => { clearTimeout(to); if (d.error) no(new Error(d.error.message)); else ok(d.result); });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  // 화면의 점과 쪽의 점을 맞춘다: 화면 가운데를 한 번 눌러 쪽이 받은 자리와 견준다
  const [W, H] = shell('wm size').match(/(\d+)x(\d+)\s*$/).slice(1).map(Number);
  let fit = null;
  for (let i = 0; i < 6 && !fit; i += 1) {
    shell(`input tap ${W / 2} ${H / 2}`);
    await sleep(1500);
    const hit = await js('window.__hit&&__hit.pop()');
    if (hit) fit = { k: hit[4], x: W / 2 - hit[0] * hit[4], y: H / 2 - hit[1] * hit[4] };
  }
  check(fit, '손가락 자리 맞춤', fit || '');
  fit ||= { k: 2, x: 0, y: 0 };
  const on = ([x, y]) => `${Math.round(x * fit.k + fit.x)} ${Math.round(y * fit.k + fit.y)}`;
  phone = {
    js,
    async go(u) {
      await send('Page.enable');
      await send('Page.navigate', { url: u }).catch((e) => log('여는 중', e.message));
      for (const t = Date.now(); Date.now() - t < 120000; await sleep(500)) if (await js('document.readyState==="complete"&&location.href!=="about:blank"').catch(() => false)) return;
      throw new Error('쪽이 2분 동안 답하지 않음');
    },
    async path(points, ms) {
      if (points.length < 2) { await later(['shell', ms < 200 ? `input tap ${on(points[0])}` : `input swipe ${on(points[0])} ${on(points[0])} ${ms}`]); return; }
      const cmd = [`input motionevent DOWN ${on(points[0])}`];
      for (let i = 1; i < points.length; i += 1) for (let k = 1, n = Math.round(ms / 160); k <= n; k += 1) cmd.push(`sleep 0.12; input motionevent MOVE ${on([0, 1].map((j) => points[i - 1][j] + (points[i][j] - points[i - 1][j]) * (k / n)))}`);
      cmd.push(`input motionevent UP ${on(points.at(-1))}`);
      await later(['shell', cmd.join('; ')]);
    },
    async flick(a, b, then) { await later(['shell', `input swipe ${on(a)} ${on(b)} 80; input tap ${on(then)}`]); },
    async hold(p, done) { shell(`input motionevent DOWN ${on(p)}`); await done(); shell(`input motionevent UP ${on(p)}`); },
    async shot(name) { const b = await later(['exec-out', 'screencap', '-p']); if (b?.length > 1000) fs.writeFileSync(`${OUT}/${name}.png`, b); else log('못 찍음', name); },
    async turn(flat) { shell('settings put system accelerometer_rotation 0'); shell(`settings put system user_rotation ${flat ? 1 : 0}`); await sleep(2500); },
    close: () => ws.close(),
    shell, adb, front,
    async why() { fs.writeFileSync(`${OUT}/logcat.txt`, await later(['logcat', '-d', '-t', '3000']) || ''); },
  };
}

// ---------------------------------------------------------------- 읽기와 기다리기
const look = async () => { const s = await phone.js('window.__look?__look():{ready:0,ev:[],err:[]}'); if (s.ev.length) log('  ·', s.ev.join(' | ')); return s; };
/** 가상 기기는 몹시 느릴 때가 있다. 정한 때가 아니라 그 모습이 될 때까지 기다린다. 끝내 안 되면 마지막 모습을 돌려준다(ok가 거짓) */
async function until(ok, ms = 20000) {
  for (const t = Date.now(); ; await sleep(300)) { const s = await look().catch(() => ({ ev: [], err: [] })); if (ok(s) || Date.now() - t > ms) return { ...s, ok: Boolean(ok(s)) }; }
}
const brief = (s) => ({ 화면: `${s.view} ${s.step} ${s.room}`, 글: s.words, 숨: `${s.status} ${s.sec}초`, 소리: `${s.audio} ${s.db}dB ${s.clock}초`, 장: `${s.frames}장 결 ${s.quality}` });
/** 단추가 움직이는 중이면 멈춘 뒤의 자리를 돌려준다 */
async function spot(name) {
  let [a, b] = [null, (await look()).at?.[name]];
  for (let i = 0; i < 20 && (!b || !a || Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 1); i += 1) { await sleep(250); [a, b] = [b, (await look()).at?.[name]]; }
  return b;
}
/** 단추를 누르고 done의 모습이 될 때까지 기다린다. 1초에 네 장 그리는 가상 기기에서는 톡이 사라질 때가 있어 세 번까지 누르고, 다시 누른 것은 적어 둔다. 멈춤과 그만하기는 4.5초 뒤에 물러나므로, 물러나 있으면 먼저 불러낸다 */
async function press(name, done, ms = 9000) {
  for (let n = 1; ; n += 1) {
    const hides = name === 'pause' || name === 'stop';
    if (hides && !(await look()).shown) await peek();
    const b = hides ? (await until((v) => v.at?.[name], 3000)).at?.[name] : await spot(name); // 떠오르는 첫 장에서는 아직 손길을 받지 않는다
    if (b) await phone.path([b.slice(0, 2)], 60); else log('보이는 단추가 없음', name);
    const s = await until(done, ms);
    if (s.ok || n === 3) return s;
    log('다시 누름', name, JSON.stringify({ 화면: `${s.view} ${s.step}`, 시트: s.sheet, 메뉴: s.menu, 깊이: s.deep }));
  }
}
/** 만지지 않고 시작하기. 글쇠에만 보이는 단추라, 진짜로 톡 건드려 소리부터 연 뒤 그 단추가 하는 일을 시킨다 */
async function begin() {
  await tap();
  await until((v) => v.audio === 'running', 9000);
  await phone.js('(({ S, lead }) => { if (S.step === "pick") document.querySelector("#begin").click(); else if (S.step === "learn") lead({ n: 0 }); })(__synkCalmDebug.shell)');
  return until((v) => v.step === 'lead' && v.status === 'running' && v.audio === 'running', 20000);
}
/** 화면 한복판의 톡 */
const tap = async () => { const { size: [w, h] } = await look(); await phone.path([[w * 0.62, h * 0.5]], 60); };
/** 나와 있는 조작이 물러나기를 기다렸다가 톡 건드려 다시 부른다 */
const peek = async () => { if ((await look()).shown) await until((s) => !s.shown, 12000); await tap(); return until((s) => s.shown, 6000); };
const fits = (s, what) => check(!s.fit?.length, `${what}: 밖으로 나가거나 겹치거나 잘린 것이 없다`, s.fit?.length ? s.fit : s.size);
/** 가상 기기는 쪽이 다 그린 뒤에도 화면에 늦게 올린다. 보일 때까지 기다리고 얼마나 늦었는지 적는다 */
const visible = async (name, what) => {
  const from = Date.now();
  for (;;) {
    await phone.shot(name);
    const [mean, spread] = light(name);
    const ok = mean > 6 && spread > 4;
    const late = Date.now() - from;
    if (!ok && late < 25000) { await sleep(1500); continue; }
    check(ok, `${what}: 그림이 화면에 실제로 보인다`, { 밝기: mean, 고르지않음: spread, 늦은초: +(late / 1000).toFixed(1) });
    return;
  }
};

/** 찍힌 그림 가운데의 밝기와 고르지 않은 정도. 앱이 「그렸다」고 해도 가상 기기의 화면은 검을 수 있다 */
function light(name) {
  const b = fs.readFileSync(`${OUT}/${name}.png`);
  const parts = [];
  let [w, h, wide] = [0, 0, 4];
  for (let at = 8; at < b.length;) { const n = b.readUInt32BE(at); const kind = b.toString('latin1', at + 4, at + 8); const d = b.subarray(at + 8, at + 8 + n); if (kind === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); wide = d[9] === 6 ? 4 : 3; } else if (kind === 'IDAT') parts.push(d); at += n + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const row = w * wide;
  const out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y += 1) {
    const from = y * (row + 1);
    const o = y * row;
    for (let i = 0; i < row; i += 1) {
      const [l, u, c] = [i >= wide ? out[o + i - wide] : 0, y ? out[o + i - row] : 0, i >= wide && y ? out[o + i - row - wide] : 0];
      const [pa, pb, pc] = [Math.abs(u - c), Math.abs(l - c), Math.abs(l + u - 2 * c)];
      out[o + i] = raw[from + 1 + i] + [0, l, u, (l + u) >> 1, pa <= pb && pa <= pc ? l : pb <= pc ? u : c][raw[from]];
    }
  }
  const v = [];
  for (let y = Math.round(h * 0.22); y < h * 0.8; y += 6) for (let x = 3; x < w; x += 6) v.push(out[y * row + x * wide + 1]);
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  return [mean, Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length)].map((x) => Math.round(x));
}

// ---------------------------------------------------------------- 단계
let lost = 0; // 기기가 굳으면 남은 단계를 하나씩 기다리지 않고 끝낸다
async function step(name, fn, most = 6) {
  if (ONLY && !ONLY.split(',').includes(name)) return;
  if (lost > 1 || Date.now() - START > LIMIT) { log('건너뜀', name); results.push([null, name]); return; }
  log(`── ${name}`);
  let to;
  try { await Promise.race([fn(), new Promise((_, no) => { to = setTimeout(() => no(new Error(`${most}분을 넘김`)), most * 60000); })]); lost = 0; } catch (e) {
    lost = /답이 없음|답하지 않음|넘김/.test(String(e)) ? lost + 1 : 0;
    check(false, `${name}: 도중에 멈춤`, String(e.stack || e).slice(0, 400));
    await phone.shot(`멈춤-${name.replace(/\s/g, '-')}`);
    await phone.why?.();
  } finally { clearTimeout(to); }
}
/** 새로 연다. 주소 값이 있으면 그 방까지 */
async function open(query = '') {
  await phone.go(`${HOST}/ok`);
  await phone.go(PAGE + query);
  if (process.env.PAGE) throw new Error('공개한 판에는 look.js를 끼울 수 없다. PC에서 hands로 본다');
  return until((s) => s.ready, 120000);
}
/** 손으로 세 번 숨 쉰다. 커튼은 누르고 떼고, 다른 방은 떼지 않고 쓸어 올리고 내린다 */
async function breathe(room) {
  const { size: [w, h] } = await look();
  const x = w * 0.62;
  if (room === 'curtain') for (let i = 0; i < 3; i += 1) { await phone.path([[x, h * 0.5]], 1700); await sleep(1900); } else await phone.path([0, 1, 0, 1, 0].map((k) => [x, h * (k ? 0.38 : 0.66)]), 1800);
}

if (!FLAT) await step('첫 화면', async () => {
  const t0 = Date.now();
  const s = await open();
  check(s.ok, '첫 화면에 빛이 든다', `${((Date.now() - t0) / 1000).toFixed(1)}초`);
  await sleep(2500);
  const [a, b] = [await look(), await until((v) => v.clips.split(',').every((c) => Number(c) > 0), 15000)];
  check(b.ok, '그림들이 움직인다', [a.clips, b.clips]);
  await visible('01-home', '첫 화면');
  fits(b, '첫 화면');
});

const PICK = { curtain: '커튼이 숨을 쉬고 있어요', strings: '줄을 하나 튕겨 보세요', noya: '노야가 자고 있어요' };
for (const room of FLAT ? [] : Object.keys(PICK)) await step(room, async () => {
  if ((await look()).view !== 'home') await open();
  const t0 = Date.now();
  let s = await press(room, (v) => v.view === 'room' && v.ready, 60000);
  check(s.ok && s.words.startsWith(PICK[room]) && !s.flat, '누르면 방이 열린다', { 걸린초: ((Date.now() - t0) / 1000).toFixed(1), ...brief(s) });
  check(s.audio === 'running', '손대기 전에 소리 길이 열려 있다', s.audio);
  await sleep(1500);
  await visible(`${room}-1-pick`, '고르기');
  fits(await look(), '고르기');
  await breathe(room);
  s = await until((v) => v.step === 'lead', 40000);
  check(s.ok && s.read > 2.3 && s.read < 9, '손에서 지금 숨을 읽고 이끌기 시작한다', { 읽은초: s.read, ...brief(s) });
  await phone.shot(`${room}-2-read`);
  let top = -99;
  const from = s.turn;
  for (const t = Date.now(); Date.now() - t < 9000;) { s = await look(); top = Math.max(top, s.db); }
  check(top > -70 && s.audio === 'running' && s.turn > from, '이끄는 소리가 숨마다 이어진다', { 가장큰소리: top, 적은숨: [from, s.turn] });
  const [f0, w0] = [s.frames, s.wall];
  await sleep(4000);
  s = await look();
  log('1초에 그린 장', ((s.frames - f0) / ((s.wall - w0) / 1000)).toFixed(1), '결', s.quality);
  s = await peek();
  check(s.ok && /^\d+:\d\d 남음$/.test(s.left), '톡 건드리면 남은 시간과 단추가 나온다', s.left);
  await visible(`${room}-3-lead`, '이끄는 화면');
  fits(await look(), '이끄는 화면');
  s = await press('pause', (v) => v.status === 'paused' && v.audio === 'suspended');
  check(s.ok, '멈추면 숨과 소리가 함께 선다', brief(s));
  s = await press('pause', (v) => v.status === 'running' && v.audio === 'running');
  check(s.ok, '이어 가면 함께 이어진다', brief(s));
  await peek();
  s = await press('stop', (v) => v.view === 'done');
  check(s.ok && s.last > 0, '그만하면 끝 화면에 두 숨이 선다', { 처음: s.first, 마지막: s.last, 글: s.words });
  await sleep(1600);
  await phone.shot(`${room}-4-end`);
  fits(await look(), '끝 화면');
  if (room === 'noya') {
    s = await press('tomorrow', (v) => v.low === 1);
    check(s.low === 1 && s.words.startsWith('내일은 하나만'), '내일은 가볍게를 누르면 등이 낮아지고 대답한다', { 등: s.low, 글: s.words });
    await sleep(1600);
    await phone.shot(`${room}-5-tomorrow`);
  }
  s = await press('homeBtn', (v) => v.view === 'home' && v.ready && !v.clips.includes('멈춤') && !v.deep, 20000);
  check(s.ok, '처음으로 가면 세 그림이 다시 움직인다', { 그림: s.clips, 쌓인칸: s.deep });
});

if (!FLAT) await step('유리창', async () => {
  const fog = (...spots) => phone.js(`__fog(${JSON.stringify(spots).slice(1, -1)})`);
  /** 김은 다음 장을 그릴 때 바뀐다. 1초에 한 장도 못 그리는 기기에서 곧바로 읽으면 앞의 것이 온다. ok가 될 때까지 다시 읽는다 */
  const settle = async (ok, ms, ...spots) => { for (const t = Date.now(); ; await sleep(400)) { const now = await fog(...spots); if (ok(now) || Date.now() - t > ms) return now; } };
  /** 가상 기기는 그린 것을 화면에 3초쯤 늦게 올린다. 그만큼 기다렸다 찍는다 */
  const later = async (name) => { await sleep(3500); await phone.shot(name); };
  /** 가로로 문지른다. y는 화면 높이의 몫 */
  const rub = async (y, ms) => { const { size: [w, h] } = await look(); await phone.path([[w * 0.2, h * y], [w * 0.8, h * y]], ms); };
  if ((await look()).view !== 'home') await open();
  let s = await press('window', (v) => v.view === 'room' && v.ready, 60000);
  check(s.ok && !s.flat && s.audio === 'running', '누르면 방이 열리고 소리 길도 열려 있다', brief(s));
  check((await until((v) => v.rung >= 1, 30000)).ok, '들어서면 풍경이 한 번 운다');
  s = await until((v) => v.words?.includes('적어 보세요'), 40000);
  await visible('window-1-frost', '서린 창');
  fits(s, '서린 창');
  const rung = (await look()).rung; // 풍경은 창 위쪽이 걷히는 5초쯤에 운다. 느린 기계에서는 적은 자리를 보는 사이에 이미 울어 있다
  await rub(0.7, 1400);
  let at = await settle((a) => a[0] < 0.5, 15000, [0.5, 0.7], [0.5, 0.92]);
  await later('window-2-write');
  check((await look()).wrote && at[0] < 0.5 && at[1] > 0.6, '손끝이 지난 자리만 맑아진다', at);
  s = await until((v) => v.clear >= 38, 480000); // 걷히는 시간도 그린 장으로 간다. 1초에 한 장 그리는 기기에서는 38초가 몇 분이 된다
  at = await fog([0.5, 0.4], [0.5, 0.9]);
  await visible('window-3-night', '다 걷힌 밤');
  check(s.ok && s.rung > rung && Math.max(...at) < 0.1, '저절로 다 걷히고 풍경이 운다', at);
  fits(await look(), '다 걷힌 밤');
  const { size: [w, h] } = await look();
  // 누른 시간은 그린 장으로 센다. 1초에 한 장도 못 그리는 기기에서는 늦게 차므로, 정한 초가 아니라 김이 찰 때까지 누른다
  await phone.hold([w * 0.5, h * 0.5], () => settle((a) => Math.min(...a) > 0.9, 60000, [0.5, 0.5], [0.4, 0.6]));
  at = await fog([0.5, 0.5], [0.4, 0.6]);
  await later('window-4-breath');
  check(Math.min(...at) > 0.5, '꾹 누르면 다시 서린다', at);
  // 크롬은 빠르게 쓸고 나면 화면이 미끄러지는 줄 알고 길게는 1초까지 누름을 삼킨다. calm.mjs가 쓰는 움직임을 막아 두었다.
  // 늦게 누르면 고장 난 앱에서도 눌린다. 쪽 안의 시계로 [쓸기에 걸린 ms, 뗀 뒤 누르기까지 ms]를 재서 1초 안에 누른 것만 센다
  await phone.js(`(() => { let down = 0, up = 0; window.__beat = []; addEventListener('pointerdown', (e) => { if (e.target.closest('button')) window.__beat = [up - down, e.timeStamp - up].map(Math.round); else down = e.timeStamp; }, true); addEventListener('pointerup', (e) => { if (!e.target.closest('button')) up = e.timeStamp; }, true); })()`);
  const tries = [];
  const soon = () => tries.filter(([, drawn, gap]) => drawn < 500 && gap < 1000).length;
  while (tries.length < 8 && soon() < 3) {
    await phone.flick([w * 0.15, h * 0.5], [w * 0.85, h * 0.5], (await spot('more')).slice(0, 2));
    tries.push([(await until((v) => v.menu, 8000)).ok, ...await phone.js('window.__beat')]);
    await phone.js('window.__beat = []; __synkCalmDebug.app.menus.hide()');
    await until((v) => !v.menu, 8000);
    await sleep(1200);
  }
  check(soon() === 3 && tries.every(([hit]) => hit), '빠르게 쓸고 곧바로 누른 단추도 눌린다', tries);
  if (MODE === 'android') {
    await rub(0.7, 1400);
    phone.shell('input keyevent KEYCODE_HOME');
    await sleep(6000);
    phone.front();
    await until((v) => !v.hidden, 30000);
    at = await fog([0.5, 0.7], [0.2, 0.7]);
    await later('window-5-return');
    check(Math.min(...at) > 0.9, '다른 앱에 다녀오면 적은 것이 없다', at);
    s = await press('help', (v) => v.sheet === 'near');
    await later('window-6-help');
    check(s.ok, '도움 전화가 열린다');
    // 밀 글이 없는 시트에서도 크롬은 쓸고 난 뒤의 누름을 삼킨다. 급할 때 누르는 전화라 따로 본다. 전화는 걸지 않고 눌린 것만 센다
    const [hint, call] = await phone.js(`(() => { window.__rang = 0; addEventListener('click', (e) => { if (e.target.closest('a.call')) { e.preventDefault(); window.__rang += 1; } }, true); return ['.part-hint', 'a.call'].map((q) => { const r = document.querySelector('#nearSheet ' + q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); })()`);
    const rang = [];
    for (const [from, to] of [[0.2, 0.85], [0.85, 0.2]]) {
      await phone.flick([w * from, hint[1]], [w * to, hint[1]], call);
      await sleep(1500);
      rang.push([await phone.js('window.__rang'), (await look()).sheet]);
    }
    check(rang.join() === '1,near,2,near', '도움 전화의 글을 옆으로 쓸고 곧바로 눌러도 전화가 걸린다', rang);
    phone.shell('input keyevent KEYCODE_BACK');
    check((await until((v) => v.sheet === '-' && v.view === 'room', 9000)).ok, '뒤로 가면 시트만 닫힌다');
    await sleep(900);
    phone.shell('input keyevent KEYCODE_BACK');
    check((await until((v) => v.view === 'home', 15000)).ok, '한 번 더 뒤로 가면 첫 화면이다');
  }
}, 14);

if (!FLAT) await step('장면과 소리', async () => {
  let s = await open('?room=noya');
  check(s.scene === 'sleep' && s.audio !== 'running', '주소로 바로 들어온 방은 손을 대기 전까지 조용하다', [s.scene, s.audio]);
  s = await press('recover', (v) => v.scene === 'recover' && v.audio === 'running');
  check(s.ok, '장면을 누르면 바뀌고 소리가 열린다', [s.scene, s.audio]);
  await press('more', (v) => v.menu);
  s = await press('openSound', (v) => v.sheet === 'sound');
  check(s.ok, '더보기에서 사운드 공간이 열린다', s.sheet);
  const [x, y, w] = await spot('rain');
  await phone.path([[x + w * 0.1, y]], 60);
  s = await until((v) => v.beds === 'rain', 9000);
  check(s.ok && s.engaged === 1, '비를 고르면 비가 깔린다', [s.beds, s.engaged]);
  await phone.shot('05-sound');
  check((await press('close', (v) => v.sheet === '-')).ok, '닫힌다');
});

if (FLAT) await step('그림 없이', async () => {
  for (const room of Object.keys(PICK)) {
    await open(`?room=${room}`);
    let s = await until((v) => v.words, 9000);
    check(s.flat && s.words.startsWith('소리와 글로 이끌어'), `${room}: 그림 장치가 없으면 글과 소리로 이끈다`, brief(s));
    await sleep(2500);
    await visible(`flat-${room}`, room);
    fits(s, room);
    await tap();
    s = await until((v) => v.step === 'lead' && v.audio === 'running' && v.breath > 0, 30000);
    check(s.ok, `${room}: 누르면 숨과 소리가 시작된다`, brief(s));
    await phone.shot(`flat-${room}-lead`);
  }
});

await step('눕히기', async () => {
  await open('?room=curtain');
  await phone.turn(true);
  let s = await until((v) => v.size?.[0] > v.size?.[1] && v.ready, 30000);
  const drew = s.frames;
  await until((v) => v.frames > drew + 5, 30000); // 1초에 한두 장 그리는 기기에서도 눕힌 뒤의 그림을 본다
  await sleep(2500);
  await visible('30-wide-pick', '눕힌 고르기');
  fits(s = await look(), '눕힌 고르기');
  await phone.js('document.querySelector("#begin").click()');
  await until((v) => v.step === 'lead', 9000);
  await sleep(2600);
  await phone.shot('31-wide-lead');
  fits(await look(), '눕힌 이끌기');
  await until((v) => v.breath > 0, 20000);
  await phone.js('__synkCalmDebug.session.stop()');
  await until((v) => v.view === 'done', 6000);
  await sleep(1800);
  await phone.shot('32-wide-end');
  fits(await look(), '눕힌 끝 화면');
  await phone.go(PAGE);
  await until((v) => v.ready && v.view === 'home' && v.clips.split(',').every((c) => Number(c) > 0), 60000);
  await sleep(2500);
  await visible('33-wide-home', '눕힌 첫 화면');
  s = await look();
  fits(s, '눕힌 첫 화면');
  await phone.turn(false);
});

if (MODE === 'android' && !FLAT) {
  const { shell, adb, front } = phone;
  /** 화면이 보이지 않는 동안에도 숨과 소리가 이어졌는지 */
  const kept = (what, a, b) => check(b.audio === 'running' && b.status === 'running' && b.sec - a.sec > 8 && b.clock - a.clock > 8 && b.turn > a.turn, what, { 숨: [a.sec, b.sec], 소리: [a.clock, b.clock], 적은숨: [a.turn, b.turn], 상태: `${b.status} ${b.audio}` });
  await step('다른 앱과 전원 단추', async () => {
    await open('?room=strings');
    const a = await begin();
    check(a.ok, '만지지 않고 시작한다', brief(a));
    shell('input keyevent KEYCODE_HOME');
    await sleep(14000);
    front();
    kept('다른 앱에 가 있는 동안에도 숨과 소리가 이어진다', a, await until((v) => !v.hidden, 30000));
    const b = await look();
    shell('input keyevent KEYCODE_POWER');
    await sleep(14000);
    shell('input keyevent KEYCODE_WAKEUP');
    await sleep(1500);
    shell('wm dismiss-keyguard');
    kept('화면을 꺼도 숨과 소리가 이어진다', b, await until((v) => !v.hidden, 30000));
    await phone.shot('40-after-lock');
    const was = shell('settings get system screen_off_timeout').trim();
    shell('settings put system screen_off_timeout 15000');
    await sleep(27000);
    check(/Awake/.test(shell('dumpsys power | grep -m1 mWakefulness=')), '숨 쉬는 동안 화면이 꺼지지 않는다(15초로 맞춰 두고 27초)', { 켜둠: (await look()).awakeLock });
    shell(`settings put system screen_off_timeout ${/^\d+$/.test(was) ? was : 60000}`);
    adb('emu', 'gsm', 'call', '5551234');
    await sleep(5000);
    adb('emu', 'gsm', 'cancel', '5551234');
    await sleep(3000);
    const c = await look();
    check(c.audio === 'running' && c.status === 'running', '전화가 끊기면 숨과 소리가 이어진다', brief(c));
  });
  await step('뒤로 가기', async () => {
    const back = async (ok) => { shell('input keyevent KEYCODE_BACK'); return until(ok, 9000); };
    await open();
    await press('noya', (v) => v.view === 'room' && v.ready, 60000);
    await press('more', (v) => v.menu);
    const sheet = await press('openSound', (v) => v.sheet === 'sound' && v.deep === 2);
    await sleep(900);
    check(sheet.ok && (await back((v) => v.sheet === '-' && v.view === 'room')).ok, '시트를 열고 뒤로 가면 시트만 닫힌다');
    await begin();
    await sleep(1500);
    check((await back((v) => v.step === 'pick' && v.view === 'room')).ok, '숨 쉬다 뒤로 가면 고르는 화면이다');
    await sleep(900);
    check((await back((v) => v.view === 'home')).ok, '고르는 화면에서 뒤로 가면 첫 화면이다');
    await sleep(900);
    shell('input keyevent KEYCODE_BACK');
    await sleep(2500);
    check((await phone.js('location.pathname')) === '/ok', '첫 화면에서 뒤로 가면 앱을 나간다', await phone.js('location.pathname'));
  });
}
await step('오류', async () => {
  const { err } = await look();
  const real = err.filter((l) => !(FLAT && /WebGL|그림 장치/.test(l)));
  check(!real.length, '오류가 없다', real);
  check(!site.missing.size, '못 받은 파일이 없다', [...site.missing]);
});

const bad = results.filter(([ok]) => ok === false);
log('끝', { 통과: results.filter(([ok]) => ok).length, 실패: bad.length, 건너뜀: results.filter(([ok]) => ok === null).length });
for (const [, what] of bad) log('  실패', what);
await phone.close();
site.close();
setTimeout(() => process.exit(bad.length ? 1 : 0), 800);
