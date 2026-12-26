// 노는 자리를 화면 없이 진짜로 돌린다: 어떤 둘이 만나도 끝까지 벌어지고, 아무 때나 끊어도 흔적이 남지 않는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alley, dice } from './alley.mjs';
import { LIST } from '../app/words.mjs';

const pairs = LIST.flatMap((a, i) => LIST.slice(i).map((b) => [a, b]));

test('어떤 둘이 만나도 끝까지 벌어지고, 바쁜 채로 멈추지 않는다', async () => {
  const g = await alley(), stuck = [];
  for (const [a, b] of pairs) { g.play.try(a, b); await g.run(0.1); if (!(await g.run(16, () => !g.play.busy))) stuck.push(`${a}${b}`); }
  assert.deepEqual(stuck, []);
});

test('둘이 만나는 도중에 다른 말을 만들어도 몸과 물건이 제자리와 제 크기로 돌아온다', async () => {
  const rnd = dice(1225), left = {}; let g = await alley();
  for (let n = 0; n < 90; n += 1) {
    if (n % 30 === 29) g = await alley({ w: n % 60 === 29 ? 1440 : 390, h: n % 60 === 29 ? 900 : 844 });
    const [a, b] = pairs[Math.floor(rnd() * pairs.length)], late = 0.2 + rnd() * 3.2, one = LIST[Math.floor(rnd() * LIST.length)], next = one === g.letters.word() ? (one === '달' ? '불' : '달') : one;
    g.play.try(a, b); await g.run(late); await g.make(next); const bad = await g.faults(); if (bad.length) { left[`${a}+${b} ${late.toFixed(2)}초 뒤 ${next}`] = bad; g = await alley(); }
  }
  assert.deepEqual(left, {});
});
