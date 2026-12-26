// 하던 일이 다음 손짓, 화면 돌리기, 자리 옮기기에 끊겨도 만든 말의 값과 그림과 식사가 끝까지 이어지는지. 화면 없이 돈다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirst } from '../app/story.mjs';
import { GLYPH } from '../app/letters.mjs';
import { drawTable } from '../app/table.mjs';
import { WORDS } from '../app/words.mjs';
import { alley } from './alley.mjs';
import { wordSeat } from '../app/layout.mjs';

const near = (a, b, e = 0.04) => Math.abs(a - b) < e;

test('새 말이 펴지는 중에 다음 글자를 놓아도 간판이 켜지고 새 낱자가 들어온다', async () => {
  for (const [first, second, next] of [['밥', '국', '북'], ['국', '밥', '밤']]) {
    const g = await alley({ saved: { made: JSON.stringify([first]) } }); await g.make(second); await g.make(next); await g.run(18); assert.equal(g.letters.word(), next); assert.equal(g.stage.signs[second].to, 1, `${second} 간판`); assert.ok(g.play.shop.open, `${second} 다음 ${next}`);
  }
  for (const [words, word, ch] of [['감발밤', '방', 'ㅅ'], ['감발밥방밤굴산', '말', 'ㄷ']]) {
    const g = await alley({ saved: { made: JSON.stringify([...words]) }, all: false, w: 1440, h: 900 }); await g.make(word); g.play.sign('공'); await g.run(10); assert.ok(g.letters.list.some((l) => l.ch === ch && l.state === 'line'), `${word} 다음에 ${ch}이 안 들어왔다`);
  }
});

test('말을 바꾼 직후에 간판을 눌러도 앞 그림의 첫 장이 남지 않고 새 물건이 선다', async () => {
  for (const [before, after] of [['말', '달'], ['감', '곰'], ['북', '국'], ['말', '물']]) {
    const g = await alley({ w: 1440, h: 900 }), P = g.play; await g.make(before); await g.run(1.1); await g.make(after, 0.06); assert.ok(await g.run(1, () => g.letters.word() === after)); await g.run(0.06); P.sign('공'); await g.run(10);
    assert.ok(P.thing.set && !P.thing.hidden && P.thing.set !== `${WORDS[before].set}_in`, `${before}에서 ${after}: ${P.thing.set} ${P.thing.i}`);
  }
});

test('국밥은 글자를 쥔 동안 기다리고, 창 크기가 바뀌어도 두 그릇이 만난 뒤에 먹고, 한 번 삼켰으면 또 먹지 않는다', async () => {
  { const g = await alley({ saved: { made: '["밥"]' } }), { play: P, letters: L } = g, met = () => P.log.some((q) => q.meet === '국밥'); await g.make('국'); assert.ok(await g.run(8, () => P.side.some((T) => T.word === '밥' && T.path)));
    const l = L.list.find((q) => q.state === 'line' && q.ch === 'ㅁ'); L.down(...l.at, true); assert.equal(L.held?.ch, 'ㅁ'); await g.run(2); assert.ok(!met(), 'ㅁ을 쥐고 있는데 국밥이 되었다'); L.up(); assert.ok(await g.run(8, met)); }
  { const g = await alley({ saved: { made: '["국","밥"]' } }), P = g.play; await g.make('감'); assert.ok(await g.run(8, () => ['국', '밥'].every((w) => P.side.some((T) => T.word === w)))); g.size(390, 780); await g.run(18);
    assert.deepEqual(P.log.flatMap((q) => (q.meet === '국밥' ? ['국밥'] : q.prank === '국' ? ['먹기'] : [])), ['국밥', '먹기']); assert.ok(P.shop.fed); assert.ok(P.side.length <= 1); }
  { const g = await alley({ saved: { made: '["밥"]' } }), P = g.play; await g.make('국'); assert.ok(await g.run(12, () => P.shop.open && g.stage.M.meals === 1)); await g.make('북'); let inside = false; await g.run(14, () => { inside ||= P.shop.inside; return false; }); assert.ok(!inside, '다 먹고도 또 먹으러 들어갔다'); assert.ok(P.shop.fed); }
});

