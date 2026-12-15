'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const math = require('../src/estimate-shop-math.cjs');
const {verify, modify, erase, report} = require('../src/estimate-shop-ledger.cjs');

const day = '2026-12-15';
const at = day + ' 23:57';
const earlier = day + ' 12:00';
const spec = {day, time: '14:00', count: 1, flavor: '딸기', size: '1호', minutes: 50, lettering: false};
const ctx = {
  flavors: ['딸기', '말차무스'], sizes: ['1호', '2호'], options: [...math.options, '초콜릿 장식'],
  detailsOK: s => s.day === day && /^1[0-9]:00$/.test(s.time) && Number.isSafeInteger(s.minutes) &&
    s.minutes > 0 && s.minutes <= 1440 && typeof s.lettering === 'boolean',
  stampOK: s => s === at || s === earlier
};
const cost = {materials: 20000, packaging: 1500, other: 0, minutes: 1, hourly: 10000};

function shop(n = 1) {
  const orders = Array.from({length: n}, (_, i) => ({
    ...spec, id: 'order-' + (i + 1), number: i + 1, done: true, code: null, consented: null
  }));
  const extras = [{name: '토퍼', price: 2000}, {name: '포장', price: 1000}, {name: '초콜릿 장식', price: 3000}];
  const catalog = [{flavor: '딸기', size: '1호', base: 50000, free: 3, per: 500, extras, recipe: []}];
  return {orders, cancelled: [], catalog, changes: [], quotes: [], cash: [], costs: []};
}

function calc(d, extras = [], letters = 0, count = 1) {
  const {flavor, size} = d.catalog[0];
  return math.quote(d.catalog, {flavor, size, count, letters, extras}, ctx.options);
}

function act(d, op, args, number = 1, when = at) {
  return modify(d, {op, revision: '0', id: 'order-' + number, ...args}, when, ctx);
}

function reject(d, op, args, code, number = 1) {
  const before = structuredClone(d);
  assert.throws(() => act(d, op, args, number), {code});
  assert.deepEqual(d, before);
}

test('Recalculate selected options, lettering and quantity. Freeze the historical prices and reject duplicates.', () => {
  const d = shop();
  Object.assign(d.orders[0], {count: 2, lettering: true, flavor: '말차무스'});
  d.catalog[0].flavor = '말차무스';
  const estimate = calc(d, ['포장', '초콜릿 장식'], 5, 2);
  assert.equal(estimate.totalWon, 110000);
  reject(d, 'sent', {estimate: {...estimate, totalWon: 1}}, 'QUOTE');
  reject(d, 'sent', {estimate: {...estimate, letters: {toString: 1}}}, 'QUOTE');
  reject(d, 'sent', {estimate: {...estimate, text: 'forbidden'}}, 'QUOTE');
  reject(d, 'sent', {estimate: calc(d, [], 5, 1)}, 'QUOTE');
  reject(d, 'sent', {estimate: calc(d, [], 0, 2)}, 'QUOTE');
  reject(d, 'sent', {estimate}, 'NOT_FOUND', 99);
  act(d, 'sent', {estimate});
  const original = structuredClone(estimate);
  estimate.extras[0].price = 7;
  assert.deepEqual(d.quotes, [{number: 1, seq: 1, at, spec: {...spec, count: 2, lettering: true, flavor: '말차무스'},
    estimate: original, voidAt: null}]);
  reject(d, 'sent', {estimate: calc(d, ['초콜릿 장식', '포장'], 5, 2)}, 'QUOTE');
  d.catalog[0].base += 100;
  reject(d, 'sent', {estimate: original}, 'QUOTE');
  act(d, 'sent', {estimate: calc(d, ['포장', '초콜릿 장식'], 5, 2)}, 1, earlier);
  d.catalog = [];
  reject(d, 'sent', {estimate: original}, 'NO_PRICE');
  verify(JSON.parse(JSON.stringify(d)), ctx);
  const a = report(d).accounts[0];
  assert.equal(a.last.seq, 2);
  assert.deepEqual(a.quotes.map(q => q.delta), [200, null]);
  assert.equal(a.quotes[1].estimate.totalWon, 110000);
  a.last.estimate.base = 0;
  assert.equal(d.quotes[1].estimate.base, 50100);
});

