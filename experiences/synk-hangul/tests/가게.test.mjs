// 골목의 가게 셋과 그 안의 놀이. 놀이는 대역으로 앉히고, 여닫는 코드(arcade)와 가게(shops)와 돌아온 말(gift)은 진짜를 쓴다.
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { alley } from './alley.mjs';
import { anew, createArcade, createBack, GAMES, joined, tally } from '../app/arcade.mjs';
import { createArt } from '../app/art.mjs';
import { BACK, choose, createGifts } from '../app/gift.mjs';
import { fit, layout } from '../app/layout.mjs';
import { createMenu } from '../app/menu.mjs';
import { SHOPS } from '../app/shops.mjs';

const here = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(fs.readFileSync(here(p), 'utf8')), ears = new Map(), node = (tag) => ({ tag, dataset: {}, style: {}, kids: [], append() {}, appendChild(c) { this.kids.push(c); c.home = this; return c; }, remove() { if (this.home) this.home.kids = this.home.kids.filter((k) => k !== this); }, replaceChildren() { this.kids = []; }, setAttribute() {}, addEventListener(k, f) { this[k] = f; } }), soon = (f) => setImmediate(f), tick = async (n = 6) => { for (let i = 0; i < n; i += 1) await new Promise(soon); };
Object.assign(globalThis, { addEventListener: (k, f) => { ears.set(k, f); }, removeEventListener: (k) => { ears.delete(k); }, document: { createElement: node, body: { append() {} }, fonts: { add() {} } }, requestAnimationFrame: soon, location: { href: 'http://127.0.0.1/' }, FontFace: class { async load() { return this; } }, fetch: async (url) => ({ ok: true, json: async () => json(`../../${url.replace('/games/', '')}`) }) });
const later = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => (ms > 100 && ms < 600 ? soon(f) : later(f, ms, ...a));      // 덮개가 밝아지는 동안은 기다리지 않는다
const hit = (id, right = true, first = right) => ({ id, right, first, how: 'hear', ms: 900 }), book = (saved = {}) => ({ saved, get: (k) => saved[k] ?? null, put: (k, v) => { saved[k] = v; } }), still = () => ({ open() {}, close() {} });
/** 놀이 하나를 대신해 앉는 것. seats에 건네받은 것이 쌓이고, 시험이 onEnd와 onLeave를 부른다 */
const stand = ({ fail = 0, hang = false, sour = false } = {}) => { const g = { seats: [], urls: [], calls: [] }; g.load = async (url) => { g.urls.push(url); if (fail > 0) { fail -= 1; throw new Error('망이 끊겼다'); } return { warm: async (o) => { g.warmed = o; }, mount: async (el, o) => { g.seats.push(o); if (hang) await new Promise((r) => { g.go = r; }); return { get phase() { return g.phase; }, pause: () => g.calls.push('pause'), resume: () => g.calls.push('resume'), leave: () => { g.calls.push('leave'); if (sour) throw new Error('이미 사라진 그림판'); } }; } }; }; return g; };
const made = (keep, g, o = {}) => createArcade({ lang: 'mn', keep, load: g.load, back: still(), ...o });

test('놀이를 한 번 못 받았으면 다음에는 폴더째 새 주소로 받는다. 서버에는 같은 자리다', () => {
  const at = 'https://synk.im/hangul/games/synk-kitchen/game.mjs', all = Array.from({ length: 40 }, (_, n) => anew(at, n));
  assert.deepEqual([all[0], new Set(all).size, all.every((x) => decodeURIComponent(x) === at && x.includes('/games/') && x.endsWith('/game.mjs'))], [at, 40, true]); assert.notEqual(new URL('./part.mjs', all[1]).href, new URL('./part.mjs', at).href);
});

test('이어 한 판들은 한 결과다. 앞 판의 답이 처음 답이고, 꼴이 어긋난 칸과 묶음에 없는 말은 읽지 않는다', () => {
  const ids = new Set(['a', 'b', 'c']), one = joined(null, { seconds: 50, items: [hit('a', false), hit('b'), null, 7, { id: 'c' }, { id: 'c', right: 'false' }, hit('z')], keep: { n: 1 } }, ids), two = joined(one, { seconds: '나쁨', items: [hit('a'), hit('c', true, false)] }, ids);
  assert.deepEqual([one.items.length, two.rounds, two.seconds, two.keep, Object.fromEntries(tally(two.items))], [2, 2, 50, { n: 1 }, { a: 0, b: 2, c: 1 }]); for (const items of [null, {}, '잘림', 7]) assert.deepEqual(joined(null, { items }, ids).items, []);
});

test('한 판이 끝날 때마다 바로 적히고, 다음 판에는 아는 말과 놓친 말과 지난 갈무리를 함께 건넨다', async () => {
  const keep = book(), g = stand(), A = made(keep, g), ends = [], V = A.sit('song', { ended: (all, heard) => ends.push([all.rounds, heard.size]) }); assert.equal(await V.ready, true); assert.deepEqual([g.seats[0].skin, g.seats[0].onward, g.seats[0].best, g.seats[0].deck.known], ['hangul', 'Үргэлжлүүлэх', null, []]);
  g.seats[0].onEnd({ items: [hit('w1.w31'), hit('w1.w19', false)], keep: { full: 0.7 } }); assert.deepEqual([JSON.parse(keep.saved.heard), A.best('song'), keep.saved.played, ends], [{ 'w1.w31': 2, 'w1.w19': 0 }, { full: 0.7 }, 'song', [[1, 2]]]);
  g.seats[0].onLeave(); await V.over; assert.equal(A.on, false); g.seats[0].onEnd({ items: [hit('w1.w31', false)] }); assert.equal(JSON.parse(keep.saved.heard)['w1.w31'], 2);      // 떠난 놀이가 뒤늦게 알려 오는 것은 듣지 않는다
  const W = A.sit('song'); await W.ready; assert.deepEqual([g.seats[1].best, g.seats[1].deck.known, g.seats[1].deck.weak, A.turn()], [{ full: 0.7 }, ['w1.w31'], ['w1.w19'], 'road']); W.quit();
});

