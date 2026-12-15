'use strict';

const {isDeepStrictEqual} = require('node:util');
const math = require('./estimate-shop-math.cjs');

const LIMIT = 5000;
const fields = ['day', 'time', 'count', 'flavor', 'size', 'minutes', 'lettering'];
const prices = ['flavor', 'size', 'count', 'letters', 'base', 'free', 'per', 'extras',
  'optionWon', 'letterWon', 'unitWon', 'totalWon'];
const sameSpec = (a, b) => fields.every(k => a[k] === b[k]);
const integer = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const positive = v => Number.isSafeInteger(v) && v > 0;
const money = v => integer(v, 1_000_000_000_000);

function check(ok, code = 'VALUE') {
  if (!ok) throw Object.assign(new Error(code), {code});
}

function shape(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && Reflect.ownKeys(value).length === keys.length &&
    keys.every(k => Object.hasOwn(value, k));
}

function list(rows, max = LIMIT) {
  if (!Array.isArray(rows) || rows.length > max || Reflect.ownKeys(rows).length !== rows.length + 1) return false;
  for (let i = 0; i < rows.length; i++) if (!Object.hasOwn(rows, i)) return false;
  return true;
}

function costOK(c) {
  return shape(c, ['materials', 'packaging', 'other', 'minutes', 'hourly']) &&
    [c.materials, c.packaging, c.other].every(n => integer(n, 100_000_000)) &&
    integer(c.minutes, 10080) && integer(c.hourly, 1_000_000);
}

// New entries use today's catalog. Old entries carry their own unit prices,
// including only the options actually chosen. Never reprice a saved quote.
function recalculate(spec, value, ctx, catalog) {
  check(shape(value, prices), 'QUOTE');
  const {flavor, size, count, letters, base, free, per, extras} = value;
  check(integer(letters, 500) && spec.flavor === flavor && spec.size === size && spec.count === count &&
    spec.lettering === (letters > 0), 'QUOTE');
  check(list(extras, ctx.options.length) && extras.every(e => shape(e, ['name', 'price'])), 'OPTION');
  if (catalog === undefined) {
    const snapshot = {flavor, size, base, free, per, extras, recipe: []};
    math.validateRate(snapshot, ctx.flavors, ctx.sizes, ctx.options);
    catalog = [snapshot];
  }
  const input = {flavor, size, count, letters, extras: extras.map(e => e.name)};
  const quote = math.quote(catalog, input, ctx.options);
  check(isDeepStrictEqual(value, quote), 'QUOTE');
  return quote;
}

function sameQuote(previous, spec, estimate) {
  if (!previous || !sameSpec(previous.spec, spec)) return false;
  const a = previous.estimate;
  return prices.every(k => k === 'extras' || a[k] === estimate[k]) &&
    a.extras.length === estimate.extras.length &&
    a.extras.every(e => estimate.extras.some(item => item.name === e.name && item.price === e.price));
}

function verify(data, ctx) {
  check(list(data.quotes) && list(data.cash) && list(data.costs));
  const index = new Map();
  for (const {number} of [...data.orders, ...data.cancelled]) {
    check(positive(number) && !index.has(number));
    index.set(number, {seq: 0, last: null, received: null, costs: new Set()});
  }
  for (const q of data.quotes) {
    check(shape(q, ['number', 'seq', 'at', 'spec', 'estimate', 'voidAt']));
    const state = index.get(q.number);
    check(state && q.seq === state.seq + 1 && ctx.stampOK(q.at) && (q.voidAt === null || ctx.stampOK(q.voidAt)));
    check(shape(q.spec, fields) && ctx.detailsOK(q.spec));
    recalculate(q.spec, q.estimate, ctx);
    // A now-void intermediate quote may still have been active at the
    // time a later void entry was sent. Only reject provable duplicates.
    if (q.voidAt === null || state.last?.seq === state.seq) check(!sameQuote(state.last, q.spec, q.estimate));
    if (q.voidAt === null) state.last = q;
    state.seq = q.seq;
  }
  for (const row of data.cash) {
    check(shape(row, ['number', 'at', 'received']) && ctx.stampOK(row.at) && money(row.received));
    const state = index.get(row.number);
    check(state && state.received !== row.received);
    state.received = row.received;
  }
  for (const row of data.costs) {
    check(shape(row, ['number', 'seq', 'at', 'cost']) && ctx.stampOK(row.at) && costOK(row.cost));
    const state = index.get(row.number);
    check(state && positive(row.seq) && row.seq <= state.seq && !state.costs.has(row.seq));
    state.costs.add(row.seq);
  }
  return true;
}

function append(rows, row) {
  check(rows.length < LIMIT, 'FULL');
  rows.push(row);
}