test('Void only the latest active entry. Retain history and compare against the preceding active estimate.', () => {
  const d = shop();
  const estimate = calc(d);
  act(d, 'sent', {estimate});
  act(d, 'sent', {estimate: calc(d, ['토퍼'])});
  reject(d, 'voidSent', {seq: 1}, 'QUOTE');
  act(d, 'sent', {estimate});
  act(d, 'voidSent', {seq: 3});
  act(d, 'voidSent', {seq: 2});
  verify(d, ctx);
  reject(d, 'sent', {estimate}, 'QUOTE');
  act(d, 'sent', {estimate: calc(d, ['포장'])});
  verify(d, ctx);
  const a = report(d).accounts[0];
  assert.equal(a.last.seq, 4);
  assert.deepEqual(a.quotes.map(q => q.delta), [1000, null, null, null]);
  assert.deepEqual(a.quotes.map(q => q.voidAt), [null, at, at, null]);
  for (const seq of [4, 1]) act(d, 'voidSent', {seq});
  reject(d, 'voidSent', {seq: 1}, 'QUOTE');
  assert.equal(report(d).accounts[0].last, null);
  act(d, 'sent', {estimate});
  verify(d, ctx);
  assert.equal(d.quotes.at(-1).seq, 5);
});

test('Do not net overpayments against amounts due. A refunded amount replaces the earlier cumulative value.', () => {
  const d = shop(8);
  const estimate = calc(d);
  for (const n of [1, 2, 3, 4, 6]) act(d, 'sent', {estimate}, n);
  act(d, 'cash', {received: 40000});
  d.catalog[0].base = 30000;
  act(d, 'sent', {estimate: calc(d)});
  act(d, 'cash', {received: 10000}, 2);
  act(d, 'cash', {received: 0}, 4);
  act(d, 'cash', {received: 1234}, 5);
  d.orders[5].done = false;
  d.orders[6].done = false;
  d.orders[7].day = '2026-12-16';
  d.cancelled.push(...d.orders.splice(6, 1));
  act(d, 'cash', {received: 10000}, 7);
  act(d, 'cash', {received: 3000}, 7, earlier);
  reject(d, 'cash', {received: 3000}, 'VALUE', 7);
  reject(d, 'sent', {estimate}, 'CANCELLED', 7);
  reject(d, 'cost', {cost, seq: 1}, 'CANCELLED', 7);
  for (const received of [null, '0', -1, 1.5, 1_000_000_000_001]) reject(d, 'cash', {received}, 'VALUE');
  verify(d, ctx);
  const {accounts, closing} = report(d);
  assert.deepEqual(closing, [
    {day, sales: 180000, priced: 4, unpriced: 1, pending: 1, cancelled: 1, unknown: 1, due: 90000, over: 10000, refund: 3000},
    {day: '2026-12-16', sales: 0, priced: 0, unpriced: 1, pending: 0, cancelled: 0, unknown: 0, due: 0, over: 0, refund: 0}
  ]);
  assert.equal(accounts[0].last.delta, -20000);
  assert.deepEqual(accounts.map(a => a.balance), [-10000, 40000, null, 50000, null, null, null, -3000]);
  assert.deepEqual(accounts.at(-1).cash.map(c => c.received), [3000, 10000]);
  act(d, 'cash', {received: 0}, 7);
  assert.equal(report(d).closing[0].refund, 0);
});

test('Bind cost to the latest matching quote. Round labor once and retain negative results.', () => {
  const d = shop();
  reject(d, 'cost', {seq: 1, cost}, 'QUOTE');
  act(d, 'sent', {estimate: calc(d)});
  act(d, 'cash', {received: 0});
  for (const bad of [
    null, {}, {...cost, extra: 0}, {...cost, packaging: undefined}, {...cost, other: -1},
    {...cost, materials: 100000001}, {...cost, minutes: 10081}, {...cost, hourly: 1000001}, {...cost, minutes: 1.1}
  ]) reject(d, 'cost', {seq: 1, cost: bad}, 'VALUE');
  const input = {...cost};
  act(d, 'cost', {seq: 1, cost: input});
  input.other = 11;
  assert.deepEqual(report(d).accounts[0].cost, {seq: 1, at, ...cost, labor: 167, total: 21667, left: 28333});
  act(d, 'cost', {seq: 1, cost: {...cost, other: 50000}});
  assert.equal(d.costs.length, 1);
  assert.equal(report(d).accounts[0].cost.left, -21667);
  d.orders[0].time = '16:00';
  reject(d, 'cost', {seq: 1, cost}, 'QUOTE');
  const changed = report(d);
  assert.equal(changed.accounts[0].stale, true);
  assert.equal(changed.accounts[0].balance, null);
  assert.equal(changed.accounts[0].cost, null);
  assert.equal(changed.closing[0].unpriced, 1);
  assert.equal(changed.closing[0].sales, 0);
  act(d, 'sent', {estimate: calc(d)});
  reject(d, 'cost', {seq: 1, cost}, 'QUOTE');
  assert.equal(report(d).accounts[0].cost, null);
  act(d, 'cost', {seq: 2, cost});
  d.cancelled.push(d.orders.pop());
  assert.equal(report(d).accounts[0].cost, null);
  d.orders.push(d.cancelled.pop());
  assert.equal(report(d).accounts[0].cost.seq, 2);
  act(d, 'voidSent', {seq: 2});
  assert.equal(report(d).accounts[0].cost, null);
  d.orders[0].time = spec.time;
  assert.equal(report(d).accounts[0].cost.seq, 1);
  verify(d, ctx);
});