test('못 연 놀이는 다음에 새 주소로 다시 받고, 오는 중에 그만두면 뒤늦게 앉은 놀이도 놓아준다', async () => {
  const warn = console.warn; console.warn = () => {}; const g = stand({ fail: 1 }), A = made(book(), g), V = A.sit('road'); assert.deepEqual([await V.ready, V.failed, V.gone, A.on], [false, true, true, false]); const W = A.sit('road'); assert.equal(await W.ready, true); assert.notEqual(g.urls[0], g.urls[1]); W.quit(); assert.deepEqual(g.calls, ['leave']);
  const slow = stand({ hang: true }), B = made(book(), slow), X = B.sit('road'); await tick(12); X.quit(); assert.deepEqual([await X.ready, X.failed, B.on, slow.calls], [false, false, false, []]); slow.go(); await tick(); assert.deepEqual(slow.calls, ['leave']);
  const sour = stand({ sour: true }), C = made(book(), sour), Y = C.sit('road'); await Y.ready; Y.quit(); await Y.over; assert.equal(C.on, false); console.warn = warn;
});

test('첫 그림을 기다리는 부엌도 그만두는 순간 놓아주고, 뒤늦게 다 앉아도 또 놓아주지 않는다', async () => {
  const calls = [], hand = { leave: () => calls.push('leave') }; let sat = null; const A = createArcade({ keep: book(), back: still(), load: async () => ({ mount: async (el, o) => { o.began(hand); await new Promise((r) => { sat = r; }); return hand; } }) }), V = A.sit('kitchen'); await tick(12); V.quit(); assert.deepEqual(calls, ['leave']); sat(); await tick(); assert.deepEqual([calls, await V.ready], [['leave'], false]);
});

test('골목에서 만들어 본 말도 아는 말로 건넨다. 글자만 같고 뜻이 다른 말과 놀이에서 놓친 말은 아니다', async () => {
  const g = stand(), V = made(book({ made: '["물","산","밤","손","돌"]', heard: '{"w1.w19":0}' }), g).sit('song'); await V.ready; const { known, weak } = g.seats[0].deck; assert.deepEqual([known, weak], [['w1.w33', 'w1.w39'], ['w1.w19']]); V.quit();
});

test('앉자마자 혼자 시작하는 부엌은 몽글이 다 들어갈 때까지 멈춰 있다가 화면에 오를 때 시작한다', async () => {
  const g = stand(), A = made(book(), g), V = A.sit('kitchen'); await V.ready; assert.deepEqual(g.calls, ['pause']); await V.show(); assert.deepEqual([g.calls, V.on], [['pause', 'resume'], true]); V.quit(); const W = A.sit('road'); await W.ready; assert.equal(g.calls.includes('pause', 1), false); W.quit();
});

test('소리를 끈 손님에게는 놀이도 소리 없이, 움직임을 줄인 손님에게는 차분하게 앉힌다', async () => {
  for (const on of [true, false]) { const g = stand(), A = made(book(), g, { muted: () => on, calm: () => on }), V = A.sit('song'); await V.ready; assert.deepEqual([g.seats[0].mute, g.seats[0].calm], [on, on]); V.quit(); }
  let off = false; const g = stand({ hang: true }), A = made(book(), g, { muted: () => off }), V = A.sit('kitchen'); await tick(12); off = true; g.go(); await tick(12); assert.deepEqual([g.seats.map((q) => q.mute), g.calls], [[false, true], ['leave']]); g.seats[0].onLeave(); g.go(); assert.equal(await V.ready, true); assert.deepEqual([V.gone, g.calls], [false, ['leave', 'pause']]); V.quit();      // 기다리는 동안 소리를 껐다. 먼저 앉았던 놀이가 나간다고 알려도 새로 앉은 놀이는 그대로다
});

test('길의 첫 화면에는 나가는 단추를 얹어 둔다. 차가 떠나면 거두고, 누르거나 Esc를 치면 골목으로 돌아온다', async () => {
  const g = stand(), A = made(book(), g), door = (V) => V.el.kids.find((k) => k.tag === 'button'), go = async (name) => { const V = A.sit(name); await V.ready; await V.show(); return V; }; g.phase = 'ready';
  const V = await go('road'); assert.deepEqual([Boolean(door(V)), ears.has('keydown')], [true, true]); const kept = []; for (const key of ['Enter', ' ', 'Escape', 'ArrowUp']) door(V).keydown({ key, stopPropagation: () => kept.push(key) }); assert.deepEqual(kept, ['Enter', ' ']); g.phase = 'go';      // 단추에서 친 글쇠로 차가 떠나지 않는다
  await tick(3); assert.deepEqual([Boolean(door(V)), ears.has('keydown'), A.on], [false, false, true]); V.quit();
  g.phase = 'ready'; const W = await go('road'); door(W).click(); assert.equal(A.on, false); await tick(3); const X = await go('road'); ears.get('keydown')({ code: 'Escape' }); assert.equal(A.on, false); await tick(3); assert.deepEqual([X.el.kids.length, ears.has('keydown')], [2, false]); const Y = await go('kitchen'); assert.equal(door(Y), undefined); Y.quit();
});