test('문만 열리고 못 먹은 채 다시 오면 가만히 있어도 먹으러 간다. 먹었거나 재료가 모자라면 가지 않는다', async () => {
  for (const [words, shop, fed, want] of [['밥국감', '1', '0', true], ['국밥', '1', '1', false], ['국', undefined, undefined, false]]) {
    const saved = { made: JSON.stringify([...words]), shop, fed }, g = await alley({ saved }), P = g.play; P.leave(); P.begin(g.view(), { fresh: true }); let ate = false; await g.run(16, () => { ate ||= P.shop.inside; return false; }); assert.equal(ate && saved.fed === '1', want, words);
  }
});

test('문장판에서 돌아오면 간판은 만든 말만 켜져 있고 국밥집은 닫혀 있다', async () => {
  for (const scene of ['particle', 'tail']) {
    const saved = {}, g = await alley({ saved }), P = g.play; P.leave(); g.menu.here = scene; g.letters.locked = true; g[scene].enter(g.view()); await g.run(6); g[scene].leave(); g.menu.here = 'play'; P.begin(g.view(), { fresh: true }); await g.run(4); await g.make('감'); await g.run(12);
    assert.deepEqual([P.shop.open, g.stage.signs.국.to, g.stage.signs.밥.to, saved.shop], [false, 0, 0, undefined], scene);
  }
});

test('달이 둘로 접히는 동안 틀을 톡 쳐도 이고 있던 달을 센다', async () => {
  const g = await alley(), P = g.play; await g.make('달'); await g.run(7); await g.put('ㅜ', 'v'); assert.ok(await g.run(2, () => g.letters.word() === '둘')); P.tap(); await g.run(6); assert.deepEqual(P.thing.deco.filter((d) => /^n\d+$/.test(d.kind)).map((d) => d.set), ['i_dal', 'i_dal']);
});

test('숨과 볼은 몸짓이 끝나면 목처럼 홀소리에 맞는 키와 폭으로 서고, 안과 속은 화면을 돌려도 가운데로 돌아온다', async () => {
  const body = async (w) => { const g = await alley(), T = g.play.thing; await g.make(w); await g.run(9); return [T.grow.x, T.fat.x].map((v) => v.toFixed(2)).join(); };
  assert.equal(await body('볼'), await body('목')); { const g = await alley(), T = g.play.thing; await g.make('숨'); const was = [T.grow.to, T.fat.to]; await g.run(9); assert.ok(near(T.grow.x, was[0]) && near(T.fat.x, was[1]), `숨: ${T.grow.x} ${T.fat.x}`); }
  for (const w of ['안', '속']) { const g = await alley(), T = g.play.thing; await g.make(w); assert.ok(await g.run(6, () => T.hidden)); assert.ok(await g.run(3, () => !T.hidden && T.path)); g.size(1440, 900); await g.run(6); assert.ok(near(T.x.x, T.home[0]) && near(T.size.x, T.home[2]), `${w}: ${T.x.x} ${T.size.x}`); }
});

test('이미 만난 것을 가방에서 다시 꺼내면 인사만 하고 같은 문장을 되풀이하지 않는다', async () => {
  const g = await alley(), P = g.play; await g.make('달'); await g.run(9); const n = P.log.length; for (const w of ['불', '물', '불']) { P.take(w); await g.run(9); assert.equal(P.thing.word, '달'); } assert.deepEqual(P.log.slice(n).map((q) => q.meet).filter(Boolean), ['불달', '물달']); assert.equal(P.side[0]?.word, '불');
});

test('첫 불이 피어나는 동안 놀이로 옮기면 첫날의 다음 대목이 따라오지 않는다', async () => {
  const g = await alley({ all: false }), { stage, play, clock, yard, letters: L } = g; play.leave(); L.list.length = 0; L.spread(true); const F = createFirst({ clock, stage, letters: L, sound: { play() {}, loop() {}, say() {} }, yard }), change = play.change; g.menu.here = 'first'; g.first = F; play.change = F.change;
  F.run('fire'); await g.run(1); await g.make('불', 0.2); assert.ok(await g.run(1, () => F.at === 'fire-on')); F.leave(); play.change = change; g.menu.here = 'play'; play.begin(g.view(), { fresh: true }); await g.run(8); assert.deepEqual([play.side.find((T) => T.word === '공')?.set, L.list.filter((l) => l.state === 'line' && l.ch === 'ㅁ').length], ['ball', 1]);
});