test('Insight counts saved edits by field and uses only the currently applicable recorded time', () => {
  const d = shop(2);
  for (const n of [1, 2]) {
    act(d, 'sent', {estimate: calc(d)}, n);
    act(d, 'cost', {seq: 1, cost: {...cost, minutes: n * 10}}, n);
  }
  const middle = {...spec, time: '16:00'};
  d.changes.push({kind: 'add', before: null, after: spec},
    {kind: 'edit', before: spec, after: middle}, {kind: 'edit', before: middle, after: {...spec, minutes: 80}},
    {kind: 'done', before: spec, after: spec});
  assert.deepEqual(report(d).insight, {
    edits: 2, fields: [{key: 'time', count: 2}, {key: 'minutes', count: 1}], timed: 2, minutes: 30
  });
  d.orders[0].minutes = 80;
  assert.equal(report(d).insight.minutes, 20);
});

test('Restore rejects invalid links, sequence, timestamps, fields, options, prices, totals and duplicate snapshots', () => {
  const d = shop();
  act(d, 'sent', {estimate: calc(d, ['포장', '토퍼'])});
  act(d, 'cash', {received: 0});
  act(d, 'cost', {seq: 1, cost});
  verify(d, ctx);
  const corruptions = [
    x => { delete x.cash; }, x => { x.quotes[0].number = 2; }, x => { x.orders[0].number = 0; },
    x => { x.quotes[0].at = '2026-12-15T23:57'; }, x => { x.quotes[0].voidAt = false; },
    x => { x.quotes[0].seq = 0; }, x => { x.quotes[0].spec.minutes = 0; }, x => { x.quotes[0].spec.note = 'x'; },
    x => { x.quotes[0].spec.lettering = true; }, x => { x.quotes[0].estimate.count = 2; },
    x => { x.quotes[0].estimate.totalWon++; }, x => { x.quotes[0].estimate.unitWon++; },
    x => { x.quotes[0].estimate.extras[0].price++; }, x => { x.quotes[0].estimate.extras[0].name = 'x'; },
    x => { x.quotes[0].estimate.extras[0].text = 'x'; }, x => { x.quotes[0].estimate.base = -1; },
    x => { x.quotes[0].estimate.flavor = 'x'; }, x => { x.quotes[0].estimate.extras[0].name = '토퍼'; },
    x => { x.cash[0].number = 2; }, x => { x.cash[0].received = null; }, x => { x.cash[0].contact = 'x'; },
    x => { x.costs[0].number = 2; }, x => { x.costs[0].seq = 2; }, x => { x.costs[0].cost.minutes = -1; },
    x => { x.cash.push({...x.cash[0]}); }, x => { x.costs.push({...x.costs[0]}); },
    x => { const q = structuredClone(x.quotes[0]); q.seq++; q.estimate.extras.reverse(); x.quotes.push(q); }
  ];
  for (const corrupt of corruptions) {
    const copy = structuredClone(d);
    corrupt(copy);
    assert.throws(() => verify(copy, ctx), String(corrupt));
  }
});

test('At the ledger caps, updates, voiding and acknowledged deletion still work for only the chosen order', () => {
  const d = shop(2);
  const a = calc(d), b = calc(d, ['포장']);
  for (let i = 1; i <= 5000; i++) {
    const number = i === 1 ? 2 : 1;
    const seq = i === 1 ? 1 : i - 1;
    d.quotes.push({number, seq, at, spec, estimate: i % 2 ? a : b, voidAt: null});
    d.cash.push({number, at, received: i});
    d.costs.push({number, seq, at, cost});
  }
  verify(d, ctx);
  assert.throws(() => act(d, 'cash', {received: 0}), {code: 'FULL'});
  assert.throws(() => act(d, 'sent', {estimate: a}), {code: 'FULL'});
  act(d, 'cost', {seq: 4999, cost: {...cost, minutes: 0}});
  act(d, 'voidSent', {seq: 4999});
  assert.equal(report(d).accounts[0].last.seq, 4998);
  assert.throws(() => erase(d, 1, 1), {code: 'VALUE'});
  assert.equal(d.cash.length, 5000);
  erase(d, 1, true);
  for (const key of ['quotes', 'cash', 'costs']) assert.deepEqual(d[key].map(row => row.number), [2]);
  erase(d, 1);
  verify(d, ctx);
});
