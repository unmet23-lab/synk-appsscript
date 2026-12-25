// 공부마다 걸음이 몇 개이고 무엇인지 본다: node press/qa/list.mjs [u13-02 …]
import { packUnit } from '../../tools/pack-units.mjs';
import { stepsOf } from '../../lib/steps.mjs';
const units = ['u13', 'u14'].map((u) => packUnit(u).data), only = process.argv.slice(2);
for (const u of units) for (let i = 1; i <= 24; i += 1) {
  const id = `${u.unit}-${String(i).padStart(2, '0')}`; if (only.length && !only.includes(id)) continue;
  const steps = stepsOf(units, id, { missed: [] }).filter((s) => s.kind !== 'brief');
  console.log(id, steps.length, steps.map((s, at) => `${at}${s.kind}${s.kind === 'card' ? `:${s.item.id}` : s.kind === 'write' || s.kind === 'fix' ? `:${s.task.kind}` : s.kind === 'ask' ? `:${s.q.kind ?? ''}` : ''}`).join(' '));
}