test('휴대폰의 뒤로 단추는 앱을 닫지 않고 놀이만 닫는다. 보통으로 나오면 쌓아 둔 기록을 도로 뺀다', () => {
  let pop = null; const past = [], win = { addEventListener: (_, f) => { pop = f; }, history: { pushState: () => past.push(1), back: () => { past.pop(); pop(); } } }, B = createBack(win); let left = 0;
  B.open(() => { left += 1; }); past.pop(); pop(); assert.deepEqual([left, past.length], [1, 0]); B.close(); assert.equal(past.length, 0); B.open(() => { left += 1; }); B.close(); assert.deepEqual([left, past.length], [1, 0]); B.open(() => { left += 1; }); past.pop(); pop(); assert.equal(left, 2);
});

test('되감는 사이에 놀이를 갈아타도 뒤로 단추는 새 놀이를 닫고, 기록을 쌓지 못한 창에서는 되감지 않는다', () => {
  let pop = null, left = 0, back = 0; const past = [], win = { addEventListener: (_, f) => { pop = f; }, history: { state: null, pushState: () => past.push(1), back: () => { back += 1; } } }, land = () => { past.pop(); pop(); }, B = createBack(win);
  B.open(() => { left += 1; }); B.close(); B.open(() => { left += 10; }); assert.deepEqual([past.length, back], [1, 1]); land(); assert.deepEqual([past.length, left], [1, 0]); land(); assert.deepEqual([past.length, left, back], [0, 10, 1]);
  const shut = createBack({ addEventListener() {}, history: { pushState: () => { throw new Error('막힌 창'); }, back: () => { back += 1; } } }); shut.open(() => {}); shut.close(); assert.equal(back, 1); createBack({ addEventListener() {}, history: { state: { alley: 1 }, back: () => { back += 1; } } }); assert.equal(back, 2);      // 놀이 도중에 새로 고친 창에 남은 칸은 열 때 뺀다
});

test('데이터를 아끼는 손님에게는 미리 받지 않고, 놀이를 하는 동안에는 다른 놀이를 받지 않는다', async () => {
  const g = stand(), A = made(book(), g), was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: { connection: { saveData: true } }, configurable: true }); A.warm('road'); await tick(); assert.equal(g.urls.length, 0); Object.defineProperty(globalThis, 'navigator', was ?? { value: {}, configurable: true });
  A.warm('road'); await tick(12); assert.deepEqual([g.urls.length, g.warmed?.skin], [1, 'hangul']); const V = A.sit('road'); await V.ready; A.warm('song'); await tick(); assert.equal(g.urls.length, 1); V.quit();
});

test('돌려주는 말은 놀이의 묶음에 있는 말 그대로이고, 저마다 목소리가 있다', () => {
  const words = new Map(Object.values(GAMES).flatMap((q) => json(`../../${q.deck}`).items).map((o) => [o.id, o.text ?? o.ko])), marks = json('../sound/back.json'); assert.ok(Object.keys(BACK).length > 30);
  assert.deepEqual(Object.entries(BACK).filter(([id, [ko, mn, en]]) => words.get(id) !== ko || !(marks[ko]?.[1] > 0.15) || !mn || !en).map(([id]) => id), []);
});

test('돌려줄 말은 셋까지 고른다. 스스로 알아들은 말이 먼저고, 요사이 준 말은 뒤로 가고, 다 놓쳤으면 하나만 들려준다', () => {
  const all = Object.keys(BACK), of = (...q) => new Map(q); assert.deepEqual(choose(of(['w1.w31', 1], ['w1.w1', 2], ['w1.w19', 0], ['몰라', 2])), ['w1.w1', 'w1.w31']); assert.equal(choose(new Map(all.map((id) => [id, 2]))).length, 3);
  assert.deepEqual(choose(of(['w1.w31', 2], ['w1.w1', 2], ['w1.w83', 2], ['w1.w47', 1]), ['w1.w31']), ['w1.w83', 'w1.w1', 'w1.w47']); assert.deepEqual(choose(of(['w1.w121', 2], ['w1.w16', 2])), ['w1.w121']); assert.deepEqual([choose(of(['w1.w19', 0], ['w1.w31', 0])), choose(new Map())], [['w1.w31'], []]);
});

/** 가게가 있는 골목. g.seat은 지금 앉은 놀이에 건넨 것이다. same을 주면 그 기억을 함께 쓰는 다른 창이다 */
const street = async ({ saved = {}, same = null, w, h, ...o } = {}) => { const s = stand(o); let A = null; const g = await alley({ w, h, saved: same ?? { shop: '1', fed: '1', ...saved }, arcade: (keep) => (A = made(keep, s)) }); Object.assign(g, { stand: s, arcade: A }); Object.defineProperty(g, 'seat', { get: () => s.seats.at(-1) }); return g; };
const inside = async (g) => { const on = await g.run(12, () => g.arcade.now?.on); await tick(); return on; }, home = (g) => g.run(30, () => !g.play.going), log = (g, k) => g.play.shops.gifts.log.map((q) => q[k ?? 'back']);

test('북을 만들면 창문이, 말을 만들면 계단이 열리고, 다시 와도 열려 있다', async () => {
  for (const [name, spot] of [['song', 'room1'], ['road', 'stairs']]) {
    const g = await street(), S = g.play.shops; assert.equal(S.tap(spot), false); await g.make(SHOPS[name].word); assert.ok(await g.run(25, () => S.open.has(name)), `${name} 안 열린다`); await g.run(12, () => !S.look && !g.play.going); assert.deepEqual([JSON.parse(g.saved.shops), g.seen.filter(([k]) => k === 'near').length, g.seen.at(-1)[0]], [[name], 1, 'far']);
    assert.deepEqual(await g.faults(), []); const again = await street({ saved: { ...g.saved } }); assert.ok(again.play.shops.open.has(name)); assert.equal(again.play.shops.tap(spot), true); assert.ok(await inside(again)); assert.equal(again.arcade.now.name, name);
  }
});

