'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const math = require('../src/estimate-shop-math.cjs');
const ledger = require('../src/estimate-shop-ledger.cjs');
const book = require('../src/estimate-shop-book.cjs');
const work = require('../src/estimate-shop-work.cjs');

const today = '2028-02-29';
const spec = {day: today, time: '10:00', flavor: '딸기', size: '1호', minutes: 30, count: 1, lettering: false};
const rate = {flavor: '딸기', size: '1호', base: 10000, free: 2, per: 500, extras: [],
  recipe: [{name: '딸기', unit: 'g', amount: 100}]};
const order = (number, patch = {}) => ({...spec, number, done: false, ...patch});
const zeroCost = {materials: 0, packaging: 0, other: 0, minutes: 0, hourly: 0};

function view({orders = [], cancelled = [], changes = [], quotes = [], cash = [], costs = [], ...rest} = {}) {
  const money = ledger.report({orders, cancelled, changes, quotes, cash, costs});
  return {today, now: '00:00', catalog: [rate], options: math.options, orders, cancelled, changes, ...money, ...rest};
}

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) freeze(v);
  }
  return value;
}

test('동시 픽업은 번호순으로 역배치하고 윤일과 다음 달 사이의 빈 시간은 유지한다', () => {
  const day = '2028-03-01', pickup = {day, time: '00:30'};
  const orders = [
    order(9, pickup), order(7, {...pickup, minutes: 70}), order(11, {day, time: '04:00'}),
    order(2, {...pickup, count: 3, minutes: 20, id: 'synthetic', code: 'synthetic', startDay: day, startTime: '00:10'})
  ];
  const input = view({orders, now: '22:30'});
  const before = structuredClone(input);
  const result = work.report(freeze(input));
  assert.deepEqual(result.plan[0], {
    number: 2, day, time: '00:30', flavor: '딸기', size: '1호', count: 3, minutes: 20,
    startDay: today, startTime: '22:30', endDay: today, endTime: '22:50',
    moved: true, late: false, overdue: false, delayed: false, idealDay: today, idealTime: '22:30'
  });
  assert.deepEqual(result.plan.map(p => [p.number, p.startTime, p.endDay, p.endTime, p.moved]), [
    [2, '22:30', today, '22:50', true], [7, '22:50', day, '00:00', true],
    [9, '00:00', day, '00:30', false], [11, '03:30', day, '04:00', false]
  ]);
  assert.deepEqual(result.materials.map(m => [m.day, m.totals[0].amount]), [[today, 400], [day, 200]]);
  assert.deepEqual(result.reports.map(r => [r.month, r.pending]), [['2028-03', 4], ['2028-02', 0]]);
  assert.deepEqual(input, before);
  assert.deepEqual(work.report(input), result);
});

test('픽업일의 허용 범위를 넘어가는 필요 시각과 실제 종료일도 자르지 않는다', () => {
  const first = '2000-01-01', last = '2099-12-31';
  const before = work.report(view({today: first, orders: [order(1, {day: first, time: '00:00'})]}));
  const [a] = before.plan;
  assert.deepEqual([a.idealDay, a.idealTime, a.startDay, a.endTime, a.overdue, a.delayed],
    ['1999-12-31', '23:30', first, '00:30', false, true]);
  assert.equal(before.morning.carry, 1);
  const after = work.report(view({today: last, now: '23:59', orders: [
    order(2, {day: last, time: '23:59'}), order(1, {day: last, time: '23:59'})
  ]}));
  assert.deepEqual(after.plan.map(j => [j.number, j.startDay, j.endDay, j.endTime]), [
    [1, last, '2100-01-01', '00:29'], [2, '2100-01-01', '2100-01-01', '00:59']
  ]);
  assert.deepEqual(after.materials.map(m => [m.day, m.totals[0].amount]), [[last, 100], ['2100-01-01', 100]]);
});