function modify(data, x, at, ctx) {
  check(ctx.stampOK(at) && typeof x.id === 'string');
  const active = data.orders.find(o => o.id === x.id);
  const order = active || data.cancelled.find(o => o.id === x.id);
  check(order, 'NOT_FOUND');
  const {number} = order;
  const belongs = row => row.number === number;
  if (x.op === 'cash') {
    check(money(x.received) && data.cash.findLast(belongs)?.received !== x.received);
    return append(data.cash, {number, at, received: x.received});
  }
  const last = data.quotes.findLast(q => belongs(q) && q.voidAt === null);
  if (x.op === 'voidSent') {
    check(last && x.seq === last.seq, 'QUOTE');
    last.voidAt = at;
    return;
  }
  check(active, 'CANCELLED');
  if (x.op === 'sent') {
    check(Array.isArray(data.catalog), 'NO_PRICE');
    const spec = Object.fromEntries(fields.map(k => [k, order[k]]));
    const estimate = recalculate(spec, x.estimate, ctx, data.catalog);
    check(!sameQuote(last, spec, estimate), 'QUOTE');
    const seq = (data.quotes.findLast(belongs)?.seq ?? 0) + 1;
    return append(data.quotes, {number, seq, at, spec, estimate, voidAt: null});
  }
  check(x.op === 'cost' && costOK(x.cost));
  check(last && last.seq === x.seq && sameSpec(last.spec, order), 'QUOTE');
  const row = {number, seq: x.seq, at, cost: {...x.cost}};
  const i = data.costs.findIndex(c => belongs(c) && c.seq === x.seq);
  if (i < 0) append(data.costs, row);
  else data.costs[i] = row;
}

function erase(data, number, ack) {
  const tables = ['quotes', 'cash', 'costs'];
  check(ack === true || !tables.some(k => data[k].some(row => row.number === number)));
  for (const k of tables) data[k] = data[k].filter(row => row.number !== number);
}

function changes(rows) {
  const counts = fields.map(key => ({key, count: 0}));
  let edits = 0;
  for (const {kind, before, after} of rows) {
    if (kind !== 'edit') continue;
    edits++;
    for (const field of counts) if (before[field.key] !== after[field.key]) field.count++;
  }
  return {edits, fields: counts.filter(f => f.count).sort((a, b) => b.count - a.count), timed: 0, minutes: 0};
}

function close(day, done, cancelled, account) {
  const {last, stale, received, balance} = account;
  if (cancelled) {
    day.cancelled++;
    day.refund += received ?? 0;
  } else if (!done) day.pending++;
  else if (!last || stale) day.unpriced++;
  else {
    day.priced++;
    day.sales += last.estimate.totalWon;
    if (received === null) day.unknown++;
    else if (balance > 0) day.due += balance;
    else if (balance < 0) day.over -= balance;
  }
  check([day.sales, day.refund, day.due, day.over].every(Number.isSafeInteger));
}

function report(data) {
  const insight = changes(data.changes);
  const orders = [...data.orders, ...data.cancelled];
  const accounts = orders.map(({number}) => ({
    number, quotes: [], cash: [], last: null, stale: false, received: null, balance: null, cost: null
  }));
  const index = new Map(accounts.map(a => [a.number, a]));
  // Sequence and insertion order are authoritative even if the local clock moves back.
  for (const q of structuredClone(data.quotes)) {
    const account = index.get(q.number);
    const delta = q.voidAt === null && account.last
      ? q.estimate.totalWon - account.last.estimate.totalWon : null;
    const entry = {...q, delta};
    account.quotes.push(entry);
    if (q.voidAt === null) account.last = entry;
  }
  for (const row of data.cash) {
    const account = index.get(row.number);
    account.cash.push({...row});
    account.received = row.received;
  }
  const costByNumber = new Map();
  for (const row of data.costs) {
    if (index.get(row.number).last?.seq === row.seq) costByNumber.set(row.number, row);
  }
  const days = new Map();
  for (const [i, order] of orders.entries()) {
    const {number, day} = order;
    const account = accounts[i], cancelled = i >= data.orders.length;
    const {last, received} = account;
    account.quotes.reverse();
    account.cash.reverse();
    account.stale = !!last && !sameSpec(last.spec, order);
    if (received !== null) {
      if (cancelled) account.balance = 0 - received;
      else if (last && !account.stale) account.balance = last.estimate.totalWon - received;
    }
    const row = costByNumber.get(number);
    if (row && !account.stale && !cancelled) {
      const {seq, at, cost} = row;
      const labor = Math.round(cost.minutes * cost.hourly / 60);
      const total = cost.materials + cost.packaging + cost.other + labor;
      account.cost = {seq, at, ...cost, labor, total, left: last.estimate.totalWon - total};
      insight.timed++;
      insight.minutes += cost.minutes;
    }
    if (!days.has(day)) days.set(day, {
      day, sales: 0, priced: 0, unpriced: 0, pending: 0, cancelled: 0, unknown: 0, due: 0, over: 0, refund: 0
    });
    close(days.get(day), order.done, cancelled, account);
  }
  const closing = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
  return {accounts, closing, insight};
}

module.exports = {verify, modify, erase, report};
