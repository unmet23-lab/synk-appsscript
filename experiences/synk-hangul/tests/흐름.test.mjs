// 노는 사람의 손과 골목의 일이 엇갈릴 때: 이어 오는 길에 손을 대기, 풀리다 끊기기, 떠나는 손님, 끄는 동안 바뀌는 말, 쥔 채 기다리기, 만나는 중에 돌리기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alley } from './alley.mjs';
import { heatOf } from '../app/play.mjs';
import { createLetters } from '../app/letters.mjs';
import { createFirst } from '../app/story.mjs';
import { layout } from '../app/layout.mjs';
import { JAMO, LIST, known } from '../app/words.mjs';
import { isVowel, join } from '../app/hangul.mjs';
import { ASKS } from '../app/cast.mjs';

const mid = (b) => [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2], quiet = { play() {}, loop() {}, say: () => 0.3 };
/** 틀과 줄을 비운다: 첫 1분을 흉내 낼 때 */
const bare = async () => { const g = await alley({ all: false }), L = g.letters; g.play.leave(); await g.run(0.3); L.list.length = 0; for (const s of ['a', 'v', 'b']) L.slots[s] = null; return g; };

test('첫 1분에서 놀이로 넘어가는 사이에 손을 대도 줄에 글자 아홉이 다 걸린다', async () => {
  const lost = {}, hands = { 가만히: () => {}, 'ㅂ을 톡': (g) => g.letters.send('ㅂ'), '받침을 뗀다': (g) => g.letters.slots.b && g.take('b'), '틀을 톡': (g) => g.play.tap() };
  for (const [name, hand] of Object.entries(hands)) {
    const g = await bare(), L = g.letters; [...'ㅂㄹㅁㄴㅜ'].forEach((ch, i) => L.add(ch, { order: i })); for (const [s, ch] of [['a', 'ㄱ'], ['v', 'ㅗ'], ['b', 'ㅇ']]) L.put(ch, s); g.stage.thing.show('ball'); g.stage.thing.grow.jump(1);
    g.play.begin(g.view(), { fresh: false }); await g.run(0.4); hand(g); await g.run(12); const miss = [...'ㅂㅁㄴㄹㄱㅇㅜㅗㅏ'].filter((ch) => !L.list.some((l) => l.ch === ch && l.state === 'line')); if (miss.length) lost[name] = miss.join('');
  }
  assert.deepEqual(lost, {});
});

test('말이 덩이로 풀리는 사이에 다른 것을 눌러도 틀에 남은 글자를 말하는 덩이가 나온다', async () => {
  const bad = {}, hands = { '못 만든 말 고르기': (g) => g.play.take('논'), '만든 말 고르기': (g) => g.play.take('불'), '국밥집 문': (g) => g.play.dine(), '옆의 공 끌기': (g) => { const [x, y] = mid(g.play.side[0].box()); g.play.down(x, y, true); g.play.move(x, y + 0.3); g.play.up(); } };
  for (const [name, hand] of Object.entries(hands)) { const g = await alley({ saved: { shop: '1' } }), P = g.play; await g.make('달'); await g.run(0.2); await g.put('ㅅ', 'b'); await g.run(1.5, () => P.thing.word === null, 1 / 60); await g.run(0.05, null, 1 / 60); hand(g); await g.run(10); if (Object.values(g.letters.parts()).some(Boolean) && !P.thing.word && P.thing.set !== 'dung') bad[name] = P.thing.set; }
  assert.deepEqual(bad, {});
});

test('떠나는 손님에게 물건을 갖다 대도 손님은 마저 떠난다', async () => {
  const bad = {};
  for (const [word, cut] of [['굴', 0], ['불', 3], ['국', 2.4]]) {
    const g = await alley(), P = g.play, G = g.stage.guest; P.asks.enter(0); await g.run(6); await g.make('불'); await g.run(20, () => P.asks.done.length === 1); const T = P.fresh([0.72, -0.16, 0.78]); P.side.unshift(T); P.rest(T, word); T.hidden = false; await g.run(0.8);
    P.down(...mid(T.box()), true); P.move(G.x, G.y + 0.6); await g.run(0.1); P.move(G.x, G.y + 0.3); P.up(); if (cut) { await g.run(cut); await g.make('달'); } await g.run(18); if (!G.hidden) bad[word] = G.x.toFixed(2);
  }
  assert.deepEqual(bad, {});
});