test('자정에 전날 주문부터 다시 배치하고 밀린 제작일에 수량과 단위별 재료 및 누락 번호를 모은다', () => {
  const day = '2028-01-01', tomorrow = '2028-01-02';
  const orders = [
    order(1, {day: '2027-12-31', time: '23:50', minutes: 10, count: 2}),
    order(2, {day, time: '00:00', minutes: 10, count: 3}),
    order(3, {day, time: '00:20', minutes: 15, size: '2호'}),
    order(4, {day: tomorrow, time: '00:00', minutes: 20, flavor: '초코'}),
    order(5, {day: tomorrow, time: '01:00', flavor: '말차'}),
    order(6, {day, done: true})
  ];
  const catalog = [rate, {...rate, size: '2호', recipe: [{name: '딸기', unit: 'kg', amount: 1}]},
    {...rate, flavor: '말차', recipe: []}];
  const input = view({today: day, orders, cancelled: [order(7, {day})], catalog});
  const {plan, morning, materials} = work.report(input);
  assert.deepEqual(plan.map(p => [p.number, p.idealTime, p.startTime, p.endTime, p.late, p.overdue, p.delayed]), [
    [1, '23:40', '00:00', '00:10', true, true, true],
    [2, '23:50', '00:10', '00:20', true, false, true],
    [3, '00:05', '00:20', '00:35', false, false, true],
    [4, '23:40', '23:40', '00:00', false, false, false],
    [5, '00:30', '00:30', '01:00', false, false, false]
  ]);
  assert.equal(plan[0].idealDay, '2027-12-31');
  assert.equal(plan[3].endDay, tomorrow);
  assert.deepEqual(morning, {pickup: 2, start: 4, carry: 2, late: 2, due: 0, dueCount: 0, unknown: 0, unpriced: 4, unpaid: []});
  assert.deepEqual(materials, [
    {day, totals: [{name: '딸기', unit: 'g', amount: 500}, {name: '딸기', unit: 'kg', amount: 1}], missing: [4]},
    {day: tomorrow, totals: [], missing: [5]}
  ]);
  const later = work.report({...input, now: '23:59'});
  assert.equal(later.morning.start, 1);
  assert.equal(later.morning.late, 4);
  assert.equal(later.plan[1].startDay, tomorrow);
  assert.deepEqual(later.materials[1].missing, [4, 5]);
});

test('서머타임 전환일에도 매장 시계의 분으로 계산하고 같은 시각은 지각으로 세지 않는다', () => {
  for (const [day, time, now] of [['2026-03-08', '03:10', '02:10'], ['2026-11-01', '02:10', '01:10']]) {
    const [p] = work.report(view({today: day, now, orders: [order(1, {day, time, minutes: 60})]})).plan;
    assert.deepEqual([p.startDay, p.startTime, p.idealTime, p.endTime, p.late, p.delayed], [day, now, now, time, false, false]);
  }
});

test('수금은 오늘까지의 최신 누계만 보고 월간 원가에는 0원 기록과 미입력을 구별한다', () => {
  const done = {done: true};
  const orders = [
    order(8), order(1, {...done, count: 2}), order(2, done), order(3, done),
    order(4, {...done, flavor: '초코', count: 5}), order(5, {...done, flavor: '말차'}),
    order(6, {...done, day: '2028-01-31'}), order(9, {...done, day: '2028-03-01'})
  ];
  const cancelled = [order(7)];
  const quotes = [...orders, ...cancelled].filter(o => o.number !== 4).map(o => ({
    number: o.number, seq: 1, at: today + ' 00:00', voidAt: null,
    spec: {...spec, day: o.day, count: o.count},
    estimate: math.quote([rate], {flavor: '딸기', size: '1호', count: o.count, letters: 0, extras: []})
  }));
  const cash = [[1, 1000], [8, 2000], [1, 5000], [2, 12000], [5, 100], [6, 0], [7, 3000], [9, 0]]
    .map(([number, received]) => ({number, received, at: today + ' 00:00'}));
  const costs = [[1, 0], [2, 32000], [5, 10000], [8, 5000]].map(([number, materials]) =>
    ({number, seq: 1, cost: {...zeroCost, materials}, at: today + ' 00:00'}));
  const input = view({orders, cancelled, quotes, cash, costs, catalog: [{...rate, base: 11000}]});
  input.accounts.reverse();
  const {morning, reports, repriced} = work.report(freeze(input));
  assert.deepEqual(morning, {
    pickup: 1, start: 1, carry: 0, late: 0, due: 33000, dueCount: 3, unknown: 1, unpriced: 2,
    unpaid: [{number: 1, balance: 15000}, {number: 6, balance: 10000}, {number: 8, balance: 8000}]
  });
  assert.deepEqual(reports.map(r => [r.month, r.due]), [['2028-03', 10000], ['2028-02', 15000], ['2028-01', 10000]]);
  const noCost = {costCount: 0, costSales: 0, cost: 0, left: 0};
  const recorded = {costCount: 2, costSales: 30000, cost: 32000, left: -2000};
  assert.deepEqual(reports[1], {
    month: '2028-02', done: 5, pending: 1, cancelled: 1, priced: 3, unpriced: 2, sales: 40000,
    due: 15000, unknown: 1, over: 2000, refund: 3000, ...recorded,
    menus: [
      {flavor: '초코', done: 1, quantity: 5, priced: 0, sales: 0, ...noCost},
      {flavor: '딸기', done: 3, quantity: 4, priced: 3, sales: 40000, ...recorded},
      {flavor: '말차', done: 1, quantity: 1, priced: 0, sales: 0, ...noCost}
    ], edits: 0, fields: []
  });
  assert.deepEqual(repriced.map(r => r.number), [1, 2, 3, 5, 6, 8, 9]);
  assert.equal(repriced[0].totalWon, 22000);
});

