// 찍은 말의 몸짓 시험: node --test experiences/synk-level/press/moves.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { packUnit } from '../tools/pack-units.mjs';
import { actOf, cuesOf, longOf, MOVES, pose, rest, sceneOf } from './moves.mjs';

const WORDS = JSON.parse(fs.readFileSync(new URL('./acts.json', import.meta.url), 'utf8')), SOUNDS = JSON.parse(fs.readFileSync(new URL('./art/foley.json', import.meta.url), 'utf8'));
const units = ['u13', 'u14'].map((u) => packUnit(u).data), asked = units.flatMap((u) => [...(u.recall ?? []), ...(u.fill ?? []), ...u.days.flatMap((d) => d.drill ?? [])]).filter((q) => typeof q.ko === 'string' && q.ko.includes('[['));
const saidIn = (q) => /\[\[\s*(.*?)\s*\]\]/.exec(q.ko)?.[1] || (Array.isArray(q.options) ? q.options[q.answer] : q.accept[0]), plain = (q) => q.ko.replace(/\[\[.*?\]\]/, saidIn(q));
/** 글자 크기 30인 줄에 말을 앉힌다. pick은 몸짓할 글자의 처음과 수 */
function sceneFor(n, [from, many], perRow = 11) {
  const px = 30, all = Array.from({ length: n }, (_, i) => ({ x: 26 + (i % perRow) * 28, y: 60 + Math.floor(i / perRow) * 47, w: 27, px, row: Math.floor(i / perRow) })); return sceneOf(all, Array.from({ length: many }, (_, i) => from + i), { min: 6, max: 384 });
}
const SCENES = [[1, [0, 1]], [2, [0, 2]], [4, [0, 4]], [20, [0, 2]], [20, [9, 2]], [30, [13, 4]], [30, [24, 6]], [40, [16, 14]]];

test('몸짓마다 숫자가 온전하고, 글자가 멀리 달아나지 않고, 끝에는 찍힌 자리로 돌아온다', () => {
  for (const name of Object.keys(MOVES)) for (const [n, pick] of SCENES) {
    const s = sceneFor(n, pick), long = longOf(name), where = `${name} (${n}자, ${pick})`; assert.ok(long > .5 && long < 1.6, `${name} ${long}초`);
    for (let f = 0; f <= long * 60 + 1; f += 1) {
      s.all.forEach(rest); pose(s, name, f / 60);
      for (const g of s.all) {
        for (const v of [g.dx, g.dy, g.r, g.k, g.sx, g.sy, g.z, g.o]) assert.ok(Number.isFinite(v), `${where} ${f}번째 그림의 숫자`);
        assert.ok(Math.abs(g.dx) < 2.6 && Math.abs(g.dy) < 2.4, `${where} 멀리 감 ${g.dx.toFixed(2)}, ${g.dy.toFixed(2)}`); assert.ok(Math.abs(g.r) < 1.9, `${where} 돈 만큼 ${g.r}`); assert.ok(g.sx > 0 && g.sx < 2.1 && g.sy > 0 && g.sy < 2.3, `${where} 크기 ${g.sx.toFixed(2)}, ${g.sy.toFixed(2)}`); assert.ok(g.o >= 0 && g.o <= 1, `${where} 진하기 ${g.o}`);
      }
    }
    for (const g of s.all) assert.ok(Math.hypot(g.dx, g.dy) + Math.abs(g.r) + Math.abs(g.sx - 1) + Math.abs(g.sy - 1) + (1 - g.o) < 1e-6, `${where} 끝에 돌아오지 않음`);
    s.all.forEach(rest); pose(s, name, long - .10); for (const g of s.all) assert.ok(Math.hypot(g.dx, g.dy) < .16 && Math.abs(g.r) < .14 && Math.abs(g.sx - 1) < .16 && Math.abs(g.sy - 1) < .16 && g.o > .8, `${where} 돌아오다 말고 툭 끊긴다: ${[g.dx, g.dy, g.r, g.sx, g.sy, g.o].map((v) => v.toFixed(2))}`);
  }
});
test('몸짓을 하는 말은 눈에 띄게 움직이고 여느 몸짓과 다르다', () => {
  const shape = new Map(); for (const name of Object.keys(MOVES)) { const s = sceneFor(30, [13, 3]); let most = 0; const line = []; for (let f = 1; f < 12; f += 1) { s.all.forEach(rest); pose(s, name, longOf(name) * f / 12); for (const g of s.all) most = Math.max(most, Math.abs(g.dx) + Math.abs(g.dy) + Math.abs(g.r) + Math.abs(g.sx - 1) + Math.abs(g.sy - 1) + Math.abs(g.k) + (1 - g.o) + (g.cut ? .4 : 0)); line.push(...s.w.flatMap((g) => [g.dx, g.dy, g.r, g.sx, g.sy, g.k, g.o, g.cut ?? 0, g.up?.dx ?? 0]), ...s.others.flatMap((g) => [g.dx, g.dy, g.r])); } assert.ok(most > .22, `${name} 움직임이 작다 ${most.toFixed(2)}`); shape.set(name, line); }
  for (const [a, x] of shape) for (const [b, y] of shape) if (a < b) assert.ok(x.some((v, i) => Math.abs(v - y[i]) > .08), `${a}와 ${b}가 같다`);
});
test('소리는 있는 것만, 몸짓이 도는 동안에만 난다', () => { for (const name of Object.keys(MOVES)) for (const [n, pick] of SCENES) for (const [at, sound, gain, rate = 1] of cuesOf(sceneFor(n, pick), name)) { assert.ok(at >= 0 && at < longOf(name), `${name} ${at}`); if (['note', 'jolt', 'buzz'].includes(sound)) continue; assert.ok(SOUNDS[sound], `${name}의 소리 ${sound}`); assert.ok((gain ?? 1) <= 1.5 && rate > .5 && rate < 2.2, `${name} ${sound} ${gain} ${rate}`); } });
test('두 단원의 문장마다 몸짓이 있고, 움직일 말이 그 문장에 있다', () => {
  assert.ok(asked.length > 250, `물음 ${asked.length}`); const names = new Set(Object.keys(MOVES)), count = new Map();
  for (const q of asked) for (const [name, on, at] of actOf(q, WORDS)) { assert.ok(names.has(name), `${q.id} 없는 몸짓 ${name}`); assert.notEqual(name, 'hop', `${q.id} 몸짓이 없다: ${q.ko}`); if (on) assert.ok(plain(q).includes(on), `${q.id}에 「${on}」이 없다`); assert.ok(at + longOf(name) < 2.1, `${q.id} 너무 길다`); count.set(name, (count.get(name) ?? 0) + 1); }
  for (const id of Object.keys(WORDS.items)) assert.ok(asked.some((q) => q.id === id), `${id}는 없는 물음이다`); const idle = [...names].filter((n) => !count.has(n) && !['hop', 'near'].includes(n)); console.log('쓰인 몸짓', count.size, '안 쓰인 것', idle.join(', ') || '없음', '가장 많이', [...count].sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x.join(' ')).join(', '));
});