test('문을 누르면 부엌에 들어가고, 한 판을 하고 돌아오면 먹은 그릇과 알아들은 말이 골목에 남는다', async () => {
  const g = await street(), P = g.play; P.dine(); assert.ok(await inside(g)); assert.deepEqual([g.stage.M.hidden, g.seen.map(([k]) => k)], [true, ['near', 'shoot', 'rest']]); g.seat.onEnd({ items: [hit('w1.w93'), hit('w1.w84', true, false)], keep: { bowls: [{ ok: true }, { ok: false }, { ok: true }, { ok: true }] } }); assert.deepEqual(JSON.parse(g.saved.gift), ['w1.w93', 'w1.w84']);
  g.seat.onLeave(); assert.ok(await home(g)); assert.deepEqual([log(g), P.shops.bowls.length, JSON.parse(g.saved.marks).bowls, JSON.parse(g.saved.gift), g.seen.filter(([k]) => k === 'wake').length], [['떡', '라면'], 3, 3, [], 1]); assert.deepEqual(await g.faults(), []);
});

test('부른 만큼 창문 속 친구가 늘고, 켠 만큼 계단의 초롱이 켜진다. 못한 판이 앞의 것을 줄이지 않는다', async () => {
  const g = await street({ saved: { shops: '["song","road"]' } }), P = g.play, count = () => [P.shops.band.filter((q) => q.up.to).length, P.shops.lamps.filter((l) => l.on.to).length], go = async (name, full) => { P.visit(name); assert.ok(await inside(g)); g.seat.onEnd({ items: [], keep: { full } }); g.seat.onLeave(); assert.ok(await home(g)); };
  assert.deepEqual(count(), [1, 1]); await go('song', 0.9); await go('road', 0.6); assert.deepEqual(count(), [4, 3]); await go('road', 0.2); await go('song', 0.1); assert.deepEqual([count(), JSON.parse(g.saved.marks)], [[4, 3], { bowls: 0, song: 0.9, road: 0.6 }]); assert.deepEqual(await g.faults(), []);
});

test('들어가는 길에 글자를 놓으면 그만두고 나와서 하던 말을 한다. 뒤늦게 온 놀이도 남지 않는다', async () => {
  for (const [name, cut] of [['kitchen', 0.3], ['kitchen', 1.6], ['song', 0.5], ['song', 1.8], ['road', 0.7], ['road', 2.4]]) {
    const g = await street({ saved: { shops: '["song","road"]' }, hang: true }), P = g.play; P.visit(name); await g.run(cut); await g.make('불'); assert.deepEqual([g.arcade.on, P.shops.now], [false, null], `${name} ${cut}`); g.stand.go?.(); await g.run(3); assert.deepEqual([P.thing.word, g.stand.seats.length === g.stand.calls.length, await g.faults()], ['불', true, []], `${name} ${cut}`);
  }
});

// 못 먹고 나온 몽글은 「아, 따뜻해!」라고 하지 않는다
test('놀이를 못 열면 몽글이 그냥 나와서 다시 누를 수 있다고 알리고, 하다 만 놀이에서 나와도 제자리에 선다', async () => {
  const warn = console.warn; console.warn = () => {}; for (const name of ['kitchen', 'song', 'road']) { const g = await street({ saved: { shops: '["song","road"]' }, fail: 1 }), P = g.play; P.visit(name); assert.ok(await home(g)); assert.deepEqual([g.voice.filter((q) => /^m-/.test(q.word)).map((q) => q.word), g.seen.some(([k]) => k === 'rest'), await g.faults()], [name === 'kitchen' ? ['m-tasty', 'm-oops'] : ['m-oops'], false, []], name); P.visit(name); assert.ok(await inside(g), `${name} 다시`); g.arcade.leave(); assert.ok(await home(g)); assert.deepEqual([log(g), await g.faults()], [[], []], name); } console.warn = warn;
});

test('부탁하러 온 친구가 있어도 문은 열린다. 다녀오는 동안 그 자리에서 기다렸다가, 돌아오면 다시 부탁한다', async () => {
  const g = await street({ saved: { shops: '["song"]' } }), P = g.play; P.asks.enter(0); await g.run(6); const cold = () => g.voice.filter((q) => q.word === P.asks.on?.ask).length, was = cold(); assert.ok(was);
  for (const name of ['kitchen', 'road']) { P.visit(name); assert.ok(await inside(g), name); g.seat.onEnd({ items: [hit('w1.w84')], keep: { full: 0.5, bowls: [] } }); g.seat.onLeave(); assert.ok(await home(g), name); assert.deepEqual([P.asks.on?.who, g.stage.guest.hidden, g.stage.M.hidden], ['noya', false, false], name); } await g.run(1); assert.equal(cold(), was + 2); await g.make('불'); assert.ok(await g.run(20, () => !P.asks.on)); assert.deepEqual(await g.faults(), []);
});

test('친구가 바라던 것을 만들자마자 가게에 다녀오면, 돌아온 자리에서 받아 본다', async () => {
  for (const late of [0.05, 0.5, 1]) { const g = await street(), P = g.play; P.asks.enter(0); await g.run(6); await g.make('불', late); P.visit('kitchen'); assert.ok(await inside(g)); g.arcade.leave(); assert.ok(await g.run(30, () => P.asks.done.includes('noya')), `${late}초`); assert.deepEqual([P.asks.on, await g.faults()], [null, []]); }
});

test('부탁을 막 들어준 참에 가게로 가면 얼른 인사하고 간다. 제 부탁을 들은 몽글도 가던 길을 잃지 않는다', async () => {
  for (const [k, word] of [[0, '불'], [4, '방']]) { const g = await street(), P = g.play, M = g.stage.M; P.asks.enter(k); await g.run(6); await g.make(word); assert.ok(await g.run(12, () => g.voice.some((q) => q.word === P.asks.on?.yes)), word); P.visit('kitchen'); assert.equal(P.asks.on, null); let gone = null; await g.run(20, () => { if (M.hidden && gone === null) gone = M.x; return g.arcade.now?.on; }); assert.ok(Math.abs(gone - 0.215) < 0.12, `${word} ${gone}`); g.arcade.leave(); assert.ok(await home(g)); assert.deepEqual(await g.faults(), [], word); }
});

