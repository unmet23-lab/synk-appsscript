// 짝은 없어도 진짜 있는 말이 제 모습으로 서는지, 셈하는 말이 눈앞의 물건을 세는지, 없어진 것이 까닭 있게 돌아오는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alley } from './alley.mjs';
import { LIST, REAL, SCENES, known } from '../app/words.mjs';

const pics = (T, k = 'n') => T.deco.filter((d) => d.kind.startsWith(k)).map((d) => d.set);

test('제 그림이 있는 말은 덩이가 그 모습으로 펴지고, 글자를 바꾸면 도로 덩이가 된다', async () => {
  for (const [w, [set, size, mid]] of Object.entries(SCENES)) {
    const g = await alley(), P = g.play; assert.ok(REAL[w] && !known(w), `${w}은 진짜 말이면서 짝을 만나는 말이 아니어야 한다`); assert.ok(g.art.sets[set]?.n && g.art.sets[`${set}_in`]?.n === 7, `${w}의 그림`); assert.ok(size > 0.5 && mid.length === 2);
    await g.make(w); assert.ok(await g.run(6, () => P.thing.pic === w && P.thing.set === set), `${w}이 제 모습으로 서지 않는다`); await g.run(9, () => !P.going); assert.deepEqual(await g.faults(), [], w); assert.equal(P.thing.pic, w);
    g.letters.send(g.letters.parts().v === 'ㅏ' ? 'ㅜ' : 'ㅏ'); await g.run(3); if (!known(g.letters.word()) && !SCENES[g.letters.word()]) assert.equal(P.thing.set, 'dung', `${w} 다음이 덩이가 아니다`); assert.equal(P.thing.pic === w, false); assert.deepEqual(await g.faults(), [], `${w}에서 바꾼 뒤`);
  }
});

test('셈하는 말은 눈앞의 물건을 그 수만큼 세고, 반은 그것을 둘로 가른다', async () => {
  for (const [w, n] of [['둘', 2], ['삼', 3], ['사', 4], ['수', 5], ['구', 9]]) { const g = await alley(), P = g.play; await g.make('곰'); await g.run(5); await g.make(w); assert.ok(await g.run(9, () => pics(P.thing).length === n), `${w}: ${pics(P.thing).length}`); await g.run(3, () => !P.going); const all = pics(P.thing); assert.equal(all.length, n, w); assert.equal(new Set(all).size, 1, `${w}은 한 가지를 센다`); }
  const g = await alley(), P = g.play; await g.make('밤'); await g.run(1); for (const T of [...P.side]) P.drop(T); await g.make('반'); await g.run(9, () => pics(P.thing, 'half').length === 2); assert.deepEqual(P.thing.deco.filter((d) => d.half).map((d) => [d.set, d.half]), [['i_bam', -1], ['i_bam', 1]]);
});

test('말이 안 되는 글자의 덩이는 바로 앞에 만든 것을 이고 있고, 말이 되면 내려놓는다', async () => {
  const g = await alley(), P = g.play, L = g.letters; await g.make('곰'); await g.run(6); for (const [ch, w] of [['ㅜ', '굼'], ['ㄷ', null]]) { await g.put(ch, w ? 'v' : 'a'); await g.run(3); if (w) assert.equal(L.word(), w); assert.ok(!known(L.word())); assert.deepEqual(pics(P.thing, 'load'), ['i_bear'], L.word()); } await g.make('불'); await g.run(3); assert.deepEqual(pics(P.thing, 'load'), []); assert.equal(P.thing.load, null); assert.deepEqual(await g.faults(), []);
});

test('먹혀 없어진 것은 틀에 있는 말일 때만 다시 돋고, 옆의 것은 가방으로 간다', async () => {
  const g = await alley(), P = g.play, M = g.stage.M; await g.make('감'); await g.run(9, () => !P.going); await g.run(1); P.follow?.(0); const C = P.thing; assert.equal(C.word, '감'); let gone = false, back = 0; P.prank(C, M); await g.run(9, () => { if (C.hidden) gone = true; if (gone && !C.hidden) back += 1; return back > 0; }); assert.ok(gone && back, '감이 먹혔다가 다시 돋는다'); assert.equal(P.thing.word, '감');
  const T = P.side[0] ?? null; if (T) { const w = T.word; P.acts.K.back(T); assert.ok(P.bagged.includes(w)); assert.ok(!P.side.includes(T)); } await g.run(4); assert.deepEqual(await g.faults(), []);
});