test('물건을 끄는 동안 말이 바뀌면 손에서 빠져나와 제자리로 돌아온다', async () => {
  const bad = {}, err = [], catchIt = (e) => { err.push(e.message); }; process.prependListener('unhandledRejection', catchIt);
  for (const [word, ch, slot, to] of [['달', 'ㅅ', 'b', 'M'], ['발', 'ㄴ', 'a', 'M'], ['말', 'ㅇ', 'a', 'bag']]) {
    err.length = 0; const g = await alley(), P = g.play; await g.make(word); await g.run(9); const C = P.thing; C.x.jump(C.home[0]); C.y.jump(C.home[1]); const [x, y] = mid(C.box()), A = g.stage[to]; P.down(x, y, true); P.move(x, y + 0.1); await g.put(ch, slot); await g.run(0.45); P.move(A.x, A.y + 0.2); await g.run(0.3); P.up(); await g.run(7);
    const T = P.thing; if (err.length || (T.set && !T.hidden && Math.hypot(T.x.x - T.home[0], T.y.x - T.home[1]) > 0.1)) bad[`${word} ${ch}`] = [...err, T.x.x.toFixed(2)];
  }
  process.removeListener('unhandledRejection', catchIt); assert.deepEqual(bad, {});
});

test('밝은 글자를 톡 누르면 정말 말이 된다', () => {
  const bad = {}, cons = JAMO.filter((c) => !isVowel(c));
  for (const a of cons) for (const v of JAMO.filter(isVowel)) for (const b of [undefined, ...cons]) for (const [ch, k] of Object.entries(heatOf({ a, v, b }, new Set(JAMO)))) {
    if (k !== 2) continue; const L = createLetters({ view: layout(390, 844, 2), on: {}, known }); for (const [s, c] of [['a', a], ['v', v], ['b', b]]) if (c) L.put(c, s); const q = { a, v, b, [L.slotFor(L.add(ch))]: ch }, w = join(q.a, q.v, q.b ?? ''); if (!known(w)) bad[`${join(a, v, b ?? '')}에서 ${ch}`] = w;
  }
  assert.deepEqual(bad, {});
});

test('첫날 문을 돌리는 대목에서 글자를 떼어도 그 글자가 길을 보인다', async () => {
  for (const slot of ['a', 'v', 'b']) {
    const g = await bare(), L = g.letters, came = new Set(), beckon = L.beckon; L.locked = false; L.beckon = (ch) => { came.add(ch); return beckon(ch); }; const F = createFirst({ clock: g.clock, stage: g.stage, letters: L, sound: quiet, yard: g.yard }); g.menu.here = 'first'; g.first = F;
    F.run('bear'); await g.run(5); const { ch } = L.slots[slot]; L.goHome(L.slots[slot], 'tap'); F.change(L.word(), L.parts(), 'lifted'); await g.run(12, () => came.has(ch)); assert.ok(came.has(ch), ch);
  }
});

test('글자를 쥐고 고르는 동안에는 새 만남이 시작되지 않고, 놓으면 시작된다', async () => {
  const g = await alley(), { play: P, letters: L } = g, step = L.step; let hold = null; L.step = (dt) => { L.held = null; step(dt); L.held = hold; }; await g.make('감'); await g.run(0.6); hold = L.held = { ch: 'ㄴ', at: [0, 0] }; const n = P.log.length;
  await g.run(8); assert.equal(P.log.slice(n).filter((q) => q.meet || q.prank).length, 0); hold = L.held = null; assert.ok(await g.run(8, () => P.busy));
});