test('가게가 열리면 바로 그 가게가 부르고, 손님은 말 둘을 더 만든 뒤에 온다', async () => {
  const g = await street({ saved: { shop: '', fed: '' } }), P = g.play, S = P.shops; P.asks.k = 0; await g.make('국'); await g.run(9, () => !P.going); await g.make('밥'); assert.ok(await g.run(40, () => P.shop.open && P.shop.fed && !P.going)); assert.equal(P.asks.on, null); const door = P.shop.door; let shook = false; await g.run(2.4, () => { shook ||= door.shake > 0.1; return shook; }); assert.ok(shook);
  await g.make('산'); await g.run(16, () => !P.going); assert.equal(P.asks.on, null); await g.make('눈'); assert.ok(await g.run(24, () => P.asks.on)); assert.equal(S.now, null);
});

test('여는 장면이 도중에 끊긴 가게는 조용해지면 처음부터 다시 보여 준다. 그 전에 눌러 들어갔으면 그걸로 됐다', async () => {
  for (const tapped of [false, true]) { const g = await street(), P = g.play, S = P.shops; await g.make('북'); assert.ok(await g.run(20, () => S.look === 'song')); await g.make('물'); assert.deepEqual([S.look, S.open.has('song'), await home(g)], [null, true, true]); if (tapped) { P.visit('song'); assert.ok(await inside(g)); g.arcade.leave(); await home(g); } const again = await g.run(30, () => S.look === 'song'); assert.equal(again, !tapped); await home(g); assert.equal(await g.run(30, () => S.look), false); assert.deepEqual(await g.faults(), []); }
  const h = await street(), { shops } = h.play, { sheet, where } = h.art; h.art.sheet = (n) => (n === where('i_chorong') ? new Promise(() => {}) : sheet(n)); await h.make('말'); assert.ok(await h.run(20, () => shops.open.has('road'))); await h.make('물'); h.art.sheet = sheet;      // 초롱 그림이 오기도 전에 끊겼다
  assert.ok(await h.run(30, () => shops.look || shops.lamps.some((l) => l.grow.to))); assert.equal(shops.look, 'road'); await home(h); assert.equal(shops.lamps.filter((l) => l.on.to).length, 1);
  for (const [word, name] of [['북', 'song'], ['말', 'road']]) for (const late of [0, 0.35]) { const g = await street(); await g.make(word); assert.ok(await g.run(20, () => g.play.shops.look === name)); await g.run(late); const next = await street({ saved: { ...g.saved } }), S = next.play.shops; assert.ok(await next.run(30, () => S.look === name), `${word} ${late}초에 앱을 닫음`); await home(next); assert.equal(next.saved.cut, '[]'); }
});

test('돌아온 말은 저마다 끝까지 일어나고 뒤에 아무것도 남기지 않는다. 도중에 다른 글자를 놓아도 마찬가지다', async () => {
  const bad = {}; for (const cut of [null, 0.5, 1.1]) for (const id of Object.keys(BACK)) {
    const g = await street({ saved: { gift: JSON.stringify([id]) } }), P = g.play, start = g.stage.things.length; P.visit(/^w1/.test(id) ? 'kitchen' : 'road'); assert.ok(await inside(g)); g.seat.onEnd({ items: [hit(id)] }); g.seat.onLeave(); assert.ok(await g.run(20, () => log(g).length), id); if (cut) { await g.run(cut); await g.make('불'); } assert.ok(await home(g), id);
    const tempo = g.seen.filter(([k]) => k === 'tempo').at(-1)?.[1] ?? 1, eye = g.seen.filter(([k]) => k === 'near' || k === 'far').at(-1)[0], odd = await g.faults(); if (odd.length || tempo !== 1 || eye !== 'far' || g.stage.things.filter((T) => T.shop).length !== 1 || log(g)[0] !== BACK[id][0]) bad[`${BACK[id][0]} ${cut}`] = [odd, tempo, eye, g.stage.things.length - start];
  } assert.deepEqual(bad, {});
});

test('돌아오자마자 글자를 놓아도, 조용해지면 켠 초롱과 돌아온 말과 그릇을 마저 보여 준다', async () => {
  for (const cut of [0.1, 0.8, 1.6, 3]) for (const name of ['road', 'kitchen']) {
    const g = await street({ saved: { shops: '["road"]' } }), P = g.play, S = P.shops, ids = name === 'road' ? ['w8.w210', 'w8.w158'] : ['w1.w93', 'w1.w84']; P.visit(name); assert.ok(await inside(g)); g.seat.onEnd({ items: ids.map((id) => hit(id)), keep: { full: 1, bowls: Array(4).fill({ ok: true }) } }); g.seat.onLeave(); await g.run(cut); await g.make('물');
    assert.ok(await g.run(60, () => log(g).length === 2 && !P.going), `${name} ${cut}`); assert.deepEqual([S.lamps.filter((l) => l.on.to).length, S.bowls.length, JSON.parse(g.saved.gift), await g.faults()], [name === 'road' ? 5 : 1, name === 'road' ? 0 : 4, [], []], `${name} ${cut}`);
  }
});