test('노야가 화면을 벗어난 뒤에 국밥이 시작된다', async () => {
  for (const [w, h] of [[390, 844], [844, 390]]) { const g = await alley({ w, h, saved: { made: '["밥"]' } }), P = g.play, G = g.stage.guest; P.asks.enter(0); await g.run(9); await g.make('국'); assert.ok(await g.run(24, () => P.log.some((q) => q.meet === '국밥'))); const v = g.view(); assert.ok(G.hidden || G.x > v.left + v.w, `${w}×${h}: ${G.x}`); }
});

test('몽글이 떠올린 말로 이끄는 글자가 줄에서 가장 환하고, 귀띔하는 글자는 제 자리까지 다녀온다', async () => {
  const g = await alley(), { play: P, letters: L } = g; await g.make('밥'); await g.run(9); P.sign('국'); await g.run(2); assert.equal(g.stage.wish.word, '국'); assert.equal(L.want[0]?.ch, 'ㄱ'); const lit = {};
  drawTable({ dot() {}, rope() {}, sprite(view, set, frame, at, light, o) { const l = L.list.find((q) => q.state === 'line' && q.at[0] === at.x && q.at[1] === at.y && g.art.sets[`j_${GLYPH[q.ch]}`] === set); if (l) lit[l.ch] = o.tint[1] + (o.flash?.[1] ?? 0); } }, [], g.view(), g.art, L, g.stage, g.clock.t);
  assert.ok(Object.keys(lit).length >= 9); assert.ok(lit.ㄱ > 1.3 * Math.max(...Object.entries(lit).filter(([ch]) => ch !== 'ㄱ').map(([, k]) => k)), JSON.stringify(lit));
  const l = L.list.find((q) => q.ch === 'ㄱ' && q.state === 'line'), a = L.slots[L.want[0].slot].at; await g.run(1.5); L.beckon('ㄱ'); let best = 9; assert.ok(await g.run(2, () => { best = Math.min(best, Math.hypot(l.at[0] - a[0], l.at[1] - a[1])); return !(l.shy > 0); })); assert.ok(best < 0.10 * L.hoop.D, `틀에서 ${best.toFixed(3)}까지밖에 안 갔다`); assert.ok(Math.hypot(l.at[0] - l.rest[0], l.at[1] - l.rest[1]) < 0.06, '줄로 돌아오지 않았다');
});

test('집게는 ㅗ의 짧은 세로획을 가리지 않고, ㅂ과 ㄴ은 빈 가운데가 아니라 왼쪽 기둥을 문다. 글자 사이는 그대로다', async () => {
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    const g = await alley({ w, h }), L = g.letters; await g.run(3); for (const l of L.list.filter((q) => q.state === 'line')) { const { p } = L.hook(l), k = L.hoop.D * l.s.x, dx = (p[0] - l.at[0]) / k; if ('ㅗㅂㄴ'.includes(l.ch)) assert.ok(dx < -0.17 && dx > -0.31, `${l.ch}의 집게 ${dx.toFixed(2)}`); else assert.ok(Math.abs(dx) < 0.09, `${l.ch}의 집게 ${dx.toFixed(2)}`); assert.ok(near(l.at[0], L.lines[l.line].at(l.t.x)[0], 0.03), `${l.ch}이 옆으로 밀렸다`); }
  }
});

