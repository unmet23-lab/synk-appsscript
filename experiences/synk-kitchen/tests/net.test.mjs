// 줄이 끊길 때와 낱말 뜻 찾기. 화면 없이 도는 것만 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { drop, grab, stock, take } from '../net.mjs';
import { Sound } from '../sound.mjs';
import { Heap } from '../view/food.mjs';
import { loadBitmap } from '../view/stage.mjs';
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
test('소리 하나를 끝내 못 받아도 자리를 비워 두어 다음에 다시 받는다', async () => {
  try { weak(0, {}); const s = new Sound({ base: 'http://x' }); await s.fetch(['snd/a.mp3']); assert.equal(s.raw.has('snd/a.mp3'), false); weak(0, { 'snd/a.mp3': 'x' }); await s.fetch(['snd/a.mp3']); assert.equal(s.raw.get('snd/a.mp3').byteLength, 1); } finally { globalThis.fetch = real; }
});
test('서버가 받고도 못 주는 파일은 열두 번까지만 묻는다', async () => {
  const later = globalThis.setTimeout; let n = 0; try { globalThis.setTimeout = (f) => { queueMicrotask(f); return 0; }; globalThis.fetch = async () => { n++; return { ok: false, status: 503 }; }; await assert.rejects(grab('http://x/a.json', 'json', 99), (e) => e.status === 503); assert.equal(n, 12); } finally { globalThis.setTimeout = later; globalThis.fetch = real; }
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
