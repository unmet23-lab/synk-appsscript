// 사람 손이 할 법한 일을 화면 없이 해 본다: 장난과 부탁을 도중에 끊기, 같은 글자를 떼고 놓기, 뒤집히는 틀 쥐기, 창 크기 바꾸기, 받는 동안 누르기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alley, dice } from './alley.mjs';
import { LIST } from '../app/words.mjs';
import { ASKS } from '../app/cast.mjs';
import { sizeOf } from '../app/letters.mjs';

test('친구에게 거는 장난도, 덩이의 몸짓도 도중에 끊으면 흔적이 남지 않는다', async () => {
  const rnd = dice(365), left = {}; let g = await alley();
  for (const w of [...LIST, ...LIST, ...'몸반나숨안속만사수날강곡답복박담솔묵낫녹각궁곳둘삼오구목볼골맛가']) {
    await g.make(w); await g.run(0.3 + rnd() * 4.5); const next = LIST[Math.floor(rnd() * LIST.length)]; await g.make(next === w ? '달' : next); const bad = await g.faults(); if (bad.length) { left[`${w} 다음 ${next}`] = bad; g = await alley(); }
  }
  assert.deepEqual(left, {});
});

test('고맙다는 말까지 들은 부탁은 곧바로 다음 글자를 놓아도 들어준 것이고, 손님은 돌아간다', async () => {
  const left = {};
  for (const [k, Q] of ASKS.entries()) { if (Q.who === 'bito') continue; for (const late of [0.4, 1.4, 2.6]) {
    const g = await alley(); g.play.asks.k = k; g.play.asks.enter(); await g.run(6); await g.make(Q.want[0]); await g.run(14, () => g.play.log.some((l) => l.ok)); await g.run(late); await g.make('무'); const bad = await g.faults(); if (!g.play.asks.done.includes(Q.who)) bad.push('들어준 것으로 남지 않았다'); if (bad.length) left[`${Q.who} ${late}`] = bad;
  } }
  assert.deepEqual(left, {});
});

test('같은 글자를 떼고 놓기를 되풀이해도 줄에는 늘 하나가 걸려 있다', async () => {
  const bad = [];
  for (const ch of 'ㅂㅁㄴㄱㅇㅅㄷ') for (const late of [0.02, 0.12, 0.3, 0.6]) {
    const g = await alley(), n = () => g.letters.list.filter((l) => l.ch === ch && l.state === 'line').length; await g.put(ch, 'a'); await g.run(0.5); g.take('a'); await g.run(late, null, 1 / 60); g.letters.send(ch); await g.run(2.5); if (n() !== 1) bad.push(`${ch} ${late}초: ${n()}개`);
  }
  assert.deepEqual(bad, []);
});

test('틀이 뒤집히는 동안 글자를 놓거나 떼거나 틀을 쥐어도 놀이가 이어진다', async () => {
  for (const act of [(L) => L.send('ㅂ'), (L) => L.send('ㅏ'), (L) => L.goHome(L.slots.a, 'tap'), (L) => { L.down(L.hoop.x + L.hoop.D * 0.55, L.hoop.y, true); }]) for (const late of [0.03, 0.1, 0.16, 0.24]) {
    const g = await alley(), L = g.letters; await g.make('문'); await g.run(2); assert.ok(L.spinNow()); await g.run(late, null, 1 / 60); act(L); await g.run(0.4); L.up(); await g.run(5); assert.ok(Math.cos(L.hoop.turn.x) > 0.99, `틀이 기운 채다 ${late}`); assert.equal(L.hoop.flip, null);
  }
});

test('앉은 글자는 누르면 말을 다시 부르고, 끌어야 빠진다. 들썩이며 떼어 달라는 글자만 톡 눌러도 빠진다', async () => {
  for (const slot of ['a', 'v', 'b']) {
    const g = await alley(), L = g.letters, P = g.play; await g.make('곰'); await g.run(6); const n = P.log.length, l = () => L.slots[slot], press = (dx = 0, dy = 0) => { const [x, y] = l().at; assert.ok(L.down(x, y, true)); if (dx || dy) L.move(x + dx, y + dy); L.up(); };
    press(); await g.run(0.2); assert.equal(L.word(), '곰', `${slot}을 눌렀을 뿐인데 빠졌다`); assert.ok(P.log.slice(n).some((q) => q.call === '곰'), `${slot}을 눌러도 말을 다시 부르지 않는다`);
    press(0.004, 0.004); await g.run(0.2); assert.equal(L.word(), '곰', '손이 조금 떨려도 빠지지 않는다'); press(0.5, 0.9); await g.run(1.2); assert.equal(L.parts()[slot] ?? null, null, `${slot}을 끌어도 안 빠진다`); assert.deepEqual(await g.faults(), []);
  }
  const g = await alley(), L = g.letters; await g.make('곰'); await g.run(6); L.loose = 'b'; const [x, y] = L.slots.b.at; L.down(x, y, true); L.up(); await g.run(0.3); assert.equal(L.word(), '고'); assert.deepEqual(await g.faults(), []);
});

test('ㄹ은 톡 누르면 받침 자리에만 앉는다', async () => {
  for (const [word, away] of [['국', 'a'], ['밤', 'a'], ['문', 'a'], ['국', null], ['무', null], [null, null]]) {
    const g = await alley(), L = g.letters; if (word) await g.make(word); if (away) { g.take(away); await g.run(1); }
    const l = L.list.find((q) => q.ch === 'ㄹ' && q.state === 'line'); L.down(l.at[0], l.at[1], true); L.up(); await g.run(1); assert.equal(['a', 'b'].filter((s) => L.slots[s]?.ch === 'ㄹ').join(), 'b', `${word} ${away}`);
  }
});

