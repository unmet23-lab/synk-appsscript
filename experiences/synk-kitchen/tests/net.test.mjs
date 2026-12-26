// 줄이 끊길 때와 낱말 뜻 찾기. 화면 없이 도는 것만 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { drop, grab, stock, take } from '../net.mjs';
import { Sound } from '../sound.mjs';
import { Heap } from '../view/food.mjs';
import { Scene } from '../view/scene.mjs';
import { DEEP, loadBitmap, Stage } from '../view/stage.mjs';
import { Camera } from '../view/gl.mjs';
import { Hud } from '../view/hud.mjs';
import { isWide } from '../view/wide.mjs';
import { mount, warm, wordIn } from '../game.mjs';
import { CALL_LINES } from '../core/calls.mjs';
import { finder } from '../core/words.mjs';

const real = globalThis.fetch;
/** 처음 cuts번은 머리말만 오고 몸통에서 끊기는 줄 */
const weak = (cuts, bodies) => { const n = {}; globalThis.fetch = async (url, o) => { const k = String(url).replace('http://x/', ''); n[k] = (n[k] ?? 0) + 1; if (o?.signal?.aborted) throw o.signal.reason; if (!(k in bodies)) return { ok: false, status: 404 }; const cut = n[k] <= cuts, get = async (v) => { if (cut) throw new TypeError('network error'); return v; }; return { ok: true, status: 200, json: () => get(bodies[k]), arrayBuffer: () => get(new TextEncoder().encode(bodies[k]).buffer) }; }; return n; };
test('몸통을 받다가 끊기면 다시 받고, 없는 파일은 한 번만 묻는다', async () => {
  try {
    let n = weak(1, { 'a.json': { ok: 1 } }); assert.deepEqual(await grab('http://x/a.json'), { ok: 1 }); assert.equal(n['a.json'], 2);
    n = weak(9, { 'a.json': {} }); await assert.rejects(grab('http://x/a.json', 'json', 2), /network/); assert.equal(n['a.json'], 2);
    n = weak(0, {}); await assert.rejects(grab('http://x/b.json', 'json', 9), (e) => e.status === 404); assert.equal(n['b.json'], 1);
  } finally { globalThis.fetch = real; }
});
test('게임을 나가면 다시 받기를 그만둔다', async () => {
  const off = new AbortController(), n = weak(99, { 'a.json': {} }); try { const job = grab('http://x/a.json', 'json', 99, off.signal); setTimeout(() => off.abort(), 50); await assert.rejects(job); const k = n['a.json']; await new Promise((ok) => setTimeout(ok, 900)); assert.equal(n['a.json'], k); } finally { globalThis.fetch = real; }
});
test('소리가 나는 채로 나가면 천천히 줄이고 닫는다. 자고 있던 소리판은 바로 닫는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [state, now, later] of [['running', 0, 1], ['suspended', 1, 1]]) {
    let shut = 0; const s = new Sound({ base: 'http://x' }), turns = []; s.ctx = { state, currentTime: 3, close() { shut += 1; } }; s.master = { gain: { cancelScheduledValues() {}, setTargetAtTime: (...a) => turns.push(a) } };
    s.close(); s.close(); assert.deepEqual([s.ctx, shut, turns.length], [null, now, now ? 0 : 1]); s.setMute(true); s.play('tap'); t.mock.timers.tick(900); assert.equal(shut, later);
  }
});
test('소리 하나를 끝내 못 받아도 자리를 비워 두어 다음에 다시 받는다', async () => {
  try { weak(0, {}); const s = new Sound({ base: 'http://x' }); await s.fetch(['snd/a.mp3']); assert.equal(s.raw.has('snd/a.mp3'), false); weak(0, { 'snd/a.mp3': 'x' }); await s.fetch(['snd/a.mp3']); assert.equal(s.raw.get('snd/a.mp3').byteLength, 1); } finally { globalThis.fetch = real; }
});
test('서버가 받고도 못 주거나 파일이 아닌 것만 주면 열두 번까지만 묻는다', async () => {
  const later = globalThis.setTimeout; try { globalThis.setTimeout = (f) => { queueMicrotask(f); return 0; };
    for (const [name, make] of [['503', () => new Response('', { status: 503 })], ['429', () => new Response('', { status: 429 })], ['쪽', () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })], ['까닭', () => new Response('{"error":"Sign in required"}')], ['반쪽 글', () => new Response('{"a":')]]) { let n = 0; globalThis.fetch = async () => { n++; return make(); }; await assert.rejects(grab('http://x/a.json', 'json', 99), (e) => e.status === make().status, name); assert.equal(n, 12, name); }
  } finally { globalThis.setTimeout = later; globalThis.fetch = real; }
});
test('소리의 목록을 못 받았으면 소리 없이 가고, 나중에 못 받은 것만 다시 받는다', async () => {
  try {
    weak(0, { 'snd/snd.json': { bell: { files: [] } } }); const s = new Sound({ base: 'http://x' }); await s.load(['bell']); await s.more(['yuzu']); assert.ok(s.got.has('yuzu')); assert.equal(s.seconds('yuzu', 'ok'), null);
    const n = weak(0, { 'snd/snd.json': {}, 'vo.json': { 'yuzu.ok': { s: 1.2 } } }); await s.list(); assert.equal(s.seconds('yuzu', 'ok'), 1.2); assert.equal(n['snd/snd.json'], undefined);
  } finally { globalThis.fetch = real; }
});
test('국물에 뜬 건더기는 화면이 느려도 같은 빠르기로 떠다닌다', () => {
  const far = (hz) => { const h = new Heap({ geo: { base: 0.59 }, level: 0.046, thick: 0, flow: { u: 0.4, v: 0, at: (x) => x } }, null, null, () => 0.5), leaf = h.add('pa', 0, 0, { a: 0, drop: 0 }); for (let i = 0; i < hz; i++) h.step(1 / hz); return leaf.x; }, ref = far(120);
  for (const hz of [20, 25, 30, 60]) assert.ok(Math.abs(far(hz) - ref) < 0.012, `${hz}: ${far(hz)} 대 ${ref}`);
});
test('조사가 붙거나 모양이 바뀐 낱말도 눌러서 뜻을 본다', () => {
  const find = finder(JSON.parse(readFileSync(new URL('../../synk-games/decks/level-u14.json', import.meta.url), 'utf8')));
  const at = (who, line, w) => { const parts = CALL_LINES[who][line].split(' '), i = parts.indexOf(w); assert.ok(i >= 0, w); return wordIn(w, i, parts, find); };
  for (const [who, line, w, ko] of [['harin', 2, '떡보다', '떡'], ['minjae', 1, '계란의', '계란'], ['minjae', 4, '몫만큼', '몫'], ['assist', 2, '제가', '저'], ['assist', 3, '두', '두'], ['minjae', 1, '두', '두 배'], ['minjae', 4, '한', '한 명'], ['assist', 4, '대로', '-는 대로'], ['harin', 'ok', '남기고', '남기다'], ['harin', 'tteok-none', '하나도', '하나도'], ['assist', 'tteok-none', '저,', null]]) assert.equal(at(who, line, w), ko, w);
});

