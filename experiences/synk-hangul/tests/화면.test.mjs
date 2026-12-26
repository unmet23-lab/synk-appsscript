// 화면의 자리, 그림 목록, 소리 목록이 앱의 말과 맞는지. 그림과 소리 파일은 열지 않고 목록(json)만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crop, fit, layout, toScreen, toWorld, wordSeat } from '../app/layout.mjs';
import { sizeOf, tapSeat } from '../app/letters.mjs';
import { born, HANG, known, LIST, SHELF, TURNS, WORDS } from '../app/words.mjs';
import { NOUNS, SAID, sentence, swaps, TAILS } from '../app/cast.mjs';
import { idOf, texts } from '../app/lines.mjs';
import { split } from '../app/hangul.mjs';

const json = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8')), art = json('../art/art.json'), sets = new Map();
for (const [sheet, q] of Object.entries(art.sheets)) for (const [name, s] of Object.entries(q.sets)) { assert.ok(!sets.has(name), `두 묶음에 든 그림: ${name}`); sets.set(name, { sheet, ...s }); }
const SCREENS = [[320, 568], [360, 740], [390, 844], [412, 915], [430, 932], [768, 1024], [844, 390], [1024, 768], [1440, 900], [1707, 930], [1920, 1080], [2560, 1080]];

test('어느 화면에서도 골목 그림이 비지 않고, 틀과 줄이 화면 안에 있다', () => {
  for (const [W0, H0] of SCREENS) for (const rows of [1, 2]) {
    const [W, H] = fit(W0, H0), v = layout(W, H, rows), name = `${W0}×${H0} ${rows}줄`, [cx, cy, cw, ch] = crop(v); assert.ok(cx > -1e-6 && cy > -1e-6 && cx + cw < 1 + 1e-6 && cy + ch < 1 + 1e-6, `${name}: 골목 밖이 보인다 ${[cx, cy, cw, ch]}`);
    const { x, y, D } = v.hoop, floor = v.top - v.h; assert.ok(x - D / 2 > v.left - 1e-6 && x + D / 2 < v.left + v.w + 1e-6, `${name}: 틀이 옆으로 나갔다`); assert.ok(y - D / 2 > floor - 1e-6 && y + D / 2 < -0.05, `${name}: 틀이 아래나 무대로 나갔다`); assert.equal(v.ropes.length, v.side ? rows + 1 : rows);
    const [sx, sy] = toScreen(v, ...toWorld(v, 37, 81)); assert.ok(Math.abs(sx - 37) < 1e-6 && Math.abs(sy - 81) < 1e-6);
  }
});

test('넓은 화면의 자막은 무대에 선 것들의 발치와 틀의 나사 사이에 앉는다', () => {
  for (const [W0, H0] of [[1024, 768], [1180, 820], [1280, 720], [1366, 768], [1440, 900], [1536, 730], [1707, 930], [1920, 940], [1920, 1080], [2560, 1300], [844, 390], [960, 540]]) for (const rows of [1, 2]) {
    const [W, H] = fit(W0, H0), v = layout(W, H, rows), q = wordSeat(v, H), feet = toScreen(v, 0, -0.125)[1], name = `${W0}×${H0}`; assert.ok(q.y + q.tall < q.screw + 0.5, `${name}: 뜻이 나사에 닿는다 ${(q.y + q.tall - q.screw).toFixed(1)}`); assert.ok(q.y + 4 > feet - (H < 560 ? 5 : 1), `${name}: 자막이 발을 덮는다 ${(feet - q.y - 4).toFixed(1)}`);
  }
});

test('작고 네모난 창에서도 글자 줄은 틀 아래에 걸린다', () => {
  const over = []; for (let W = 360; W <= 760; W += 40) for (let H = 420; H <= 860; H += 40) { const v = layout(...fit(W, H), 2); if (v.side) continue; const low = v.hoop.y - v.hoop.D / 2, line = Math.max(...v.ropes.flatMap((r) => [r.from[1], r.to[1]])); if (line > low + 0.02) over.push(`${W}×${H}: ${Math.round((line - low) * v.k)}화소`); } assert.deepEqual(over, []);
});