test('픽업 없는 이번 달과 수정 월, 취소만 있는 달을 남기고 수정한 일곱 항목만 센다', () => {
  const next = {day: '2028-03-01', time: '09:00', flavor: '초코', size: '2호', count: 2, minutes: 20, lettering: true};
  const changes = [
    {kind: 'add', at: '2027-11-01 12:00', before: null, after: spec},
    {kind: 'edit', at: '2027-12-15 12:00', before: spec, after: next},
    {kind: 'edit', at: '2027-12-16 12:00', before: next, after: {...next, minutes: 30}},
    {kind: 'cancel', at: '2028-01-01 12:00', before: spec, after: spec}
  ];
  const {reports} = work.report(view({changes, cancelled: [order(1, {...next, minutes: 30})]}));
  assert.deepEqual(reports.map(r => [r.month, r.cancelled, r.edits]), [
    ['2028-03', 1, 0], ['2028-02', 0, 0], ['2027-12', 0, 2]
  ]);
  assert.deepEqual(reports[2].fields[0], {key: 'minutes', count: 2});
  assert.deepEqual(Object.fromEntries(reports[2].fields.map(f => [f.key, f.count])),
    {day: 1, time: 1, count: 1, flavor: 1, size: 1, minutes: 2, lettering: 1});
});

const valid = () => true;
function shop(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-work-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const dir = path.join(root, 'shop');
  const now = new Date(2028, 1, 29, 9, 45);
  const read = () => book.shopBook(dir, {op: 'read'}, valid, now);
  const act = x => book.shopBook(dir, {revision: read().revision, ...x}, valid, now);
  return {root, dir, read, act};
}
const add = {op: 'add', spec, link: 'none', code: '', consent: false};

test('자정에 같은 판을 다시 읽으면 추천과 미수금만 갱신되고 응답 수정은 장부에 남지 않는다', t => {
  const {act, dir} = shop(t);
  const day = '2028-03-01';
  act({op: 'rate', rate});
  const {orders: [{id}]} = act({...add, spec: {...spec, day, time: '00:05'}});
  const estimate = act({op: 'calc', flavor: '딸기', size: '1호', count: 1, letters: 0, extras: []}).estimate;
  act({op: 'sent', id, estimate});
  const before = act({op: 'cash', id, received: 0});
  assert.equal(before.work.morning.due, 0);
  assert.equal(before.work.plan[0].startDay, today);
  before.work.plan[0].startDay = '2000-01-01';
  before.work.materials[0].totals[0].amount = 0;
  before.work.repriced[0].totalWon = 0;
  const after = book.shopBook(dir, {op: 'read'}, valid, new Date(2028, 2, 1, 0, 0));
  assert.equal(after.revision, before.revision);
  assert.deepEqual(after.orders, before.orders);
  assert.deepEqual(after.accounts, before.accounts);
  assert.deepEqual(after.materials, before.materials);
  assert.equal(after.orders[0].startDay, today);
  const job = after.work.plan[0];
  assert.deepEqual([job.startDay, job.startTime, job.late, job.delayed], [day, '00:00', true, true]);
  assert.deepEqual(after.work.materials, [{day, totals: rate.recipe, missing: []}]);
  assert.deepEqual(after.work.repriced, [{number: 1, totalWon: 10000}]);
  assert.deepEqual(after.work.morning.unpaid, [{number: 1, balance: 10000}]);
});

