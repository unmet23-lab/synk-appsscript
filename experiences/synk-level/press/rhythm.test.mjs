import assert from 'node:assert/strict';
import test from 'node:test';
import { stepsOf } from '../lib/steps.mjs';
import { packUnit } from '../tools/pack-units.mjs';
import { mixed } from './rhythm.mjs';

const units = ['u13', 'u14'].map((u) => packUnit(u).data), RECALLS = ['u13', 'u14'].flatMap((u) => ['01', '05', '09', '13', '17', '21'].map((n) => `${u}-${n}`)), RANK = { mean: 0, pick: 1, type: 2 };

test('되살리기 열둘: 물음은 하나도 빠지거나 늘지 않고, 같은 꼴은 셋까지만 이어지고, 같은 말은 쉬운 꼴부터 멀리 떨어져 나온다', () => {
  for (const id of RECALLS) {
    const steps = stepsOf(units, id), out = mixed(steps), kinds = out.map((s) => s.q.kind);
    assert.deepEqual(out.map((s) => s.q.id).sort(), steps.map((s) => s.q.id).sort(), id);
    let run = 0, most = 0; kinds.forEach((x, i) => { run = x === kinds[i - 1] ? run + 1 : 1; most = Math.max(most, run); }); assert.ok(most <= 3, `${id} 같은 꼴 ${most}번 ${kinds.join(' ')}`);
    const seen = new Map(); out.forEach((s, i) => { const word = `${s.q.id.slice(0, 3)}/${s.q.item ?? s.q.id}`, had = seen.get(word); if (had) { assert.ok(RANK[s.q.kind] >= had.rank, `${id} ${word} 어려운 꼴이 먼저`); assert.ok(i - had.at >= 3, `${id} ${word} 사이 ${i - had.at}`); } seen.set(word, { at: i, rank: RANK[s.q.kind] }); });
  }
});
test('첫날의 첫 물음은 빈칸 고르기이고, 같은 모음이면 언제나 같은 차례다', () => {
  const steps = stepsOf(units, 'u13-01'), out = mixed(steps); assert.equal(out[0].q.kind, 'pick'); assert.deepEqual(mixed(steps).map((s) => s.q.id), out.map((s) => s.q.id));
});
test('되살리기가 아닌 공부의 차례는 건드리지 않는다', () => { for (const id of ['u13-02', 'u13-03', 'u13-22']) { const steps = stepsOf(units, id); assert.equal(mixed(steps), steps); } });