test('창이 넓거나 네모나도 줄에 걸린 글자가 다 보이고, 사이가 고르다', async () => {
  const cut = [], rough = [];
  for (const [w, h] of [[320, 568], [390, 844], [600, 960], [768, 954], [820, 1180], [884, 1000], [900, 900], [960, 945], [1024, 1366], [1000, 900]]) {
    const g = await alley({ w, h }), v = g.view(), floor = v.top - v.h; await g.run(1.5); for (const l of g.letters.list) { const tall = sizeOf(l.ch)[1] * v.hoop.D * v.scale, seen = Math.min(1, (l.at[1] + tall / 2 - floor) / tall); if (seen < 0.9) cut.push(`${w}×${h} ${l.ch} ${Math.round(seen * 100)}%`); }
    await g.make('곰'); await g.run(2.5); for (const i of g.letters.lines.keys()) { const on = g.letters.list.filter((l) => l.line === i && l.state === 'line').sort((a, b) => a.at[0] - b.at[0]), wide = (l) => sizeOf(l.ch)[0] * v.hoop.D * v.scale / 2, gaps = on.slice(1).map((l, k) => l.at[0] - on[k].at[0] - wide(l) - wide(on[k])); if (Math.max(...gaps) - Math.min(...gaps) > 0.05) rough.push(`${w}×${h} ${on.map((l) => l.ch).join('')} ${gaps.map((q) => q.toFixed(2))}`); }
  }
  assert.deepEqual(cut, []); assert.deepEqual(rough, []);
});

test('부탁을 기다리다 창을 돌려도 손님이 화면 안에 선다', async () => {
  for (const [from, to] of [[[844, 390], [390, 844]], [[1280, 720], [390, 844]], [[390, 844], [844, 390]]]) { const g = await alley({ w: from[0], h: from[1] }); g.play.asks.enter(); await g.run(6); g.size(...to); await g.run(4); const v = g.view(), x = g.stage.guest.x; assert.ok(x > v.left && x < v.left + v.w - 0.1, `${from}에서 ${to}: ${x.toFixed(2)}`); }
});

test('문장 장면을 받는 동안 누르거나 나갔다 들어와도 넘어지지 않고, 떠나면 깨끗하다', async () => {
  for (const name of ['particle', 'tail']) {
    const g = await alley(), S = g[name], before = g.stage.things.length, wait = []; g.play.off = true; g.menu.here = name; g.art.sheet = () => new Promise((ok) => { wait.push(ok); });
    const first = S.enter(g.view()); for (const at of [[0, 0], [0.05, 0.05], [0.2, -0.9]]) { assert.equal(S.down(...at, true), false); S.move(0.1, 0.1); S.up(); } S.key('Space'); S.place(g.view()); S.down(0, -0.8, true); S.up(); S.leave(); const second = S.enter(g.view());
    for (let i = 0; i < 40; i += 1) { wait.splice(0).forEach((ok) => ok({})); await g.run(0.05); } await Promise.race([Promise.all([first, second]), g.run(2)]); if (name === 'tail') assert.equal(g.stage.things.filter((T) => T.word === '그릇').length, 5); await g.run(3); S.leave(); await g.run(0.5); assert.deepEqual(g.stage.things.filter((T) => ['그릇', '돌'].includes(T.word)).length, 0); assert.ok(g.stage.things.length <= before, `${name}: 물건이 ${before}에서 ${g.stage.things.length}`);
  }
});

test('조각이 자리를 바꾸는 시범을 보이는 동안에도, 조금 전에 본 자리를 누르면 그 조각이 잡힌다', async () => {
  for (const [w, h] of [[390, 844], [1707, 930]]) {
    const g = await alley({ w, h }), S = g.particle, B = S.B; g.play.off = true; g.menu.here = 'particle'; const come = S.enter(g.view()); await Promise.race([come, g.run(14)]); await g.run(6); const [a, b] = B.row.filter((t) => t.kind === 'p'), rest = B.all().map((t) => [t, t.x.x, t.y.x]), miss = [];
    for (const now of [0.15, 0.35, 0.55, 0.8]) { B.tease(a, b); await g.run(now); assert.ok(Math.abs(a.x.x - rest.find(([t]) => t === a)[1]) > 0.005, '시범을 보이지 않았다'); for (const [t, x, y] of rest) if (B.hit(x, y, w < 700) !== t) miss.push(`${w}×${h} ${now}초 ${t.word}`); await g.run(1.6); }
    assert.deepEqual(miss, []); B.tease(a, b); await g.run(0.45); const [, x, y] = rest.find(([t]) => t === a), [, x2, y2] = rest.find(([t]) => t === b), roles = () => B.row.filter((t) => t.kind === 'p').map((t) => t.role).join(''), was = roles(); assert.equal(S.down(x, y, w < 700), true); for (let i = 1; i <= 10; i += 1) { S.move(x + (x2 - x) * i / 10, y + (y2 - y) * i / 10); await g.run(0.03); } await g.run(0.1); S.up(); assert.notEqual(roles(), was, '끌어다 놓았는데 바뀌지 않았다');
  }
});

test('저장해 둔 것이 망가져 있어도 골목이 열린다', async () => {
  for (const q of ['null', '{}', '3', '"불"', '[1,null,"불"]', '깨진 글']) { const g = await alley({ saved: { made: q, seen: q } }); assert.ok(g.play.have.size >= 9); }
});