test('물고기가 곰을 삼키고 씹는 동안 꼬리가 화면 밖으로 나가지 않는다', async () => {
  const g = await alley({ w: 390, h: 844 }), S = g.particle, { B } = S; g.play.off = true; g.menu.here = 'particle'; const come = S.enter(g.view()); await Promise.race([come, g.run(14)]); await g.run(6); const [a, b] = B.row.filter((t) => t.kind === 'p'), [x, y, x2, y2] = [a.x.x, a.y.x, b.x.x, b.y.x];
  assert.ok(S.down(x, y, true)); for (let i = 1; i <= 10; i += 1) { S.move(x + (x2 - x) * i / 10, y + (y2 - y) * i / 10); await g.run(0.03); } await g.run(0.1); S.up(); const fish = S.things.find((T) => T.word === '물고기'), v = g.view(), right = v.left + v.w; let far = -9, open = false; await g.run(9, () => { if (fish.mouth > 0) { open = true; if (!fish.path) far = Math.max(far, fish.x.x + fish.ext()[1] * fish.size.x / fish.size.to - right); } return false; });
  assert.ok(open, '삼키지 않았다'); assert.ok(far < 0.02, `꼬리가 ${far.toFixed(2)}만큼 나갔다`);
});

test('곰은 노야와 몽글을 두 팔로 감싸 안고, 안는 중에 끊겨도 팔 없는 몸이나 허공의 팔이 남지 않는다', async () => {
  { const g = await alley(), P = g.play, all = new Set(); P.asks.enter(0); await g.run(9); await g.make('곰'); assert.ok(await g.run(12, () => { if (P.thing.over) all.add(P.thing.over.i); return P.asks.done.includes('noya'); })); assert.deepEqual([...all].sort(), [1, 2, 3]); await g.run(6); assert.deepEqual([P.thing.set, P.thing.over], ['bear', null]); }
  for (const cut of ['글자', '틀', '간판', '화면']) for (const at of [0.35, 0.6, 1.2]) {
    const g = await alley(), P = g.play; await g.make('곰'); await g.run(9, () => !P.going); const T = P.thing; P.prank(T, g.stage.M); assert.ok(await g.run(3, () => T.over)); await g.run(at); if (cut === '글자') await g.put('ㅁ', 'a'); else if (cut === '틀') P.tap(); else if (cut === '간판') P.sign('공'); else g.size(844, 390); await g.run(9);
    for (const q of g.stage.things) assert.ok(!q.over && q.set !== 'bear_hug', `${cut} ${at}초: ${q.word ?? '덩이'} ${q.set}`); assert.ok(near(g.stage.M.fat.x, 1, 0.1) && near(g.stage.M.flat.x, 1, 0.1), `${cut} ${at}초: 몽글 ${g.stage.M.fat.x} ${g.stage.M.flat.x}`);
  }
});

test('가방에 넣는 것은 작아지지 않고 제 크기로 뛰어 가방 입에서 빨려 들어간다. 여럿이면 하나씩 들어가고, 자리를 떠나면 아무것도 남지 않는다', async () => {
  const g = await alley(), { play: P, stage: S } = g; P.shop.fed = true; await g.make('곰'); await g.run(12, () => P.side.length && !P.going); const T = P.side[0], z = T.size.x, { bag } = S; let low = 9, sunk = 0, full = 0; P.stash(T);
  assert.ok(await g.run(2, () => { if (S.things.includes(T)) { low = Math.min(low, T.size.x); if (T.dip !== null) { sunk += 1; assert.ok(Math.abs(T.x.x - bag.x) < 0.02, `가방 밖에서 잘렸다: ${T.x.x}`); } } full = Math.max(full, bag.full.x); return !S.things.includes(T); })); await g.run(0.3, () => { full = Math.max(full, bag.full.x); }); assert.ok(low > z * 0.95 && sunk > 3 && full > 0.2, `가장 작을 때 ${low}/${z}, 잠긴 장 ${sunk}, 가방 ${full}`);
  const all = ['감', '돌', '말'].map((w, i) => { const q = P.fresh([0.7, -0.15, 0.7]); P.rest(q, w); q.x.jump(0.3 + i * 0.2); return q; }), ends = []; all.forEach((q) => P.stash(q)); await g.run(3, () => { for (const q of all) if (!S.things.includes(q) && !ends.some((e) => e[0] === q)) ends.push([q, g.clock.t]); return ends.length === 3; }); assert.equal(ends.length, 3); assert.ok(ends[1][1] - ends[0][1] > 0.05 && ends[2][1] - ends[1][1] > 0.05, ends.map((e) => e[1].toFixed(2)).join(' '));
  await g.run(1); const last = P.fresh([0.7, -0.15, 0.7]); P.rest(last, '감'); P.stash(last); await g.run(0.25); P.leave(); await g.run(2); assert.ok(!S.things.some((q) => q !== P.thing && q.set));
});