/** 디스크에서 읽어 주는 줄. 청한 주소를 차례로 적는다. hold는 파일마다 기다리는 밀리초, cut은 끊기는 파일 */
const disk = (tag, { hold = 0, cut = () => false } = {}) => { const base = `http://${tag}`, asks = []; let bytes = 0; globalThis.fetch = async (url, o) => { const f = String(url).slice(base.length + 1), at = new URL('../assets/' + f, import.meta.url); asks.push(f); if (hold) await new Promise((ok) => setTimeout(ok, hold)); if (o?.signal?.aborted) throw o.signal.reason; if (cut(f)) throw new TypeError('network error'); if (!existsSync(at)) return new Response(null, { status: 404 }); const b = readFileSync(at); bytes += b.length; return new Response(b); }; return { base, asks, get bytes() { return bytes; } }; };
/** 미리 받기가 볼 화면: 크기와 이미 있는 글꼴. 다른 것을 건드리면 던진다 */
const screen = (w, h, fonts = []) => { globalThis.innerWidth = w; globalThis.innerHeight = h; globalThis.document = new Proxy({ fonts: fonts.map((family) => ({ family })) }, { get: (o, k) => { if (k in o) return o[k]; throw new Error('화면을 건드렸다: ' + String(k)); } }); };
const tidy = () => { globalThis.fetch = real; for (const k of ['innerWidth', 'innerHeight', 'document']) delete globalThis[k]; };
const level = JSON.parse(readFileSync(new URL('../../synk-games/decks/level-u14.json', import.meta.url), 'utf8'));
test('미리 받기는 첫 손님을 맞을 때까지 드는 것을 한 번씩만, 5MB 아래로 받는다', async () => {
  try {
    for (const [tag, w, h, how, plate, guest, vo] of [['warm-a', 390, 844, {}, 'p_', 'yuzu.', 'yuzu'], ['warm-b', 1440, 900, {}, 'l_', 'yuzu.', 'yuzu'], ['warm-c', 390, 844, { skin: 'level', deck: level }, 'wp_', 'phone.', 'assist'], ['warm-d', 1440, 900, { deck: level }, 'wl_', 'phone.', 'assist']]) {
      screen(w, h); const n = disk(tag); await warm({ ...how, base: n.base }); const gone = n.asks.filter((f) => !existsSync(new URL('../assets/' + f, import.meta.url)));
      assert.deepEqual(gone, [], tag); assert.equal(new Set(n.asks).size, n.asks.length, tag + ': 두 번 청했다'); assert.ok(n.bytes > 1.5e6 && n.bytes < 5e6, `${tag}: ${n.bytes}`);
      for (const head of [plate, guest, `vo/${vo}`, 'food.bin', 'font/']) assert.ok(n.asks.some((f) => f.startsWith(head)), `${tag}: ${head}`); assert.ok(!n.asks.some((f) => /^(p|l|wp|wl)_/.test(f) && !f.startsWith(plate)), tag + ': 다른 화면의 그림까지 받았다');
      const before = n.asks.length; await warm({ ...how, base: n.base }); assert.equal(n.asks.length, before, tag + ': 겹쳐 부르면 또 받는다'); for (const f of n.asks.slice()) await take(`${n.base}/${f}`, 'blob'); assert.equal(n.asks.length, before, tag + ': 받아 둔 것을 두고 또 받는다');
    }
  } finally { tidy(); }
});
test('앱에 이미 있는 글꼴은 미리 받지 않는다', async () => { try { screen(390, 844, ['"SUIT Variable"', 'Inter Tight Variable']); const n = disk('warm-font'); await warm({ base: n.base }); assert.ok(n.asks.includes('food.bin')); assert.deepEqual(n.asks.filter((f) => f.startsWith('font/')), []); } finally { tidy(); } });
test('미리 받다가 줄이 끊기면 조용히 끝나고, 그 파일은 게임이 다시 받는다', async () => {
  try {
    screen(390, 844); let down = true; const n = disk('warm-cut', { cut: (f) => down && f !== 'p.json' }); await warm({ base: n.base }); assert.ok(n.asks.length > 3); down = false; const lut = n.asks.filter((f) => f === 'lut.bin').length;
    assert.ok((await take(`${n.base}/lut.bin`, 'arrayBuffer')).byteLength > 1000); assert.equal(n.asks.filter((f) => f === 'lut.bin').length, lut + 1);
    const m = disk('warm-off', { cut: () => true }); await warm({ base: m.base }); assert.ok(m.asks.length <= 2);
  } finally { tidy(); }
});
test('게임이 앉으면 미리 받던 쪽은 더 청하지 않는다', async () => {
  try { screen(390, 844); const n = disk('warm-mid', { hold: 30 }), job = warm({ base: n.base }); await new Promise((ok) => setTimeout(ok, 10)); const k = n.asks.length; assert.ok(k > 0 && k < 5); await assert.rejects(mount({}, { base: n.base, auto: false })); await job; assert.ok(!n.asks.slice(k).some((f) => f.startsWith('font/') || f.startsWith('vo/')), n.asks.join(' ')); } finally { tidy(); }
});
test('미리 받아 둔 것이 깨져 있으면 새로 받고, 게임을 나가면 오던 것도 그만둔다', async () => {
  try {
    let n = 0; globalThis.fetch = async () => new Response(n++ ? '{"ok":1}' : '{"ok":'); await stock('http://torn/a.json'); assert.deepEqual(await take('http://torn/a.json'), { ok: 1 }); assert.equal(n, 2);
    let quit = null; globalThis.fetch = (url, o) => new Promise((_, no) => { quit = o.signal; o.signal.addEventListener('abort', () => no(o.signal.reason)); }); stock('http://slow/a.json'); const off = new AbortController(), job = take('http://slow/a.json', 'json', 4, off.signal); off.abort(); await assert.rejects(job); assert.equal(quit.aborted, true);
  } finally { tidy(); }
});
test('파일 대신 쪽이 오거나 빈 것이 오면 받아 둔 것으로 치지 않는다', async () => {
  try {
    let n = 0; const bad = [() => new Response('<!doctype html><title>와이파이에 로그인하세요</title>', { headers: { 'content-type': 'text/html; charset=utf-8' } }), () => new Response(new Uint8Array(0))];
    for (const first of bad) { n = 0; globalThis.fetch = async () => (n++ ? new Response('진짜') : first()); assert.equal(await stock('http://bad/a.bin'), null); assert.equal(await (await take('http://bad/a.bin', 'blob')).text(), '진짜'); assert.equal(n, 2); }
  } finally { tidy(); }
});
test('풀리지 않는 그림은 한 번 더 받고, 두 번 다 풀리지 않으면 까닭을 던진다', async () => {
  const torn = () => new DOMException('The source image could not be decoded.', 'InvalidStateError');
  try { let n = 0; globalThis.fetch = async () => new Response(n++ ? '그림' : '깨진 그림'); globalThis.createImageBitmap = async (b) => { const t = await b.text(); if (t !== '그림') throw torn(); return t; }; await stock('http://torn/a.webp'); assert.equal(await loadBitmap('http://torn/a.webp', take), '그림'); assert.equal(n, 2); globalThis.createImageBitmap = async () => { throw torn(); }; n = 0; await assert.rejects(loadBitmap('http://torn/b.webp', take), /decoded/); assert.equal(n, 2); } finally { delete globalThis.createImageBitmap; tidy(); }
});
test('게임을 나가면 미리 받던 것도 그만 받고, 다 온 것은 둔다', async () => {
  try { const cut = []; globalThis.fetch = (url, o) => (url.endsWith('b.json') ? new Promise((_, no) => o.signal.addEventListener('abort', () => { cut.push(url); no(o.signal.reason); })) : Promise.resolve(new Response('{"ok":1}'))); await stock('http://out/a.json'); const b = stock('http://out/b.json'); drop(); assert.equal(await b, null); assert.deepEqual(cut, ['http://out/b.json']); globalThis.fetch = async () => { throw new Error('또 받았다'); }; assert.deepEqual(await take('http://out/a.json'), { ok: 1 }); } finally { tidy(); }
});
test('풀리지 않는 소리는 한 번만 새로 받는다', async () => {
  try {
    let n = 0; const bytes = (t) => new TextEncoder().encode(t), text = (a) => new TextDecoder().decode(a); globalThis.fetch = async () => { n++; return new Response(bytes(n === 1 ? '잘린 소리' : '소리')); };
    const s = new Sound({ base: 'http://snd' }); await s.fetch(['snd/a.mp3', 'snd/a.mp3']); s.ctx = { decodeAudioData: async (a) => { if (text(a) !== '소리') throw new DOMException('Unable to decode audio data', 'EncodingError'); return { 소리: 1 }; } }; s.decode(); for (let i = 0; i < 40 && !s.buf.get('snd/a.mp3'); i++) await new Promise((ok) => setTimeout(ok, 5)); assert.ok(s.buf.get('snd/a.mp3')); const got = n;
    s.ctx.decodeAudioData = async () => { throw new DOMException('Unable to decode audio data', 'EncodingError'); }; await s.fetch(['snd/b.mp3']); await new Promise((ok) => setTimeout(ok, 60)); assert.equal(n - got, 2);
  } finally { tidy(); }
});
test('흰 부엌은 낱말 묶음이 없어도 전화기를 미리 받는다', async () => { try { screen(390, 844); const n = disk('warm-bare'); await warm({ skin: 'level', base: n.base }); assert.ok(n.asks.includes('phone.webp')); assert.ok(!n.asks.includes('yuzu.webp')); } finally { tidy(); } });