test('꽉 찬 틀에서 톡 누른 닿소리는 말이 되는 자리에 앉는다', () => {
  for (const [w, ch, slot] of [['북', 'ㄱ', 'a'], ['돌', 'ㄱ', 'a'], ['밥', 'ㄷ', 'a'], ['불', 'ㄱ', 'b'], ['곰', 'ㅇ', 'b'], ['물', 'ㅂ', 'a'], ['불', 'ㄹ', 'b']]) { const [a, v, b] = split(w); assert.equal(tapSeat({ a, v, b }, ch, known), slot, `${w}에서 ${ch}`); }
});

test('휴대폰에서 글자는 손끝으로 집을 만큼 크고, 틀을 누를 자리가 넉넉하다', () => {
  for (const [W, H] of [[360, 740], [390, 844], [412, 915], [430, 932]]) { const v = layout(W, H, 2); assert.ok(v.hoop.D * v.k > 150, `${W}: 틀 ${v.hoop.D * v.k}`); const gap = v.w / HANG.tall[0].length * v.k; assert.ok(gap > 44, `${W}: 글자 사이 ${gap}`); for (const ch of HANG.tall.join('')) { const [w, h] = sizeOf(ch); assert.ok(Math.max(w, h) * v.scale * v.hoop.D * v.k * 2 > 44, `${W}: ${ch}`); } }
});

test('말마다 나타날 그림과 덩이에서 태어나는 그림이 있고, 까닭이 보이는 다섯 변신이 있다', () => {
  for (const w of LIST) { const s = sets.get(WORDS[w].set); assert.ok(s, `${w}의 그림이 없다`); const [set, a, b] = born(w); assert.ok(sets.get(set)?.f.length > Math.max(a, b), `${w}가 태어나는 그림이 모자란다`); }
  for (const [k, [set, a, b]] of Object.entries(TURNS)) assert.ok(sets.get(set)?.f.length > Math.max(a, b), k); for (const w of SHELF) assert.ok(sets.get(`i_${WORDS[w].set}`), `가방 속 ${w}`);
  for (const s of Object.values(NOUNS)) assert.ok(sets.get(s), s); for (const s of ['p_i', 'p_ga', 'p_eul', 'p_reul', 'v_eat', 'v_carry', 'v_fall', 'e_did', 'e_almost', 'e_sham']) assert.ok(sets.get(s), s);
});

test('그림 조각은 저마다 묶음 안에 있고, 넘치거나 비지 않는다', () => {
  for (const [sheet, q] of Object.entries(art.sheets)) for (const [name, s] of Object.entries(q.sets)) for (const [x, y, w, h] of s.f) { assert.ok(w > 0 && h > 0, `${sheet}/${name}`); assert.ok(x >= 0 && y >= 0 && x + w <= q.w && y + h <= q.h, `${sheet}/${name}가 묶음 밖이다`); }
  assert.ok(Object.values(art.sheets).every((q) => q.w <= 4096 && q.h <= 4096), '휴대폰이 받는 가장 큰 그림은 4096이다');
});

test('소리: 말마다 이름을 부르는 소리와 놓는 동안 자라는 소리가 있고, 친구의 말이 있다', () => {
  const syl = json('../sound/syl.json'), say = json('../sound/say.json'), talk = json('../sound/talk.json'), foley = json('../sound/foley.json');
  for (const w of LIST) { const [a, v] = split(w); assert.ok(syl[w], w); assert.ok(a && v); } for (const [id, [, ko, , , instead]] of Object.entries(SAID)) assert.ok(say[id] || talk[ko] || foley[instead], id);      // 배부른 비토는 말 대신 트림을 한다
  assert.ok(talk[sentence('곰', '물고기', '먹어요', false)]); assert.ok(talk[sentence('곰', '물고기', '먹어요', true)]); for (const [name, [at, long]] of Object.entries(foley)) assert.ok(at >= 0 && long > 0.02, name);
  const [at, turn, long] = json('../sound/night.json').night, bar = 55.182 / 20; assert.ok(at > 0.1 && turn > at && Math.abs(long / bar - 12) < 0.02);      // 배경음악은 열두 마디에서 꼭 맞게 돌아간다
});