test('먹힌 것은 빈자리를 한 박자 보인 뒤에 글자에서 다시 돋고, 그 사이에는 다음 일이 시작되지 않는다', async () => {
  for (const w of ['감', '밥', '솜', '알']) {
    const g = await alley(), P = g.play; P.more(['ㅅ']); await g.run(1.5); await g.make(w); assert.equal(P.thing.word, w); await g.run(12, () => !P.going); const T = P.thing; P.prank(T, g.stage.M); assert.ok(await g.run(9, () => T.hidden), `${w}이 먹히지 않았다`); const t0 = g.clock.t; let early = false; assert.ok(await g.run(6, () => { early ||= T.hidden && (Boolean(P.busy) || !P.gags.busy); return !T.hidden; }), `${w}이 다시 돋지 않았다`);
    assert.ok(g.clock.t - t0 > 0.9, `${w}: 빈자리가 ${(g.clock.t - t0).toFixed(2)}초`); assert.ok(!early, `${w}: 빈자리인데 다음 일이 시작됐다`); await g.run(3); assert.ok(T.word !== w || (!T.hidden && T.grow.x > 0.8), w);
  }
});

test('부를 때마다 커지는 것에 몽글이 움찔 물러섰다가, 부르기를 멈추면 제자리로 돌아온다', async () => {
  const g = await alley(), P = g.play, M = g.stage.M; await g.make('곰'); await g.run(12, () => !P.going); await g.run(1); assert.ok(Math.abs(M.x + 0.615) < 0.01, `처음 ${M.x}`); let far = 0;
  for (let n = 0; n < 4; n += 1) { for (let i = 0; i < 2; i += 1) { P.tap(); await g.run(0.5, () => { far = Math.min(far, M.x); return false; }); } assert.ok(P.thing.big > 1.5, `${n}: ${P.thing.big}`); await g.run(9, () => !P.going); await g.run(1); }
  assert.ok(far < -0.63, `물러서지 않는다 ${far}`); assert.ok(Math.abs(M.x + 0.615) < 0.01, `밀려나 있다 ${M.x.toFixed(3)}`);
});

test('만날 문장은 말하기 전에 미리 받아 둔다: 노는 자리, 끌어다 댈 때, 가방에서 꺼낼 때, 국밥이 될 때, 조사를 바꿀 때', async () => {
  const early = ({ voice }) => { const said = voice.filter((q) => q.say); for (const q of said) { const r = voice.find((o) => o.ready === q.say); assert.ok(r && r.t <= q.t - 0.25, `「${q.say}」를 ${r ? (q.t - r.t).toFixed(2) : '한 번도'}초 앞서 받았다`); } return said.length; };
  const lane = async (words) => { const g = await alley({ saved: { made: JSON.stringify([...'불물문']) } }); for (const w of words) { await g.make(w); await g.run(14, () => !g.play.going && g.play.side.length); } return g; };
  assert.ok(early(await lane('공발밥국솜옷')) >= 4, '노는 자리의 문장이 모자란다');
  const d = await lane('공발'), [T] = d.play.side; assert.ok(d.play.thing.word === '발' && T?.word === '공'); d.voice.length = 0; d.play.down(T.x.x, T.y.x + 0.2); d.play.move(T.x.x - 0.2, 0.4); await d.run(0.2); assert.equal(d.voice.find((q) => q.ready)?.ready, '발로 공을 차요', '끌어 올린 물건의 짝을 받지 않았다'); d.play.up();
  const b = await alley({ saved: { made: JSON.stringify([...'불물문곰발소감']) } }); b.play.shop.fed = true; await b.make('공'); await b.run(14, () => !b.play.going && b.play.side.length); b.voice.length = 0; for (const w of '곰발소감') { const n = b.voice.length; b.play.take(w); await b.run(9, () => b.voice.slice(n).some((q) => q.say)); await b.run(2.5); } assert.ok(early(b) >= 3, '가방에서 꺼낸 것과 만난 문장이 모자란다'); await b.run(3); const m = b.voice.length; b.play.take(b.play.thing.word); await b.run(1); assert.ok(!b.voice.slice(m).some((q) => q.ready), '제자리에 선 것을 불렀는데 쓰지 않을 문장을 받았다');
  const f = await alley({ saved: { made: '["국","밥"]' } }); await f.run(24, () => f.play.shop.open); assert.ok(f.voice.some((q) => q.say === '국밥이 됐어요'), '다시 왔는데 국밥이 되지 않는다'); early(f);
  const h = await alley(), S = h.particle; h.play.off = true; h.menu.here = 'particle'; const come = S.enter(h.view()); await h.run(2, () => S.ready); assert.ok(h.voice.some((q) => q.ready === '곰을 물고기가 먹어요'), '손을 받기 시작했는데 맞바꿀 문장을 받지 않았다'); await Promise.race([come, h.run(14)]); await h.run(6); for (const [x, y] of [[1, 3], [0, 2]]) { S.B.swap(S.B.row[x], S.B.row[y]); await h.run(7); } assert.ok(early(h) >= 3, '조사 장면의 문장이 모자란다');
});