test('취소한 견적은 건너뛰고 사양 변경 전 글자 수와 사용자 옵션을 현재 단가로 비교하며 복원 후에도 유지한다', t => {
  const {act, read, dir, root} = shop(t);
  const name = '하트초';
  act({op: 'label', kind: 'addon', name});
  act({op: 'rate', rate: {...rate, extras: [{name, price: 1000}]}});
  const original = {...spec, count: 2, lettering: true};
  const {orders: [{id}]} = act({...add, spec: original});
  const calc = {op: 'calc', flavor: '딸기', size: '1호', count: 2, letters: 4, extras: [name]};
  act({op: 'sent', id, estimate: act(calc).estimate});
  act({op: 'sent', id, estimate: act({...calc, letters: 5}).estimate});
  act({op: 'voidSent', id, seq: 2});
  act({op: 'cash', id, received: 0});
  const current = {...rate, base: 20000, free: 1, per: 300, extras: [{name, price: 2000}]};
  const v = act({op: 'rate', rate: current});
  assert.deepEqual([v.today, v.now, v.orders[0].startTime, v.work.plan[0].startTime], [today, '09:45', '09:30', '09:45']);
  assert.equal(v.work.morning.due, 24000);
  const changed = act({op: 'edit', id, spec: {...spec, flavor: '초코', size: '2호'}});
  assert.equal(changed.accounts[0].stale, true);
  assert.equal(changed.accounts[0].last.estimate.totalWon, 24000);
  assert.equal(changed.work.morning.unpriced, 1);
  assert.deepEqual(changed.work.repriced, [{number: 1, totalWon: 45800}]);
  const payload = book.exportCopy(dir, changed.revision, valid);
  assert.equal(Object.hasOwn(payload.data, 'work'), false);
  const restored = book.importCopy(path.join(root, 'copy'), '0', payload, valid);
  assert.deepEqual(restored.work.repriced, changed.work.repriced);
  assert.deepEqual(restored.accounts, changed.accounts);

  const second = act({...add, spec: {...spec, time: '12:00'}}).orders.find(o => o.number === 2);
  const simple = act({...calc, count: 1, letters: 0, extras: []}).estimate;
  act({op: 'sent', id: second.id, estimate: simple});
  assert.deepEqual(act({op: 'rate', rate}).work.repriced, [{number: 2, totalWon: 10000}]);
  assert.deepEqual(act({op: 'dropRate', flavor: rate.flavor, size: rate.size}).work.repriced, []);
  assert.equal(read().work.morning.due, 0);
});

test('모듈 로드와 계산이 각각 실패해도 장부 저장, 복원과 기존 응답이 그대로 남는다', t => {
  const {dir, root, read, act} = shop(t);
  const source = require.cache[require.resolve('../src/estimate-shop-book.cjs')];
  const original = source.require;
  const load = t.mock.method(source, 'require', function (name) {
    if (name === './estimate-shop-work.cjs') throw new Error('load');
    return original.call(this, name);
  });
  const saved = act(add);
  assert.equal(saved.work, null);
  load.mock.restore();
  assert.deepEqual({...read(), work: null}, saved);

  const failure = t.mock.method(work, 'report', () => { throw new Error('report'); });
  const cash = act({op: 'cash', id: saved.orders[0].id, received: 20000});
  assert.equal(cash.work, null);
  assert.equal(cash.accounts[0].cash.length, 1);
  const done = act({op: 'done', id: saved.orders[0].id, done: true});
  assert.equal(done.work, null);
  const payload = book.exportCopy(dir, done.revision, valid);
  const copy = path.join(root, 'copy');
  const restored = book.importCopy(copy, '0', payload, valid);
  assert.equal(restored.work, null);
  failure.mock.restore();
  assert.deepEqual({...read(), work: null}, done);
  assert.equal(read().work.reports[0].done, 1);
  const reopened = book.shopBook(copy, {op: 'read'}, valid);
  assert.equal(reopened.orders[0].done, true);
  assert.deepEqual(reopened.accounts[0].cash.map(row => row.received), [20000]);
  assert.deepEqual(reopened.work.plan, []);
});

test('미완료 2,000건과 최근 변경 1,000건을 500ms 안에 계산하고 추천 구간이 겹치지 않는다', t => {
  const orders = Array.from({length: 2000}, (_, i) => order(2000 - i, {minutes: i % 120 + 1}));
  const estimate = math.quote([rate], {flavor: '딸기', size: '1호', count: 1, letters: 0, extras: []});
  const quotes = orders.map(o => ({number: o.number, seq: 1, voidAt: null, estimate, spec: {...spec, minutes: o.minutes}}));
  const changes = orders.slice(0, 1000).map(o => ({
    number: o.number, kind: 'edit', at: today + ' 00:00', before: spec, after: {...spec, minutes: o.minutes}
  }));
  const input = view({orders, quotes, changes});
  const start = performance.now();
  const {plan, reports, materials, repriced} = work.report(input);
  const elapsed = performance.now() - start;
  t.diagnostic('2,000건 계산 ' + elapsed.toFixed(1) + 'ms');
  assert.ok(elapsed < 500);
  assert.equal(plan.length, 2000);
  assert.equal(repriced.length, 2000);
  assert.equal(reports[0].edits, 1000);
  assert.equal(materials.reduce((sum, m) => sum + m.totals[0].amount, 0), 200000);
  for (const [i, job] of plan.entries()) {
    assert.equal(job.number, i + 1);
    if (i) assert.equal(job.startDay + job.startTime, plan[i - 1].endDay + plan[i - 1].endTime);
  }
});
