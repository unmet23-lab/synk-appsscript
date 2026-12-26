// 앱에 들어간 표(experiences/play-common/me/table.mjs)가 설계의 표와 같은 뜻인지 본다: node --test 제품.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as made from '../../../experiences/play-common/me/table.mjs';
import * as plan from './표.mjs';

const T = new Date(2026, 11, 25, 12).getTime(), one = (list, id) => list.find((x) => x.id === id);
const tries = { lang: ['mn', 'en'], sound: [false], motion: ['reduced'], script: [true, false], grade: [0, 1, 2, 3, 4, 5, 6], exam: ['2027-01-10', '2027-04-11', '2026-11-15', '2027-03-20'], weak: [['reading', 'writing']], name: [{ ko: '사라', raw: 'Сараа' }, { ko: '사라' }], aim: ['study', 'degree', 'work'], fund: [9000000], trip: ['2027-02-20'] };
const mes = [{}, { course: { value: { grade: 4 } } }, { place: { value: 'kr' } }];

test('아는 것마다 셈하는 법, 건너가는 갈래, 옅어지는 날수가 설계와 같고, 온 앱은 설계에 있던 앱이다', () => {
  for (const a of made.axes) {
    const b = one(plan.axes, a.id); assert.ok(b, a.id);
    for (const k of ['how', 'cross', 'half', 'need', 'local']) assert.equal(a[k], b[k], `${a.id}.${k}`);
    assert.equal(!!a.until, !!b.until, a.id);
    for (const r of a.from) for (const app of [r.app].flat()) assert.ok(b.from.some((x) => x.act === r.act && x.of === r.of && x.value === r.value && JSON.stringify(x.if) === JSON.stringify(r.if) && [x.app].flat().includes(app)), `${a.id} ${r.act} ${app}`);
  }
  for (const [id, group] of Object.entries(made.kind)) assert.equal(group, plan.kind[id], id);
});

test('앱마다의 자리가 설계에 있던 자리이고, 같은 값을 같은 문턱과 같은 넣는 법으로 넣는다', () => {
  for (const n of made.needs) {
    const p = plan.needs.find((x) => x.app === n.app && x.slot === n.slot), where = `${n.app}.${n.slot}`; assert.ok(p, where);
    assert.deepEqual([n.axis, n.plain, n.risk, n.floor, n.glad], [p.axis, p.plain, p.risk, p.floor, p.glad], where);
    for (const v of tries[n.axis]) for (const me of mes) assert.deepEqual(n.use ? n.use(v, me, T) : v, p.use ? p.use(v, me, T) : v, `${where} ${JSON.stringify(v)}`);
  }
  for (const [k, b] of Object.entries(made.bridges)) assert.deepEqual(b, plan.tables.bridges[k], k);
});