test('어느 가게에서 돌아왔든 몽글이 먹은 그릇은 장독 위에 남고, 넷까지만 쌓인다', async () => {
  for (const [bowls, left] of [[0, 2], [3, 5], [9, 11]]) { const g = await street({ saved: { marks: JSON.stringify({ bowls, song: 0, road: 0 }) } }), S = g.play.shops; g.play.visit('song'); assert.ok(await inside(g)); g.seat.onEnd({ items: [hit('w1.w84'), hit('w1.w93')], keep: { full: 0.5 } }); g.seat.onLeave(); assert.ok(await home(g)); assert.deepEqual([log(g).length, JSON.parse(g.saved.marks).bowls, S.bowls.length], [2, left, Math.min(4, left)], String(bowls)); }
});

test('부엌의 끝 화면에서 앱을 닫았다가 다시 열어도 그릇은 두 번 세지 않는다', async () => {
  for (const [n, ids] of [[1, ['w1.w93']], [3, ['w1.w93', 'w1.w84']], [0, ['w1.w84']]]) { const g = await street(); g.play.dine(); assert.ok(await inside(g)); g.seat.onEnd({ items: ids.map((id) => hit(id)), keep: { bowls: Array.from({ length: 4 }, (_, i) => ({ ok: i < n })) } }); const all = Math.max(n, ids.length), h = await street({ saved: { ...g.saved } }), S = h.play.shops; assert.equal(S.bowls.length, all - ids.length); h.play.leave(); h.play.begin(h.view(), { fresh: true }); assert.ok(await h.run(30, () => S.bowls.length === all && !h.play.going), String(n)); await h.run(4); assert.deepEqual([S.bowls.length, JSON.parse(h.saved.marks).bowls, log(h).length], [all, all, ids.length]); }
});

test('골목을 두 창에 열어 두어도 나중에 끝낸 놀이가 앞의 가게와 기록과 말을 지우지 않는다', async () => {
  const keep = { shop: '1', fed: '1' }, [a, b] = [await street({ same: keep }), await street({ same: keep })], end = async (g, name, ids, k) => { g.play.visit(name); assert.ok(await inside(g)); g.seat.onEnd({ items: ids.map((id) => hit(id)), keep: k }); };
  await a.make('산'); await end(a, 'song', ['w1.w31'], { full: 0.9 }); await end(b, 'kitchen', ['w1.w93'], { bowls: [{ ok: true }, { ok: true }] }); await end(a, 'road', ['w8.w210'], { full: 0.6 }); await b.make('감'); const S = (await street({ same: keep })).play.shops;
  assert.deepEqual([[...S.open].sort(), S.marks, S.gifts.waiting().sort(), ['산', '감', '공'].every((w) => JSON.parse(keep.made).includes(w))], [['road', 'song'], { bowls: 2, song: 0.9, road: 0.6 }, ['w1.w31', 'w1.w93', 'w8.w210'], true]);
});

test('가게를 잇달아 돌아 못 준 말이 여섯을 넘어도 하나도 버리지 않는다', () => {
  const keep = book(), G = createGifts({ stage: {}, keep }), all = [['w1.w93', 'w1.w84'], ['w1.w125', 'w1.w130', 'w1.w73'], ['w8.w210', 'w8.w158', 'w3.w13']]; for (const ids of all) { G.hold(); G.keep('', new Map(ids.map((id) => [id, 1]))); assert.equal(G.keep('', new Map(ids.map((id) => [id, 2]))), ids === all[0] ? 2 : 0); } assert.deepEqual([G.waiting().sort(), G.plates()], [all.flat().sort(), 2]);
});

test('첫날을 마치고 곧장 놀이에 들어가도 그날 만든 다섯 말은 아는 말이다', async () => {
  const g = await street(); g.play.visit('song'); assert.ok(await inside(g)); assert.deepEqual(g.seat.deck.known.toSorted(), ['w1.w10', 'w1.w32', 'w1.w33', 'w1.w34', 'w1.w9']);
});

test('글자를 갈아 끼우는 순간 가게를 눌러도 틀의 말과 가운데 물건은 같다', async () => {
  for (const [ch, word] of [['ㅁ', '물'], ['ㄱ', '북']]) { const g = await street({ saved: { shops: '["song"]' } }), P = g.play, L = g.letters; await g.make('불'); L.send(ch); assert.ok(L.list.some((l) => l.state === 'seat' && !l.land)); P.visit('song'); assert.deepEqual([L.word(), P.thing.word], [word, word]); assert.ok(await inside(g)); g.arcade.leave(); assert.ok(await home(g)); assert.deepEqual([L.word(), P.thing.word, P.thing.hidden, await g.faults()], [word, word, false, []]); }
});

test('가게를 열지 않고 장면 판에서 바로 들어가도, 한 판을 하고 돌아오면 그 가게가 열린다', async () => {
  const g = await street(), P = g.play, S = P.shops; for (const name of ['road', 'song']) { P.visit(name); assert.ok(await inside(g)); g.seat.onEnd({ items: [], keep: { full: 0.6 } }); g.seat.onLeave(); assert.ok(await home(g)); }
  assert.deepEqual([[...S.open], JSON.parse(g.saved.shops), S.lamps.filter((l) => l.grow.to).length, S.lamps.filter((l) => l.on.to).length, S.band.filter((q) => q.up.to).length], [['road', 'song'], ['road', 'song'], 5, 3, 3]); const h = await street(), Q = h.play; Q.visit('road'); assert.ok(await inside(h)); h.arcade.leave(); assert.ok(await home(h)); assert.deepEqual([[...Q.shops.open], Q.shops.lamps.filter((l) => l.grow.to).length], [[], 0]);
});

test('놀이에서 나오기 전에 앱이 닫혔으면 다음에 열 때 못 준 말을 준다', async () => {
  const g = await street({ saved: { gift: '["w1.w31","없는 말","w1.w1"]' } }); g.play.leave(); g.play.begin(g.view(), { fresh: true }); assert.ok(await g.run(20, () => log(g).length === 2)); assert.deepEqual([log(g), JSON.parse(g.saved.gift)], [['눈', '몽골'], []]);
});