test('국과 밥이 처음 모이면 국밥이 되고, 문이 열리고, 몽글이 먹는다. 구경은 9초를 넘지 않는다', async () => {
  for (const [one, two] of [['국', '밥'], ['밥', '국']]) {
    const g = await alley(), { play: P } = g; await g.make(one); await g.run(14, () => !P.going); await g.run(1); const n = P.log.length, order = []; await g.make(two); const t0 = g.clock.t; assert.ok(await g.run(9, () => { if (P.shop.door && !order.includes('문')) order.push('문'); return !P.going; }), `${two} 뒤 ${(g.clock.t - t0).toFixed(1)}초`);
    const log = P.log.slice(n), meet = log.findIndex((q) => q.meet === '국밥'), eat = log.findIndex((q) => q.prank === '국'); assert.ok(meet >= 0 && eat > meet && P.shop.open && P.shop.door.open, JSON.stringify(log.map((q) => q.make ?? q.meet ?? q.prank))); assert.deepEqual(await g.faults(), []);
  }
});

/** 가게가 열렸는가, 몽글이 한 그릇을 먹었는가(문 앞에서든 안에서든), 국밥이 되는 것을 보았는가 */
const supper = (P) => ({ open: P.shop.open, fed: P.shop.fed, soup: P.log.some((q) => q.meet === '국밥') }), full = { open: true, fed: true, soup: true };
test('국과 밥을 다 만들면 언제 다음 글자를 놓아도, 누구에게 주었어도, 국밥이 되고 몽글이 한 그릇 먹는다', async () => {
  const bad = {}, see = (g, name) => async (want = full) => { const got = supper(g.play), left = await g.faults(); if (JSON.stringify(got) !== JSON.stringify(want) || left.length) bad[name] = [got, left]; };
  for (const [words, late] of [[['밥', '국', '달', '불'], 0.3], [['밥', '국', '달', '불'], 1.6], [['국', '밥', '발', '불'], 2.6], [['국', '밥', '달', '불'], 4.2], [['국', '밥', '감', '불'], 5.4]]) { const g = await alley(), P = g.play; for (const [i, w] of words.entries()) { await g.make(w); if (i === 1) await g.run(late); else await g.run(20, () => !P.going); } await see(g, `${words.join(' ')}, ${late}초 뒤에 다음 말`)(); }
  for (const foods of [['밥', '국', '감'], ['국', '감', '밥']]) { const g = await alley(), P = g.play; P.asks.k = ASKS.findIndex((q) => q.who === 'bito'); P.asks.enter(); await g.run(6); for (const w of foods) { await g.make(w); await g.run(24, () => !P.going); } assert.equal(P.asks.done.length, 1); await see(g, `비토에게 ${foods.join(' ')}`)(); }
  // 새 말을 더 만들지 않고 가만히 있어도 이어서 먹는다
  const g = await alley(), P = g.play; await g.make('밥'); await g.run(20, () => !P.going); await g.make('국'); await g.run(1.2); P.tap(); await g.run(14); await see(g, '먹기 전에 틀을 톡')();
  assert.deepEqual(bad, {});
});

test('문만 열리고 못 먹은 채 앱을 닫았다가 다시 열면, 말 하나를 만든 뒤에 들어가서 먹는다', async () => {
  const saved = { shop: '1', fed: '0', made: '["국","밥"]' }, g = await alley({ saved }), { play: P, stage: { M } } = g; assert.deepEqual([P.shop.open, P.shop.fed], [true, false]); await g.make('달'); assert.ok(await g.run(9, () => P.shop.inside)); assert.ok(await g.run(9, () => !P.shop.inside && !M.hidden)); assert.deepEqual([P.shop.fed, saved.fed], [true, '1']); await g.run(9, () => !P.going); assert.deepEqual(await g.faults(), []);
  const h = await alley({ saved: { shop: '1' } }); assert.equal(h.play.shop.fed, true);      // 앞 판에서 열어 둔 가게는 이미 먹은 것이다
});

test('옆의 물건을 몽글에게 안긴 뒤 말이 안 되는 틀을 톡 쳐도 물건이 제자리로 돌아온다', async () => {
  const bad = {}; for (const [w, at] of [['공', 0.5], ['감', 0.6], ['손', 0.9], ['곰', 0.9]]) {
    const g = await alley(), { play: P, letters: L, stage: { M } } = g; await g.make(w, 0.05); await g.run(1.2); g.take('b'); await g.run(1.2); await g.make('뭉', 0.1); await g.run(1.5); const T = P.side.find((o) => o.word === w), [x, y] = mid(T.box()); assert.ok(P.down(x, y, true)); P.move(x - 0.1, y); await g.run(0.15); P.move(M.x, 0.3); await g.run(0.3); P.up(); assert.ok(P.gags.busy, w); await g.run(at); P.tap(); const left = await g.faults(); if (left.length) bad[`${w} ${at}초`] = left;
  }
  assert.deepEqual(bad, {});
});