test('국밥집이 열리는 사이 다른 간판을 누르면 국밥 간판은 물러서고, 떠난 장면은 손을 늦게 떼어도 다시 말하지 않는다', async () => {
  for (const wait of [0.05, 0.3]) { const g = await alley({ saved: { made: '["국","밥","공"]' } }); assert.ok(await g.run(24, () => g.play.shop.door)); await g.run(wait); const n = g.voice.length; g.play.take('공'); await g.run(1.4); assert.deepEqual(g.voice.slice(n).filter((q) => q.word).map((q) => q.word), ['공']); assert.ok(g.play.shop.door.open, '문은 그래도 열린다'); }
  for (const [name, press] of [['tail', (g, S) => S.down(g.stage.guest.x, 0.35, true)], ['particle', (g, S) => { const t = S.B.row[0]; return S.down(t.x.x, t.y.x, true); }]]) { const g = await alley(), S = g[name]; g.play.leave(); g.menu.here = name; S.enter(g.view()); await g.run(8); assert.ok(press(g, S), `${name}에서 아무것도 쥐지 못했다`); await g.run(0.6); S.leave(); g.menu.here = 'play'; const n = g.voice.length; S.up(); await g.run(0.5); assert.deepEqual(g.voice.slice(n), []); assert.equal(S.B.held, null); }
});

test('넓은 화면에서 문장 조각을 바꿔 걸어도 줄이 튀어 자막을 덮거나 조각이 화면 밖으로 처지지 않는다', async () => {
  for (const [w, h] of [[844, 390], [1440, 900], [1707, 930]]) for (const name of ['particle', 'tail']) {
    const g = await alley({ w, h }), S = g[name], { B } = S, v = g.view(), half = (t) => { const f = g.art.sets[t.set].f[0]; return (f[7] - f[6] - 0.012) * t.k.x / 2; }, seat = wordSeat(v, h, true), ceiling = v.top - (seat.y + seat.tall * 0.55) / v.k, floor = v.top - v.h;      // 바꿔 건 순간의 자막은 뜻 한 줄이다
    g.play.leave(); g.menu.here = name; S.enter(v); await g.run(7); const t = name === 'tail' ? B.racks[0][0] : B.row[1]; assert.ok(B.down(t.x.x, t.y.x, false)); await g.run(0.08); B.up(); let high = 0, low = 0;
    await g.run(2.4, () => { high = Math.max(high, ...B.row.map((o) => o.y.x + half(o) - ceiling)); low = Math.max(low, ...B.racks[0].map((o) => floor - (o.y.x - half(o)))); return false; });
    assert.ok(high * v.k < 2 && low * v.k < 2, `${w}x${h} ${name}: 자막을 ${(high * v.k).toFixed(0)}px 덮고 화면 밖으로 ${(low * v.k).toFixed(0)}px 나간다`);
  }
});