test('판을 펴 놓았거나 글자를 쥔 동안에는 가게가 부르지 않는다', async () => {
  for (const how of ['판', '글자']) { const g = await street({ saved: { shops: '["song"]' } }), P = g.play, S = P.shops, L = g.letters, was = S.band[0].hop.x, one = L.list.find((l) => l.state === 'line'); let moved = 0; await g.run(24, () => { if (how === '판') P.touch(); else L.held = one; moved = Math.max(moved, Math.abs(S.band[0].hop.x - was)); return false; }); L.held = null; assert.ok(moved < 0.02, `${how} ${moved}`); }
});

test('한 번 안 해 본 가게는 가만히 있으면 스스로 부르고, 가까이 간 동안 누르면 대답한다', async () => {
  const g = await street({ saved: { shops: '["song"]' } }), S = g.play.shops, was = S.band[0].hop.x; let moved = 0; await g.run(40, () => { moved = Math.max(moved, Math.abs(S.band[0].hop.x - was)); return moved > 0.05; }); assert.ok(moved > 0.05); g.play.visit('song'); await g.run(0.6); assert.doesNotThrow(() => S.knock()); assert.ok(await inside(g));
});

test('노래에 들어갔다가 그냥 나오거나 못 열어도 창문 속 친구는 그대로다', async () => {
  const warn = console.warn; console.warn = () => {}; for (const song of [0, 0.7, 0.9]) for (const how of ['글자', '못 엶', '그냥']) { const g = await street({ saved: { shops: '["song"]', marks: JSON.stringify({ song }) }, fail: Number(how === '못 엶') }), P = g.play, count = () => P.shops.band.filter((q) => q.up.to).length, was = count(); P.visit('song'); if (how === '글자') { await g.run(1.8); await g.make('불'); } else if (how === '그냥') { assert.ok(await inside(g)); g.arcade.leave(); } assert.ok(await home(g)); assert.equal(count(), was, `${song} ${how}`); } console.warn = warn;
});

test('안 열린 가게를 누른 뒤 곧 다른 것을 고르면 나중에 고른 것을 따른다', async () => {
  for (const [then, seek] of [[null, '북'], [(g) => g.play.shopping('stairs'), '말'], [(g) => g.play.sign('밥'), '밥'], [(g) => g.put('ㅁ', 'a'), null]]) { const g = await street(); assert.equal(g.play.shopping('room1'), false); await g.run(0.3); await then?.(g); await g.run(1.6); assert.equal(g.play.seek, seek); }
});

test('앱을 열자마자 가게를 눌러도 저절로 앉던 글자가 가던 길을 끊지 않는다', async () => {
  for (const wait of [0.5, 1.1, 1.3, 1.5, 1.9]) { const g = await street({ saved: { shops: '["song","road"]' } }), P = g.play; P.leave(); P.begin(g.view(), { fresh: true }); await g.run(wait); P.visit('road'); assert.ok(await inside(g), `${wait}초`); g.arcade.leave(); assert.deepEqual(await g.faults(), [], `${wait}초`); }
});

test('놓은 글자가 앉으러 가는 사이에 놀이가 다 와도 그 글자가 먼저다', async () => {
  for (const gap of [0.05, 0.12, 0.19, 0.26, 0.33]) { const g = await street({ saved: { shops: '["song"]' }, hang: true }), P = g.play; P.visit('song'); await g.run(6); g.stand.go(); await g.run(gap); if (g.arcade.now.on) continue; g.letters.send('ㅂ'); await g.run(2); assert.deepEqual([g.seen.some(([k]) => k === 'shoot'), g.arcade.on, P.shops.now], [false, false, null], `${gap}초`); }
});

test('놀이를 받는 동안 판에서 다른 놀이를 고르면 갈아탄다. 같은 것을 또 고르면 하던 대로 기다린다', async () => {
  const g = await street({ saved: { shops: '["song","road"]' }, hang: true }), P = g.play; P.visit('song'); await g.run(6); P.visit('song'); await g.run(0.5); assert.equal(g.stand.seats.length, 1); P.tap(); await g.run(0.2); assert.equal(P.going, true); P.visit('road'); await g.run(5); g.stand.go(); assert.ok(await inside(g)); assert.deepEqual([g.arcade.now.name, g.stand.seats.length], ['road', 2]); g.arcade.leave(); assert.deepEqual(await g.faults(), []);
});

test('앞 판에서 못 준 말은 다음 판의 말 뒤에 이어 준다. 손님이 몽글을 쥐고 있어 기다린 말은 준 말이 아니다', async () => {
  const g = await street({ saved: { shops: '["song","road"]' } }), P = g.play, go = async (name, ...ids) => { P.visit(name); assert.ok(await inside(g)); g.seat.onEnd({ items: ids.map((id) => hit(id)), keep: { full: 0.5 } }); g.seat.onLeave(); }; await go('song', 'w1.w31', 'w1.w73'); assert.ok(await g.run(20, () => log(g).length === 1)); await go('road', 'w8.w210'); assert.deepEqual(JSON.parse(g.saved.gift), ['w8.w210', 'w1.w73']); assert.ok(await home(g)); assert.deepEqual(log(g), ['눈', '빨리', '안녕']);
  await go('song', 'w1.w125'); await g.run(20, () => !P.shops.now); assert.ok(P.down(g.stage.M.x, 0.3, true)); await g.run(3); assert.deepEqual([log(g).length, JSON.parse(g.saved.gift)], [3, ['w1.w125']]); P.up(); assert.ok(await g.run(20, () => log(g).length === 4)); assert.deepEqual([log(g)[3], JSON.parse(g.saved.gift)], ['음악', []]);
});