/** 실패한 답이나 깨진 답까지 간직해 두는 브라우저. 간직한 것이 있으면 서버에 묻지 않고 그것을 다시 준다. bad는 서버가 처음에 주는 답 */
const keeper = (bad, good) => { const kept = new Map(), n = {}; globalThis.fetch = async (url, o) => { const u = String(url); if (kept.has(u) && o?.cache !== 'reload') return kept.get(u)(); n[u] = (n[u] ?? 0) + 1; kept.set(u, n[u] === 1 ? bad(u) : () => good(u)); return kept.get(u)(); }; return n; };
/** 모두 끝나기를 기다렸다가 틀린 것을 한꺼번에 말한다. 하나가 먼저 틀렸다고 가짜 줄을 걷으면 나머지가 진짜 망으로 샌다 */
const every = async (jobs) => { const bad = (await Promise.allSettled(jobs)).filter((r) => r.status === 'rejected').map((r) => r.reason.message.split('\n')[0]); assert.deepEqual(bad, []); };
const PAGE = { 'content-type': 'text/html; charset=utf-8' }, JSON_ = { 'content-type': 'application/json' }, BAD = { 503: () => new Response('', { status: 503 }), 204: () => new Response(null, { status: 204 }), page: () => new Response('<!doctype html>', { headers: PAGE }), empty: () => new Response(''), torn: () => new Response('{"ok":'), none: () => new Response('null'), login: () => new Response('{"error":"Sign in required"}') };
test('브라우저가 간직한 실패나 깨진 답을 건너뛰고 서버에 다시 묻는다', async () => {
  try {
    const n = keeper((u) => BAD[/(\w+)\.json/.exec(u)[1]] ?? (() => new Response('', { status: 404 })), () => new Response('{"ok":1}')), names = Object.keys(BAD);
    for (const k of [...names, 'gone']) { const u = `http://early/${k}.json`; await stock(u); assert.deepEqual(await take(u), { ok: 1 }, '미리 받은 뒤 ' + k); assert.equal(n[u], 2, k); }
    await every(names.map(async (k) => { const u = `http://late/${k}.json`; assert.deepEqual(await grab(u), { ok: 1 }, '곧바로 ' + k); assert.equal(n[u], 2, k); }));
  } finally { tidy(); }
});
test('그림, 글꼴, 표 자리에 다른 글이나 잘린 것이 오면 새로 받는다', async () => {
  const made = (n, sign, at, little, have = n) => { const b = new Uint8Array(Math.max(n, have)), v = new DataView(b.buffer); v.setUint32(0, sign); v.setUint32(at, little ? n - 8 : n, little); return new Response(b.slice(0, have)); }, GOOD = { webp: (k) => made(64, 0x52494646, 4, true, k), woff2: (k) => made(64, 0x774F4632, 8, false, k), bin: () => new Response(new Uint8Array(64)) }, ext = (u) => u.split('.').pop();
  const HOW = { short: (u) => () => GOOD[ext(u)](40), login: () => () => new Response('{"error":"Sign in required"}', { headers: JSON_ }), none: () => () => new Response('null', { headers: JSON_ }), page: () => BAD.page, empty: () => BAD.empty, 503: () => BAD[503] };
  try {
    const n = keeper((u) => HOW[/(\w+)\.\w+$/.exec(u)[1]](u), (u) => GOOD[ext(u)]()), all = Object.keys(GOOD).flatMap((e) => Object.keys(HOW).filter((k) => e !== 'bin' || k !== 'short').flatMap((k) => ['blob', 'arrayBuffer'].flatMap((as) => [true, false].map((early) => [`http://${as}-${early}/${k}.${e}`, as, early]))));
    await every(all.map(async ([u, as, early]) => { if (early) await stock(u); const v = await take(u, as); assert.equal(v.size ?? v.byteLength, 64, u); assert.equal(n[u], 2, u); }));
    // 글꼴은 머리말이 꼴에 맞아도 첫 몇 글자만 왔거나 글이 오면 새로 받는다
    const odd = [1, 4, 8, 11, 12, 'null', '502 Bad Gateway'], m = keeper((u) => { const k = odd[Number(/(\d+)\.woff2$/.exec(u)[1])]; return () => (typeof k === 'number' ? GOOD.woff2(k) : new Response(k, { headers: { 'content-type': 'font/woff2' } })); }, () => GOOD.woff2()); await every(odd.map(async (_, i) => { const u = `http://odd/${i}.woff2`, v = await take(u, 'arrayBuffer'); assert.equal(v.byteLength, 64, String(odd[i])); assert.equal(m[u], 2); }));
  } finally { tidy(); }
});
test('색을 맞추는 표는 길이까지 맞아야 쓴다', async () => {
  const lut = (sizes) => { let n = 0; return [Scene.prototype.lut.call({ base: 'http://lut', get: async () => new ArrayBuffer(sizes[n++]) }, 4), () => n]; };
  let [job, n] = lut([98304]); assert.equal((await job).length, 98304); assert.equal(n(), 1); [job, n] = lut([49152, 98304]); assert.equal((await job).length, 98304); assert.equal(n(), 2); [job, n] = lut([4, 4]); await assert.rejects(job, /깨졌다/); assert.equal(n(), 2);
});
test('깨진 그림과 소리도 간직한 것을 건너뛰고 새로 받는다', async () => {
  try {
    let n = keeper(() => () => new Response('깨진 그림'), () => new Response('그림')); globalThis.createImageBitmap = async (b) => { const t = await b.text(); if (t !== '그림') throw new DOMException('The source image could not be decoded.', 'InvalidStateError'); return t; }; assert.equal(await loadBitmap('http://kept/a.webp'), '그림'); assert.equal(n['http://kept/a.webp'], 2);
    n = keeper(() => () => new Response('잘린 소리'), () => new Response('소리')); const s = new Sound({ base: 'http://kept' }); s.ctx = { decodeAudioData: async (a) => { if (new TextDecoder().decode(a) !== '소리') throw new DOMException('Unable to decode audio data', 'EncodingError'); return { 소리: 1 }; } }; await s.fetch(['snd/a.mp3']); for (let i = 0; i < 40 && !s.buf.get('snd/a.mp3'); i++) await new Promise((ok) => setTimeout(ok, 5)); assert.ok(s.buf.get('snd/a.mp3')); assert.equal(n['http://kept/snd/a.mp3'], 2);
  } finally { tidy(); delete globalThis.createImageBitmap; }
});
test('정사각형에 가까운 창에는 세로 그림을 세우고, 그림판과 글과 벽이 같은 셈을 본다', () => {
  for (const [w, h, wide] of [[390, 844, false], [768, 954, false], [853, 930, false], [960, 937, false], [1024, 698, true], [1440, 900, true], [844, 390, true]]) assert.equal(isWide(w, h), wide, `${w}x${h}`);
  for (const f of ['game.mjs', 'view/hud.mjs', 'view/wall.mjs']) { const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8'); assert.match(t, /isWide\(/, f); assert.doesNotMatch(t, /\b[wW] \/ [hH] [<>]/, f); }
});
test('판 밖에 비치는 것은 통과 냄비가 서기 전까지라, 새 그림이 오는 동안에도 가짜 통이 서지 않는다', () => {
  for (const k of ['p', 'wp', 'l', 'wl']) {
    const s = JSON.parse(readFileSync(new URL(`../assets/${k}.json`, import.meta.url), 'utf8')), cam = new Camera(s), P = s.pan, edge = (x, y, z, w, d) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => cam.project([x + a * w / 2, y + b * d / 2, z]));
    const all = [...s.trays.flatMap((t) => edge(t.x, t.y, 0.05, t.w, t.d)), ...edge(P.x, P.y, P.floor + P.h, P.top * 2, P.top * 2)]; assert.ok(all.length === 28);
    for (const [x, y] of all) assert.ok(x > DEEP[0] + 0.03 && x < 1 - DEEP[0] - 0.03 && y > DEEP[1] + 0.015, `${k} ${x.toFixed(3)} ${y.toFixed(3)}`);
  }
});
test('글자리는 창이 아니라 지금 서 있는 그림을 따른다', () => {
  const at = (w, h, o) => { const on = [], s = { words: [], root: { style: { setProperty() {} }, classList: { toggle: (n, v) => on.push(v) } } }; Hud.prototype.size.call(s, w, h, o); assert.deepEqual(on, [s.wide]); return s.wide; };
  assert.equal(at(844, 390, { wide: false }), false); assert.equal(at(390, 844, { wide: true }), true); assert.equal(at(844, 390), true); assert.equal(at(390, 844), false);
  assert.match(readFileSync(new URL('../game.mjs', import.meta.url), 'utf8'), /wide = k\.endsWith\('l'\);[\s\S]{0,300}?hud\.size\(w, h, \{ wide, seat,/);
});
test('가로와 세로 그림을 바꿔 세워도 켜져 있던 불은 그대로다', () => {
  const plate = () => ({ cam: { pos: [0, -2, 2], r: [1, 0, 0], u: [0, 0, 1], f: [0, 1, 0], aspect: 1, k: 1 }, pan: { x: 0, y: 0, floor: 0, h: 0.2, top: 0.5 }, lights: { k: { night: 1, bulbs: 0, flame: 0, fire: 0 }, bulbK: [1, 1, 1] } }), s = { sets: { p: plate(), l: plate() } }, use = (k) => { Stage.prototype.use.call(s, k); assert.ok(s.lights === s.sets[k].lights); return s.lights; };
  Object.assign(use('p').k, { night: 0.45, bulbs: 1.42, flame: 0.4 }); s.lights.bulbK = [1.2, 0.9, 0.9]; for (const k of ['l', 'p', 'l']) { assert.deepEqual(use(k).k, { night: 0.45, bulbs: 1.42, flame: 0.4, fire: 0 }, k); assert.deepEqual(s.lights.bulbK, [1.2, 0.9, 0.9]); }
});
test('어떤 창에서도 지킬 자리는 창 안에 들고, 배경은 창 끝까지 그린다', () => {
  const fit = (w, h) => { const wide = isWide(w, h), keep = wide ? [0.10, 0.02, 0.90, 0.98] : [0.125, 0, 0.875, 1], s = { canvas: {}, G: { freeTarget() {}, target: () => ({}) }, post: { size() {} }, cam: { aspect: wide ? 2 : 1560 / 2532 } }; Stage.prototype.resize.call(s, w, h, 1, keep); return { s, keep, reach: Stage.prototype.reach.call(s) }; };
  for (const [w, h] of [[320, 568], [390, 844], [768, 954], [820, 1106], [960, 937], [1030, 900], [1040, 900], [1280, 600], [1707, 930], [844, 390], [2560, 1080]]) {
    const { s, keep, reach } = fit(w, h), [l, b, r, t] = s.edge, e = 1e-6; assert.ok(l <= keep[0] + e && b <= keep[1] + e && r >= keep[2] - e && t >= keep[3] - e, `${w}x${h} 잘림 ${s.edge}`); assert.ok(reach[0] <= l && reach[1] <= b && reach[2] >= r && reach[3] >= t, `${w}x${h} 빈 자리 ${reach}`);
  }
  assert.equal(fit(390, 844).s.out, 1); assert.ok(fit(960, 937).s.out > 1.6); assert.ok(fit(2560, 1080).s.out > 1.1);
});