test('손님이 장난을 당하는 사이에 창 크기가 바뀌면 새 자리로 걸어간다', async () => {
  for (const w of ['북', '발', '논']) { const g = await alley(), P = g.play; P.asks.enter(); await g.run(6, () => P.asks.here); await g.make(w, 0.1); assert.ok(await g.run(6, () => P.gags.busy), w); await g.run(0.5); g.size(1440, 900); await g.run(12, () => !P.going); assert.deepEqual(await g.faults(), [], w); }
});

test('첫 손님은 국밥집이 열리고 말 둘을 더 만든 다음에 온다. 다른 길로 새는 사람에게는 말 다섯에서 온다', async () => {
  const g = await alley(), { play: P } = g, see = async (w) => { await g.make(w); await g.run(20, () => !P.going); await g.run(4, () => P.asks.on); return P.asks.on?.who ?? null; }; for (const w of ['밥', '발', '북']) assert.equal(await see(w), null, w); assert.equal(await see('국'), null); assert.ok(P.shop.open); assert.equal(await see('물'), null); assert.equal(await see('문'), 'noya');
  const h = await alley(), Q = h.play, came = []; for (const w of ['불', '물', '문', '곰', '공']) { await h.make(w); await h.run(20, () => !Q.going); await h.run(4, () => Q.asks.on); came.push(Q.asks.on?.who ?? null); } assert.deepEqual(came, [null, null, null, null, 'noya']);
});

test('떠올린 말은 그리로 가는 동안 걷히지 않고 다음에 놓을 자리를 가리킨다. 다른 길로 가면 걷힌다', async () => {
  const g = await alley(), { play: P, stage: { wish }, letters: L } = g, see = () => [P.aim, wish.k.to ? wish.word : null, wish.next]; P.take('밤'); await g.run(0.5); assert.deepEqual(see(), ['밤', '밤', 'a']); await g.put('ㅂ', 'a'); await g.run(0.5); assert.deepEqual(see(), ['밤', '밤', 'v']); await g.put('ㅏ', 'v'); await g.run(0.5); assert.deepEqual(see(), ['밤', '밤', 'b']); await g.put('ㅁ', 'b'); await g.run(0.5); assert.deepEqual([P.aim, wish.k.to, L.word()], [null, 0, '밤']);
  const h = await alley(), Q = h.play; Q.think('밥'); await h.put('ㅁ', 'a'); await h.run(0.5); assert.deepEqual([Q.aim, h.stage.wish.k.to], [null, 0]);
  // 다 찬 틀에서는 진짜 말을 거쳐 간다. 줄에서 가장 밝은 글자를 톡톡 누르기만 하면 밥에서 박, 북을 지나 국이 된다
  const k = await alley(), way = []; await k.make('밥'); await k.run(9); for (let i = 0; i < 3; i += 1) { k.play.think('국'); const [ch] = Object.entries(k.letters.hot).sort((a, b) => b[1] - a[1])[0]; k.letters.send(ch); await k.run(1.2); way.push(k.letters.word()); } assert.deepEqual(way, ['박', '북', '국']);
});

test('줄이 출렁여도 조금 전에 본 자리를 누르면 그 글자가 잡힌다', async () => {
  for (const [w, h] of [[1707, 930], [390, 844]]) {
    const g = await alley({ w, h }), L = g.letters, step = L.step, past = []; let n = 0, miss = 0, i = 0;
    L.step = (dt) => { step(dt); past.push(new Map(L.list.filter((l) => l.state === 'line' && l.born <= 0).map((l) => [l, [...l.at]]))); if (past.length > 5) past.shift(); const old = [...past[0]].filter(([l]) => l.state === 'line'), q = old[(i += 1) % old.length]; if (!q) return; n += 1; if (L.hit(...q[1], w < 700)?.letter?.ch !== q[0].ch) miss += 1; };
    for (const word of ['불', '물', '문', '감', '밤', '손', '돌', '밥']) { await g.make(word, 0.4); await g.run(1.2); } assert.ok(n > 300 && miss / n < 0.01, `${w}: ${miss}/${n}`);
  }
});