test('골목에서 벌어지는 문장은 하나도 빠짐없이 녹음이 있고, 문장마다 작은 파일 하나다', () => {
  const talk = json('../sound/talk.json'), all = [...new Set([...texts(), ...swaps(), ...Object.values(TAILS).map((t) => t.text)].map((t) => t.replace(/\.$/, '')))], files = new Map(fs.readdirSync(new URL('../sound/talk/', import.meta.url)).map((f) => [f, fs.statSync(new URL(`../sound/talk/${f}`, import.meta.url)).size]));
  assert.equal(new Set(all.map(idOf)).size, all.length, '이름이 겹치는 문장이 있다'); assert.equal(files.size, all.length); assert.equal(Object.keys(talk).length, all.length);
  for (const t of all) { const size = files.get(`${idOf(t)}.mp3`); assert.ok(talk[t] > 0.5 && talk[t] < 3.5, `${t} ${talk[t]}초`); assert.ok(size > talk[t] * 4000 && size < 24000, `${t} ${size}`); }
});

/** 소리를 내지 않고 적기만 하는 소리판. ear.at이 지금, ear.net이 파일마다의 받기. 소리판은 불릴 때의 AudioContext를 붙들고 있어서 부를 때마다 새로 연다 */
let opened = 0;
async function ears(go, { list = true } = {}) {
  const was = { AudioContext: globalThis.AudioContext, OfflineAudioContext: globalThis.OfflineAudioContext, fetch: globalThis.fetch }, ear = { list, out: [], at: 0, asked: [], net: async () => true, rest: () => new Promise((ok) => { setTimeout(ok, 5); }) }, dial = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  globalThis.AudioContext = class { state = 'running'; get currentTime() { return ear.at; } createGain() { return { gain: dial(), connect() {} }; } createDynamicsCompressor() { return { threshold: {}, ratio: {}, attack: {}, release: {}, connect() {} }; } createBufferSource() { const s = { playbackRate: {}, connect() {}, start() { ear.out.push(s); }, stop() { s.cut = true; } }; return s; } };
  globalThis.OfflineAudioContext = class { decodeAudioData(d, ok) { ok({ duration: 1.6, sampleRate: 100, getChannelData: () => new Float32Array(10) }); } };
  globalThis.fetch = async (url, how) => ({ ok: /talk\.json$/.test(url) ? ear.list : /\.json$/.test(url) || (ear.asked.push(url), await ear.net(url, how)), json: async () => (url.includes('/say.') ? { cold: [0, 1.6] } : { '곰이 물고기를 먹어요': 1.6, '소가 무를 먹어요': 1.4 }), arrayBuffer: async () => new ArrayBuffer(20) });
  try { const { createSound } = await import(`../app/sound.mjs?ears=${opened += 1}`), S = createSound(); S.warm(); await S.book('talk').catch(() => {}); await S.pack('say', 24000); ear.asked.length = 0; return await go(S, ear); } finally { Object.assign(globalThis, was); }
}

test('녹음이 없는 문장으로 바뀌면 앞 문장의 목소리는 멎고, 친구의 말은 끊지 않는다', async () => {
  const cut = (say) => ears(async (S, ear) => { say(S); await ear.rest(); assert.equal(ear.out.length, 1); S.speak('소가 물고기를 먹어요'); await ear.rest(); return Boolean(ear.out[0].cut); });
  assert.equal(await cut((S) => S.speak('곰이 물고기를 먹어요')), true); assert.equal(await cut((S) => S.say('cold', { from: 'say' })), false);
});

test('새 낱말이 나면 말하던 문장은 그 자리에서 멎고, 친구의 말은 작아질 뿐 끊기지 않는다', async () => {
  const cut = (say) => ears(async (S, ear) => { S.packs.syl = { marks: { 공: [0, 0.3] }, b: {}, lead: 0 }; say(S); await ear.rest(); ear.at = 0.4; S.say('공'); assert.equal(ear.out.length, 2); return Boolean(ear.out[0].cut); });
  assert.equal(await cut((S) => S.speak('곰이 물고기를 먹어요')), true); assert.equal(await cut((S) => S.say('cold', { from: 'say' })), false);
});

