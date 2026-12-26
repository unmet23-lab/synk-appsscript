// 줄이 끊길 때와 낱말 뜻 찾기. 화면 없이 도는 것만 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grab } from '../net.mjs';
import { Sound } from '../sound.mjs';
import { Heap } from '../view/food.mjs';
import { wordIn } from '../game.mjs';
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