test('폴짝 뛰어 길을 보이는 글자는 조금 전에 본 자리를 눌러도 잡히고, 옆 글자를 잘못 집지 않는다', async () => {
  for (const [w, h] of [[1707, 930], [390, 844]]) {
    const g = await alley({ w, h }), L = g.letters; let n = 0, miss = 0, wrong = 0; await g.run(3);
    for (const ch of 'ㅂㅁㄴㄱㅏㅗ') {
      const l = L.list.find((q) => q.ch === ch && q.state === 'line'), past = []; if (!l) continue; assert.ok(L.beckon(ch));
      await g.run(1.4, () => { past.push([...l.at]); if (past.length > 9) past.shift(); n += 1; if (L.hit(...past[0], w < 700)?.letter !== l) miss += 1; for (const q of L.list) if (q !== l && q.state === 'line' && Math.hypot(q.at[0] - l.at[0], q.at[1] - l.at[1]) > 0.24 && L.hit(...q.at, w < 700)?.letter !== q) wrong += 1; return false; });
    }
    assert.ok(n > 150 && miss / n < 0.06, `${w}: ${miss}/${n}`); assert.equal(wrong, 0, `${w}: 옆 글자`);
  }
});

test('첫날 몽글이 문을 넘기려다 놓친다: 틀도 함께 돌다 제자리로 오고, 할 때마다 더 넘어가며, 말은 그대로다. 손을 대면 멎는다', async () => {
  const g = await bare(), L = g.letters, F = createFirst({ clock: g.clock, stage: g.stage, letters: L, sound: quiet, yard: g.yard }); L.locked = false; g.menu.here = 'first'; g.first = F; F.run('bear'); const far = [];
  for (let i = 0; i < 2; i += 1) { assert.ok(await g.run(9, () => L.hoop.show), `${i}`); let most = 0; await g.run(4, () => { most = Math.max(most, Math.abs(L.hoop.turn.x - L.hoop.base)); return !L.hoop.show; }); far.push(most); assert.equal(L.word(), '문'); await g.run(0.9); assert.ok(Math.abs(L.hoop.turn.x - L.hoop.base) < 0.12); }
  assert.ok(far[0] > 1.1 && far[1] > far[0] + 0.3, far.join()); assert.ok(await g.run(9, () => L.hoop.show?.t > 0.4)); const { x, y } = L.hoop, r = L.hoop.D * 0.5; L.down(x + r, y, true); await g.run(0.1); assert.ok(L.hoop.hold && !L.hoop.show); L.up(); await g.run(1.2); assert.equal(L.word(), '문');
});

test('만나는 중에 틀을 조금 까딱이면 그대로 두고, 크게 돌리면 하던 일을 멈추고 함께 구른다', async () => {
  const g = await alley(), { play: P, letters: L, stage: S } = g; await g.make('곰'); assert.ok(await g.run(12, () => P.busy)); P.roll(0.3); await g.run(0.1); assert.ok(P.busy && !S.M.roll); L.hoop.hold = { turn: () => 0, from: 0, moved: 0 };
  for (let a = 0.3; a < 3; a += 0.15) { L.hoop.turn.x = L.hoop.turn.to = a; P.roll(a); await g.run(0.034); } assert.ok(!P.busy && Math.abs(S.M.roll) > 2 && S.bag.roll > 2); L.hoop.hold = null; L.hoop.turn.to = 0; await g.run(4); assert.deepEqual(await g.faults(), []);
});

test('막 가방에 넣은 것은 곧바로 다시 나오지 않고, 가는 동안 손에 잡히지 않는다', async () => {
  const g = await alley(), { play: P, stage: S } = g; for (const w of LIST) P.made.add(w); P.shop.fed = true; await g.make('달'); await g.run(10, () => P.side.length && !P.going); const T = P.side[0], w = T.word; P.stash(T); await g.run(0.3); assert.ok(!P.side.includes(T) && !T.word && P.find(...mid(T.box()), 0)?.T !== T); await g.run(3); assert.ok(!S.things.includes(T) && P.bagged[0] === w);
});