test('새 말이 나거나 장면을 떠나거나 놀이에 다녀오면 오던 문장은 물러서고, 새 말을 끊지도 않는다', async () => {
  for (const go of [(S) => S.say('cold', { from: 'say' }), (S) => S.say('cold'), (S) => S.hush('say'), (S) => { S.rest(0); S.wake(0); }]) await ears(async (S, ear) => { let come; ear.net = () => new Promise((ok) => { come = ok; }); S.speak('소가 무를 먹어요', { late: 0.05 }); ear.at = 0.3; go(S); const n = ear.out.length; come(true); await ear.rest(); assert.equal(ear.out.length, n); assert.ok(!ear.out.some((q) => q.cut)); });
});

test('여는 동안 망이 끊겨 놓친 문장의 자리표와 소리 묶음은 다음에 쓸 때 다시 받는다', async () => {
  await ears(async (S, ear) => { S.speak('소가 무를 먹어요'); await ear.rest(); assert.equal(ear.out.length, 0); ear.list = true; S.speak('소가 무를 먹어요'); await ear.rest(); assert.equal(ear.out.length, 1); }, { list: false });
  await ears(async (S, ear) => { ear.net = async () => false; await S.load(); assert.ok(!S.packs.foley && !S.packs.syl); ear.net = async () => true; S.open(); await ear.rest(); assert.ok(S.packs.foley && S.packs.syl); });
});

test('미리 받아 둔 문장은 다시 받지 않고, 너무 늦게 닿은 문장은 말하지 않으며, 못 받은 문장은 다음에 다시 받는다', async () => {
  await ears(async (S, ear) => { S.ready('곰이 물고기를 먹어요'); await ear.rest(); S.speak('곰이 물고기를 먹어요'); await ear.rest(); assert.equal(ear.asked.length, 1); assert.equal(ear.out.length, 1); assert.ok(ear.asked[0].endsWith(`/talk/${idOf('곰이 물고기를 먹어요')}.mp3`), ear.asked[0]); });
  for (const [slow, heard] of [[0.6, 1], [2.5, 0]]) await ears(async (S, ear) => { let come; ear.net = () => new Promise((ok) => { come = ok; }); S.speak('소가 무를 먹어요', { late: 0.05 }); ear.at = slow; come(true); await ear.rest(); assert.equal(ear.out.length, heard, `${slow}초 늦게 닿음`); });
  await ears(async (S, ear) => { ear.net = async () => false; S.speak('소가 무를 먹어요'); await ear.rest(); assert.equal(ear.out.length, 0); ear.asked.length = 0; ear.net = async () => true; S.speak('소가 무를 먹어요'); await ear.rest(); assert.equal(ear.asked.length, 1); assert.equal(ear.out.length, 1); });
  await ears(async (S, ear) => { ear.net = async (url, how) => how?.cache === 'reload'; S.speak('소가 무를 먹어요'); await ear.rest(); assert.equal(ear.out.length, 1, '브라우저가 간직한 실패를 건너뛰고 서버에 다시 묻는다'); });
});

test('느린 기기에서 촘촘함을 낮추는 일은 그 장을 그리기 전에 한다: 그린 뒤에 크기를 바꾸면 지워진 까만 장이 화면에 나간다', () => {
  const src = fs.readFileSync(new URL('../app/main.mjs', import.meta.url), 'utf8'), from = src.indexOf('function frame('), frame = src.slice(from, src.indexOf('requestAnimationFrame(frame)', from)), shrink = frame.lastIndexOf('size()'), paint = frame.indexOf('paint();');
  assert.ok(shrink > 0 && paint > 0, '한 장을 그리는 고리를 찾지 못했다'); assert.ok(shrink < paint, '다 그린 다음에 그림판의 크기를 바꾼다');
});
