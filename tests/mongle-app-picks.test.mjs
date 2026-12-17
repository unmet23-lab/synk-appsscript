// SYNK HANGUL 365 — 엔진이 고르는 걸음의 차례 돌기(lib/picks.mjs, 기록 약속 개정안 5-4)
import test from 'node:test';
import assert from 'node:assert/strict';
import { walkPicks } from '../experiences/mongle-app/lib/picks.mjs';

const item = (w) => ({ itemKey: `k.${w}` });
const items = (s) => [...s].map(item);
const wordsOf = (list) => list.map((x) => x.itemKey.slice(2)).join('');

// 엔진 흉내: 받은 후보를 적고 script(후보 글, 몇 번째)가 준 낱말을 고른다. null이면 낼 것이 없다(none)
function engine(script) {
  const seen = [];
  return {
    seen,
    pick(c) {
      seen.push(wordsOf(c));
      const w = script(wordsOf(c), seen.length - 1);
      return w == null ? null : { item: c.find((x) => x.itemKey === `k.${w}`), engine: true };
    },
  };
}
// 엔진이 서지 않은 길: 늘 첫 후보를 낸다(lib/record.mjs pick의 engine: false)
function plain() {
  const seen = [];
  return { seen, pick(c) { seen.push(wordsOf(c)); return c.length ? { item: c[0], engine: false } : null; } };
}
// 답하는 사람 흉내: wrong에 적은 낱말은 그 횟수만큼 틀린다. log에는 [낱말, 맞힘, 다시 냄, 차례 뒤]를 적는다
function learner(wrong = {}) {
  const left = { ...wrong }, log = [];
  return {
    log,
    async meet(it, { again, extra }) {
      const w = it.itemKey.slice(2), bad = (left[w] ?? 0) > 0;
      if (bad) left[w] -= 1;
      log.push([w, !bad, again, extra]);
      return !bad;
    },
  };
}

test('엔진이 고른 판: 맞힌 것만 후보에서 빼고 놓친 것은 남긴다. 정해진 차례 뒤에는 놓친 것만 넘겨 두 차례까지 더 낸다', async () => {
  const plan = ['b', 'a', 'b', 'c', 'c', 'c'];
  const e = engine((_, n) => plan[n]), p = learner({ b: 1, c: 2 });
  const r = await walkPicks({ bags: [items('abcd')], order: [0, 0, 0, 0], pick: e.pick, meet: p.meet });
  assert.deepEqual(e.seen, ['abcd', 'abcd', 'bcd', 'cd', 'c', 'c']); // 놓친 b는 남고, 맞힌 a와 b만 빠진다. 차례 뒤에는 놓친 c만
  assert.deepEqual(p.log, [
    ['b', false, false, false], ['a', true, false, false], ['b', true, true, false], ['c', false, false, false],
    ['c', false, true, true], ['c', true, true, true],
  ]);
  assert.deepEqual(r, { shown: 6, ended: false });
});

test('엔진이 낼 것이 없다고 하면 그 자리에서 걸음을 끝낸다(정해진 차례 안에서도, 그 뒤에서도)', async () => {
  const p = learner();
  const r = await walkPicks({ bags: [items('abcd')], order: [0, 0, 0, 0], pick: engine((_, n) => (n < 2 ? 'abcd'[n] : null)).pick, meet: p.meet });
  assert.deepEqual(r, { shown: 2, ended: true });
  assert.deepEqual(p.log.map(([w]) => w), ['a', 'b']);
  const q = learner({ a: 1 });
  const s = await walkPicks({ bags: [items('ab')], order: [0, 0], pick: engine((_, n) => ['a', 'b'][n] ?? null).pick, meet: q.meet });
  assert.deepEqual(s, { shown: 2, ended: true }); // 놓친 a가 남았어도 엔진이 낼 것이 없다고 하면 다시 내지 않는다
});

test('엔진 없는 길: 낸 것은 모두 후보에서 빠져 놓친 낱말이 곧바로 되풀이되지 않고, 마지막 두 차례에 놓친 차례대로 한 번씩 나온다', async () => {
  const e = plain(), p = learner({ a: 1, c: 1 });
  const r = await walkPicks({ bags: [items('abcde')], order: [0, 0, 0, 0, 0], pick: e.pick, meet: p.meet });
  assert.deepEqual(p.log.map(([w]) => w).join(''), 'abcdeac');
  assert.deepEqual(e.seen, ['abcde', 'bcde', 'cde', 'de', 'e', 'ac', 'c']);
  assert.deepEqual(r, { shown: 7, ended: false });
  // 셋을 놓쳐도 다시 만나는 것은 앞의 둘이다. 다시 틀려도 한 번만 낸다
  const q = learner({ a: 2, b: 1, c: 1 }), s = await walkPicks({ bags: [items('abcd')], order: [0, 0, 0, 0], pick: plain().pick, meet: q.meet });
  assert.deepEqual(q.log.map(([w, ok]) => `${w}${ok ? '' : '!'}`).join(' '), 'a! b! c! d a! b');
  assert.equal(s.shown, 6);
});

test('바구니를 차례대로 번갈아 고르고, 고를 바구니가 비면 남은 바구니에서, 모두 비면 멈춘다', async () => {
  const e = plain(), p = learner();
  const r = await walkPicks({ bags: [items('fgh'), items('x')], order: [0, 1, 0, 1, 0, 1], pick: e.pick, meet: p.meet });
  assert.deepEqual(p.log.map(([w]) => w).join(''), 'fxgh');
  assert.deepEqual(r, { shown: 4, ended: false });
  const none = await walkPicks({ bags: [[], []], order: [0, 1], pick: plain().pick, meet: learner().meet });
  assert.deepEqual(none, { shown: 0, ended: false });
});

test('한 걸음이 내는 문항은 차례 수에 두 차례를 더한 수를 넘지 않는다(엔진이 무엇을 고르고 무엇을 틀리든)', async () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let run = 0; run < 400; run += 1) {
    const order = Array.from({ length: 1 + Math.floor(rand() * 8) }, () => Math.floor(rand() * 2));
    const bags = [items('abcdef').slice(0, Math.floor(rand() * 7)), items('uvwxyz').slice(0, Math.floor(rand() * 7))];
    const withEngine = rand() < 0.5;
    const pick = withEngine
      ? (c) => (rand() < 0.08 ? null : { item: c[Math.floor(rand() * c.length)], engine: true })
      : (c) => ({ item: c[0], engine: false });
    let shown = 0;
    const r = await walkPicks({ bags, order, pick, meet: async () => { shown += 1; return rand() < 0.5; } });
    assert.equal(r.shown, shown);
    assert.ok(shown <= order.length + 2, `${run}: ${shown} > ${order.length} + 2`);
  }
});

test('엔진이 놓친 문항을 거듭 고르면 후보가 차례보다 적어도 차례마다 하나씩 낸다 — 그래서 판 길이는 후보 수가 아니라 차례 수에 두 차례를 더해 센다', async () => {
  // 처음 보는 낱말 하나뿐인 아침 길(차례 다섯)에서 손님이 늘 틀리면 일곱 번 만난다
  const e = engine((c) => c[0]), who = learner({ a: 99 });
  const r = await walkPicks({ bags: [items('a'), []], order: [0, 1, 0, 1, 0], pick: e.pick, meet: who.meet });
  assert.deepEqual(r, { shown: 7, ended: false });
  assert.deepEqual(who.log.map(([w, , , extra]) => `${w}${extra ? '+' : ''}`), ['a', 'a', 'a', 'a', 'a', 'a+', 'a+']);
});
