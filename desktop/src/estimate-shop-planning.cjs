'use strict';

const {randomUUID} = require('node:crypto');
const {problem} = require('./estimate-chat-rules.cjs');
const math = require('./estimate-shop-math.cjs');

const DAY = 1440;
const MAX_LOTS = 300;
const MAX_AMOUNT = 99_999_999;
const byNumber = (a, b) => a - b;

function check(ok, code = 'VALUE') {
  if (!ok) throw problem(code);
}

function field(value, key) {
  const d = Object.getOwnPropertyDescriptor(value, key);
  return d?.enumerable === true && Object.hasOwn(d, 'value');
}

function shape(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) &&
    Reflect.ownKeys(value).length === keys.length && keys.every(k => field(value, k));
}

function list(value, max) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype ||
      value.length > max || Reflect.ownKeys(value).length !== value.length + 1) return false;
  for (let i = 0; i < value.length; i++) if (!field(value, i)) return false;
  return true;
}

const integer = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const unique = (v, max, valid) =>
  list(v, max) && v.every(valid) && new Set(v).size === v.length;
const uuid = v => typeof v === 'string' && v.length === 36 &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const timeOK = v => typeof v === 'string' && v.length === 5 &&
  /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);

function dayOK(v) {
  if (typeof v !== 'string' || v.length !== 10 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith('0000')) return false;
  const t = Date.parse(v + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

function hoursOK(h) {
  return shape(h, ['open', 'close', 'limit', 'closed', 'holidays']) &&
    timeOK(h.open) && timeOK(h.close) && h.open < h.close &&
    integer(h.limit, 1, 9999) && unique(h.closed, 7, n => integer(n, 0, 6)) &&
    unique(h.holidays, 90, dayOK);
}

function lotOK(lot, allowNew = false) {
  return shape(lot, ['id', 'name', 'unit', 'amount', 'expiry']) &&
    (uuid(lot.id) || (allowNew && lot.id === '')) &&
    math.ingredients.includes(lot.name) && math.units.includes(lot.unit) &&
    integer(lot.amount, 1, MAX_AMOUNT) && (lot.expiry === '' || dayOK(lot.expiry));
}

function snapshot(db) {
  const empty = {data: {hours: null, lots: []}};
  if (db == null) return empty;
  try {
    const table = db.prepare(
      "SELECT type FROM main.sqlite_schema WHERE name='shop_planning' COLLATE NOCASE"
    ).get();
    if (!table) return empty;
    check(table.type === 'table');
    const rows = db.prepare(`
      SELECT id, CASE WHEN typeof(data)='text'
        AND length(CAST(data AS BLOB)) <= 262144
        AND instr(data, char(0)) = 0 THEN data END AS data
      FROM main.shop_planning LIMIT 2
    `).all();
    check(rows.length === 1 && rows[0].id === 1 && typeof rows[0].data === 'string');
    const raw = rows[0].data;
    const data = JSON.parse(raw);
    check(shape(data, ['hours', 'lots']) && (data.hours === null || hoursOK(data.hours)) &&
      list(data.lots, MAX_LOTS));
    const ids = new Set();
    for (const lot of data.lots) {
      check(lotOK(lot) && !ids.has(lot.id.toLowerCase()));
      ids.add(lot.id.toLowerCase());
    }
    return {data, raw};
  } catch {
    throw problem('STORE');
  }
}

function load(db) {
  try {
    return {...snapshot(db).data, bad: false};
  } catch {
    return {hours: null, lots: [], bad: true};
  }
}

// 트랜잭션과 장부 revision은 호출자가 관리한다.
function modify(db, x) {
  check(db != null, 'STORE');
  const {data, raw} = snapshot(db);
  const {lots} = data;
  function index(id) {
    check(uuid(id));
    const i = lots.findIndex(lot => lot.id === id);
    check(i >= 0, 'NOT_FOUND');
    return i;
  }

  switch (x?.op) {
    case 'setHours': {
      check(hoursOK(x.hours));
      const {open, close, limit, closed, holidays} = x.hours;
      data.hours = {open, close, limit, closed: [...closed], holidays: [...holidays]};
      break;
    }
    case 'saveLot': {
      check(lotOK(x.lot, true));
      const {id, name, unit, amount, expiry} = x.lot;
      if (id === '') {
        check(lots.length < MAX_LOTS, 'LIMIT');
        lots.push({id: randomUUID(), name, unit, amount, expiry});
      } else {
        lots[index(id)] = {id, name, unit, amount, expiry};
      }
      break;
    }
    case 'removeLot':
      check(x.confirmed === true);
      lots.splice(index(x.id), 1);
      break;
    default:
      throw problem('VALUE');
  }

  let result;
  try {
    const next = JSON.stringify(data);
    if (raw === undefined) {
      db.exec(`CREATE TABLE main.shop_planning (
        id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL
      )`);
      result = db.prepare('INSERT INTO main.shop_planning(id,data) VALUES(1,?)').run(next);
    } else {
      result = db.prepare(
        'UPDATE main.shop_planning SET data=? WHERE id=1 AND data=?'
      ).run(next, raw);
    }
  } catch {
    throw problem('STORE');
  }
  check(result.changes === 1, 'STALE');
}

function add(a, b) {
  check(Number.isSafeInteger(b) && b > 0 && Number.isSafeInteger(a + b), 'LIMIT');
  return a + b;
}

// UTC는 벽시계 날짜와 분을 연속된 정수로 표현하는 데만 사용한다.
const midnight = day => Date.parse(day + 'T00:00:00Z') / 60000;
const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = n => new Date(n * 60000).toISOString().slice(11, 16);

function planningOf(view) {
  check(view?.planning?.bad === false && dayOK(view.today) && Array.isArray(view.orders), 'STORE');
  return view.planning;
}

function calendar(first, h) {
  const days = [];
  const holidays = new Set(h?.holidays);
  for (let i = 0; i <= 7; i++) {
    const base = first + i * DAY;
    const date = new Date(base * 60000);
    if (date.getUTCFullYear() > 9999) break;
    const day = date.toISOString().slice(0, 10);
    days.push({
      day, base, used: 0, spans: [], invalid: false, running: false,
      closed: !!h && (h.closed.includes(date.getUTCDay()) || holidays.has(day)),
      open: base + (h ? minutes(h.open) : 0),
      close: base + (h ? minutes(h.close) : DAY - 1)
    });
  }
  return days;
}

// 닫는 시각에는 받지 못한다. 가게 업무(solio-shop-hours.cjs의 shuts)와 메일 주문도 같다
function alternatives(days, now, target, x, limit, ready) {
  const choices = [];
  for (const d of days) {
    if (d.closed || d.invalid || d.running || d.used > limit - x.count) continue;
    const from = Math.max(target + 1, ready, Math.max(now, d.open) + x.minutes);
    const last = Math.min(d.close - 1, target + 7 * DAY);
    let i = 0;
    for (let end = Math.ceil(from / 15) * 15; end <= last; end += 15) {
      const start = end - x.minutes;
      while (i < d.spans.length && d.spans[i].end <= start) i++;
      if (i < d.spans.length && d.spans[i].start < end) continue;
      choices.push({day: d.day, time: clock(end), startTime: clock(start)});
      if (choices.length === 3) return choices;
    }
  }
  return choices;
}

// lead는 가게의 최소 준비시간(분)이다. 실제 제작 시간(x.minutes)과 따로 본다
function slot(view, x, lead = 0) {
  const {hours: h} = planningOf(view);
  check(timeOK(view.now) && (h === null || hoursOK(h)), 'STORE');
  check(dayOK(x?.day) && timeOK(x.time) && integer(x.count, 1, 999) &&
    integer(x.minutes, 1, DAY));

  const now = midnight(view.today) + minutes(view.now);
  const first = midnight(x.day);
  const target = first + minutes(x.time);
  const start = target - x.minutes;
  const ready = lead > 0 ? now + lead + 1 : now;
  const days = calendar(first, h);
  const clashes = [], overdue = [];

  for (const o of view.orders) {
    const pickup = midnight(o.day);
    const d = days[(pickup - first) / DAY];
    if (d) d.used = add(d.used, o.count);
    if (o.done) continue;

    const end = pickup + minutes(o.time);
    const begin = end - o.minutes;
    if (end <= now) overdue.push(o.number);
    if (begin < target && start < end) clashes.push(o.number);

    // 자정을 넘긴 작업은 제작 구간이 걸친 앞 날짜도 점유한다.
    if (begin < pickup) {
      for (const prior of days) {
        if (prior.base < pickup && begin < prior.base + DAY) prior.invalid = true;
      }
    }
    if (!d) continue;
    if (d.closed || begin < d.open || end > d.close) d.invalid = true;
    if (begin < now && now < end) d.running = true;
    d.spans.push({start: begin, end});
  }

  for (const d of days) {
    d.spans.sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < d.spans.length; i++) {
      if (d.spans[i].start < d.spans[i - 1].end) {
        d.invalid = true;
        break;
      }
    }
  }

  const d = days[0];
  const reasons = [];
  const limit = h?.limit ?? 0;
  if (d.closed) reasons.push('closed');
  if (h && (start < d.open || target >= d.close)) reasons.push('hours');
  if (start < now) reasons.push('past');
  if (lead > 0 && target < ready) reasons.push('lead');
  if (h && d.used > limit - x.count) reasons.push('limit');
  if (clashes.length) reasons.push('busy');
  if (overdue.length) reasons.push('overdue');
  if (!h) reasons.push('missing');
  if (d.invalid || d.running) reasons.push('uncertain');

  const ok = reasons.length === 0;
  const choices = !ok && h && !overdue.length
    ? alternatives(days, now, target, x, limit, ready) : [];
  return {
    ok, reasons, clashes: clashes.sort(byNumber), choices,
    used: d.used, limit, overdue: overdue.sort(byNumber)
  };
}

function stockPlan(view, x) {
  const planning = planningOf(view);
  check(Array.isArray(planning.lots) && Array.isArray(view.materials), 'STORE');
  check(dayOK(x?.day) && x.day >= view.today &&
    midnight(x.day) - midnight(view.today) <= 365 * DAY);

  const rows = [], missing = [], overdue = [], expiredIds = [], unknownIds = [];
  const bins = new Map();
  function bin({name, unit}) {
    const key = JSON.stringify([name, unit]);
    if (!bins.has(key)) {
      const row = {name, unit, need: 0, stock: 0, used: 0, short: 0, expired: 0, firstShort: ''};
      bins.set(key, {row, lots: [], next: 0});
    }
    return bins.get(key);
  }

  const lots = planning.lots.map(lot => ({...lot}));
  for (const lot of lots) {
    const b = bin(lot);
    b.row.stock = add(b.row.stock, lot.amount);
    if (lot.expiry === '') unknownIds.push(lot.id);
    else b.lots.push(lot);
  }
  for (const b of bins.values()) {
    b.lots.sort((a, b) => a.expiry.localeCompare(b.expiry));
  }

  for (const o of view.orders) {
    if (!o.done && o.startDay < view.today) overdue.push(o.number);
  }
  // 앞선 제작일은 이미 사용한 양을 알 수 없어 주문 번호만 따로 알린다.
  const groups = view.materials.filter(g => g.day >= view.today && g.day <= x.day)
    .sort((a, b) => a.day.localeCompare(b.day));

  for (const group of groups) {
    const day = group.day;
    for (const number of group.missing) missing.push(number);
    for (const total of group.totals) {
      const b = bin(total);
      const {row} = b;
      if (row.need === 0) rows.push(row);
      row.need = add(row.need, total.amount);
      let left = total.amount;

      // 소비기한이 빠른 로트부터 가상 차감한다. 기한 당일까지 사용 가능하다.
      while (left > 0 && b.next < b.lots.length) {
        const lot = b.lots[b.next];
        if (lot.expiry < day) {
          b.next++;
          continue;
        }
        const take = Math.min(left, lot.amount);
        lot.amount -= take;
        left -= take;
        row.used += take;
        if (lot.amount === 0) b.next++;
      }
      row.short = row.need - row.used;
      if (left && !row.firstShort) row.firstShort = day;
    }
  }

  for (const lot of lots) {
    if (lot.expiry && lot.expiry < x.day && lot.amount > 0) {
      expiredIds.push(lot.id);
      bin(lot).row.expired += lot.amount;
    }
  }
  return {
    rows, missing: missing.sort(byNumber), overdue: overdue.sort(byNumber),
    expiredIds, unknownIds
  };
}

module.exports = {load, modify, slot, stockPlan};