test('다시 연 앱에서 못 준 말을 주는 동안에는 새 가게가 열리며 끼어들지 않는다', async () => {
  const g = await street({ saved: { gift: '["w1.w31","w1.w83","w1.w73"]', made: '["북","말"]' } }), P = g.play; P.leave(); P.begin(g.view(), { fresh: true }); assert.ok(await g.run(60, () => P.shops.look)); assert.deepEqual(log(g), ['눈', '밤', '안녕']);
});

test('여는 장면이 끊기면 날아가던 불티는 아무것도 켜지 않고, 판에서 먼저 해 본 놀이라도 마저 보여 준다', async () => {
  const g = await street({ saved: { games: '{"road":{"full":0.4}}' } }), P = g.play, S = P.shops, lit = () => S.lamps.filter((l) => l.on.to).length; await g.make('말'); assert.ok(await g.run(25, () => S.look === 'road' && lit() === 2)); await g.put('ㅜ', 'v'); await g.run(0.6, () => !S.look); assert.equal(S.look, null); const was = lit(); await g.run(1.2); assert.equal(lit(), was); assert.ok(await g.run(40, () => S.look === 'road')); await home(g); assert.deepEqual(await g.faults(), []);
});

test('어느 화면에서도 장면 판의 이름은 제 칸과 화면 안에 다 들어온다', () => {
  const was = document.createElement, tag = (t) => Object.assign(node(t), { style: { setProperty() {} }, classList: { add() {}, remove() {} }, replaceChildren() { this.kids = []; }, append(...all) { for (const c of all) this.appendChild(c); } }), sizes = [[568, 320], [640, 280], [640, 360], [740, 360], [844, 390], [915, 412], [667, 375], [932, 430], [1024, 600], [1280, 720], [1707, 930], [320, 568], [390, 844], [360, 640], [768, 954]], bad = []; document.createElement = tag;
  try { for (const [w, h] of sizes) { const [W, H] = fit(w, h), rect = (a, b) => () => ({ left: (w - a) / 2, top: 0, width: a, height: b }), host = Object.assign(tag('main'), { getBoundingClientRect: rect(w, h) }), menu = createMenu({ host, canvas: { getBoundingClientRect: rect(W, H) }, stage: {}, art: { sheet: async () => {} }, sound: { play() {} }, lang: 'mn' }); menu.place(layout(W, H, 2)); menu.show('map');
    for (const c of menu.cells) { const y = parseFloat(c.b.style.top), half = parseFloat(c.b.style.height) / 2, low = y - half + parseFloat(c.b.kids[0].style.top) + (c.tight ? 31 : 18); const small = 5.9 * c.sub.length, long = c.tight ? Math.max(small, 13.4 * c.ko.length) : 13.4 * c.ko.length + 7 + small; if (low > y + half + 0.5 || low > H - 5 || long > parseFloat(c.b.style.width)) bad.push(`${w}x${h} ${c.label} ${low.toFixed(0)} ${long.toFixed(0)}`); } } } finally { document.createElement = was; } assert.deepEqual(bad, []);
});

test('몇 장만 올라온 채로 골목이 쉬면 그 몇 장도 내려놓고, 깬 다음에 다시 올린다', async () => {
  const was = { fetch: globalThis.fetch, createImageBitmap: globalThis.createImageBitmap }, up = new Set(); let come = null; const map = { sheets: { b: { w: 1, h: 1, sets: { k: { f: [[0]] } } } }, plates: { p: {} } };
  Object.assign(globalThis, { createImageBitmap: async () => ({}), fetch: async (url) => { if (url === 'b-t.avif') await new Promise((r) => { come = r; }); return { ok: true, json: async () => map, blob: async () => ({}) }; } });
  try { const art = await createArt({ now: 0, upload: () => { const t = {}; up.add(t); return t; }, free: (t) => up.delete(t) }, ''), job = art.sheet('b'); await tick(); assert.equal(up.size, 2); const sleep = art.rest(); assert.equal(up.size, 0); come(); await tick(); assert.equal(up.size, 0); await art.wake(sleep, 'p'); await job; assert.deepEqual([art.held, up.size], [['b'], 7]); art.rest(); assert.equal(up.size, 0); } finally { Object.assign(globalThis, was); }
});

test('한 묶음에서 한 장을 못 받거나 깨진 채 받으면 올라온 것도 남기지 않고, 다음에 새로 받는다', async () => {
  const was = { fetch: globalThis.fetch, createImageBitmap: globalThis.createImageBitmap, Image: globalThis.Image, make: URL.createObjectURL }, map = { sheets: { b: { w: 1, h: 1, sets: { k: { f: [[0]] } } } }, plates: { p: {} } }; let bad = '', broken = false;
  try { for (const [kind, name, n] of [['sheet', 'b', 3], ['plate', 'p', 4]]) for (const how of ['못 받음', '깨짐']) for (const x of name === 'b' ? ['-c', '-s', '-t'] : ['-c', '-a', '-b', '-d']) {
    const up = new Set(); Object.assign(globalThis, { Image: class { async decode() { throw new Error('깨진 그림'); } }, createImageBitmap: async (f) => { if (f.torn) throw new Error('깨진 그림'); return {}; }, fetch: async (url) => { const hit = url === bad; if (hit && how === '못 받음') throw new Error('망이 끊겼다'); return { ok: true, json: async () => map, blob: async () => ({ torn: hit }) }; } }); URL.createObjectURL = () => ''; bad = '';
    const art = await createArt({ now: 0, upload: () => { const t = {}; up.add(t); return t; }, free: (t) => up.delete(t) }, ''); bad = `${name}${x}.avif`; for (let i = 0; i < 3; i += 1) { await assert.rejects(art[kind](name)); assert.equal(up.size, 0, `${bad} ${how}`); } bad = ''; await art[kind](name); assert.equal(up.size, n); } } finally { URL.createObjectURL = was.make; delete was.make; Object.assign(globalThis, was); }
});