test('한 번 만난 짝과는 그 말이 서 있는 동안 다시 만나지 않는다', async () => {
  for (const w of ['밤', '곰', '물']) {
    const g = await alley(), P = g.play; for (const o of LIST) P.made.add(o); await g.make(w); await g.run(20, () => !P.going); for (let i = 0; i < 3; i += 1) { P.tap(); await g.run(24, () => !P.going); }
    const met = P.log.filter((q) => q.meet).map((q) => q.meet); assert.ok(met.length > 1, `${w}: ${met}`); assert.equal(new Set(met).size, met.length, `${w}: ${met}`);
  }
});

test('물은 제자리에서 물줄기를 쏘고, 쏜 뒤에도 그대로 서 있다', async () => {
  const g = await alley(), P = g.play, M = g.stage.M; await g.make('물'); await g.run(14, () => !P.going); await g.run(1); const C = P.thing, [l, r, b, t] = C.box(); let far = null, lost = false;
  assert.ok(P.down((l + r) / 2, (b + t) / 2, true)); P.move((l + r) / 2 - 0.3, 0.5); await g.run(0.3); P.move(M.x, M.y + 0.35); await g.run(0.3); P.up(); assert.equal(C.word, '물');      // 끌어다 주어도 제자리로 돌아가서 쏜다
  await g.run(0.1); assert.ok(P.gags.busy); await g.run(9, () => { lost ||= C.hidden; if (M.tint && far === null) far = Math.hypot(C.x.x - C.home[0], C.y.x - C.home[1]); return !P.gags.busy; }); assert.ok(far !== null, '몽글이 젖지 않았다'); assert.ok(far < 0.05, `물이 ${far?.toFixed(2)} 떨어진 데서 쏜다`); assert.ok(!lost, '물이 사라졌다'); await g.run(1); assert.ok(C.grow.x > 0.8); assert.deepEqual(await g.faults(), []);
});

test('한창 노는 몸짓을 끊어도 덩이와 몽글이 제 크기와 제 몸매로 돌아온다', async () => {
  const bad = {}, T = (g) => g.play.thing, M = (g) => g.stage.M, hands = { '틀을 톡': (g) => g.play.tap(), '국밥집 문': (g) => g.play.dine(), '받침 바꾸기': (g) => g.put('ㅇ', 'b') };
  const mid = { 안: (g) => T(g).size.x < 0.3, 속: (g) => T(g).size.x < 0.3, 목: (g) => T(g).grow.x > 1.45, 볼: (g) => T(g).fat.x > 1.8, 숨: (g) => T(g).grow.x > 1.2, 담: (g) => M(g).y > 0.3, 복: (g) => M(g).lean < -0.25, 솔: (g) => M(g).deco.length > 9 };
  for (const [w, ready] of Object.entries(mid)) for (const [name, hand] of Object.entries(hands)) { const g = await alley({ saved: { shop: '1' } }); await g.make('곰'); await g.run(0.6); await g.make(w, 0.15); assert.ok(await g.run(9, () => ready(g)), `${w}: 몸짓이 시작되지 않았다`); hand(g); const left = await g.faults(); if (left.length) bad[`${w}, ${name}`] = left; }
  assert.deepEqual(bad, {});
});

test('높이 솟았다가 끊긴 몽글은 뚝 떨어지지 않고 내려앉는다', async () => {
  const g = await alley(), { M } = g.stage; await g.make('담'); assert.ok(await g.run(9, () => M.y > 0.42)); g.play.take('논'); let was = M.y, most = 0; await g.run(1.2, () => { most = Math.max(most, was - M.y); was = M.y; return false; }, 1 / 60); assert.ok(most < 0.13, `한 걸음에 ${most.toFixed(2)}`); assert.ok(M.y < 0.05);
});
