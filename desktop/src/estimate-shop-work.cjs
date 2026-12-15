'use strict';

const math = require('./estimate-shop-math.cjs');

// 매장 달력의 분을 그대로 더하고 뺀다. 실행 환경의 시차와 서머타임은 적용하지 않는다.
const minute = (day, time) => Date.parse(day + 'T' + time + ':00Z') / 60000;
const stamp = value => new Date(value * 60000).toISOString();

function schedule(orders, current) {
  const jobs = orders.filter(o => !o.done)
    .map(order => ({order, pickup: minute(order.day, order.time)}))
    .sort((a, b) => a.pickup - b.pickup || a.order.number - b.order.number);

  // 뒤 주문이 시작하기 전까지 앞 주문을 마치도록 마지막 픽업부터 거슬러 올라간다.
  let next = Infinity;
  for (let i = jobs.length - 1; i >= 0; i--) {
    const job = jobs[i];
    job.ideal = Math.min(job.pickup, next) - job.order.minutes;
    next = job.ideal;
  }

  let available = current;
  return jobs.map(({order, pickup, ideal}) => {
    const {number, day, time, flavor, size, count, minutes} = order;
    const start = Math.max(ideal, available);
    const end = start + minutes;
    available = end;
    const from = stamp(start), to = stamp(end), needed = stamp(ideal);
    return {
      number, day, time, flavor, size, count, minutes,
      startDay: from.slice(0, 10), startTime: from.slice(11, 16),
      endDay: to.slice(0, 10), endTime: to.slice(11, 16),
      moved: end < pickup, late: ideal < current, overdue: pickup < current, delayed: end > pickup,
      idealDay: needed.slice(0, 10), idealTime: needed.slice(11, 16)
    };
  });
}

const priced = account => account?.last && !account.stale;
const byNumber = (a, b) => a.number - b.number;

function morningSummary(today, plan, orders, accounts) {
  const summary = {pickup: 0, start: 0, carry: 0, late: 0, due: 0, dueCount: 0, unknown: 0, unpriced: 0, unpaid: []};
  for (const job of plan) {
    if (job.day === today) summary.pickup++;
    if (job.startDay === today) summary.start++;
    if (job.idealDay < today) summary.carry++;
    if (job.late) summary.late++;
  }
  // 오늘까지의 수금 확인에는 제작을 마친 주문도 포함한다.
  for (const {number, day} of orders) {
    if (day > today) continue;
    const account = accounts.get(number);
    if (!priced(account)) summary.unpriced++;
    else if (account.received === null) summary.unknown++;
    else if (account.balance > 0) {
      summary.due += account.balance;
      summary.unpaid.push({number, balance: account.balance});
    }
  }
  summary.unpaid.sort(byNumber);
  summary.dueCount = summary.unpaid.length;
  return summary;
}

function reprice({orders, catalog, options}, accounts) {
  const rows = [];
  for (const {number} of orders) {
    const last = accounts.get(number)?.last;
    if (!last) continue;
    // 사양이 바뀌었어도 비교 대상은 당시 보낸 견적이다.
    const {flavor, size, count, letters, extras} = last.estimate;
    const input = {flavor, size, count, letters, extras: extras.map(e => e.name)};
    try {
      const {totalWon} = math.quote(catalog, input, options);
      rows.push({number, totalWon});
    } catch (error) {
      if (error.code !== 'NO_PRICE' && error.code !== 'OPTION') throw error;
    }
  }
  return rows.sort(byNumber);
}

const closingKeys = ['pending', 'cancelled', 'priced', 'unpriced', 'sales', 'due', 'unknown', 'over', 'refund'];
const editKeys = ['day', 'time', 'count', 'flavor', 'size', 'minutes', 'lettering'];
const costs = () => ({costCount: 0, costSales: 0, cost: 0, left: 0});

function addCost(row, sales, cost) {
  row.costCount++;
  row.costSales += sales;
  row.cost += cost.total;
  row.left = row.costSales - row.cost;
}

function monthly({today, closing, orders, changes}, accounts) {
  const months = new Map();
  function monthOf(date) {
    const month = date.slice(0, 7);
    if (!months.has(month)) months.set(month, {
      month, done: 0, pending: 0, cancelled: 0, priced: 0, unpriced: 0,
      sales: 0, due: 0, unknown: 0, over: 0, refund: 0, ...costs(),
      menus: new Map(), edits: 0, fields: editKeys.map(key => ({key, count: 0}))
    });
    return months.get(month);
  }
  monthOf(today);
  // 일별 마감에는 취소만 있는 픽업일도 들어 있다.
  for (const day of closing) {
    const row = monthOf(day.day);
    for (const key of closingKeys) row[key] += day[key];
  }
  for (const {done, number, day, flavor, count} of orders) {
    if (!done) continue;
    const row = monthOf(day);
    row.done++;
    if (!row.menus.has(flavor)) row.menus.set(flavor, {
      flavor, done: 0, quantity: 0, priced: 0, sales: 0, ...costs()
    });
    const menu = row.menus.get(flavor);
    menu.done++;
    menu.quantity += count;
    const account = accounts.get(number);
    if (!priced(account)) continue;
    const sales = account.last.estimate.totalWon;
    menu.priced++;
    menu.sales += sales;
    if (account.cost) {
      addCost(row, sales, account.cost);
      addCost(menu, sales, account.cost);
    }
  }
  for (const {kind, at, before, after} of changes) {
    if (kind !== 'edit') continue;
    const row = monthOf(at);
    row.edits++;
    for (const field of row.fields) if (before[field.key] !== after[field.key]) field.count++;
  }
  const rows = [...months.values()].sort((a, b) => b.month.localeCompare(a.month));
  for (const row of rows) {
    row.menus = [...row.menus.values()].sort((a, b) => b.quantity - a.quantity);
    row.fields = row.fields.filter(f => f.count).sort((a, b) => b.count - a.count);
  }
  return rows;
}

function report(view) {
  const {today, now, orders, catalog} = view;
  const accounts = new Map(view.accounts.map(a => [a.number, a]));
  const plan = schedule(orders, minute(today, now));
  return {
    plan,
    morning: morningSummary(today, plan, orders, accounts),
    materials: math.materials(plan, catalog),
    reports: monthly(view, accounts),
    repriced: reprice(view, accounts)
  };
}

module.exports = {report};
