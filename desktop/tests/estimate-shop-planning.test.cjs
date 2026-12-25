'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {randomUUID} = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const {fs} = require('../src/write-guard.cjs');
const math = require('../src/estimate-shop-math.cjs');
const {load, modify, slot, stockPlan} = require('../src/estimate-shop-planning.cjs');

const TODAY = '2026-12-21';
const TOMORROW = '2026-12-22';
const THIRD = '2026-12-23';
const YESTERDAY = '2026-12-20';
const hours = {
  open: '09:00', close: '18:00', limit: 10,
  closed: [0, 6], holidays: ['2026-12-25']
};
const empty = {hours: null, lots: [], bad: false};
const menu = {flavor: '딸기', size: '1호'};
const catalog = [{
  ...menu,
  recipe: [
    {name: '딸기', unit: 'g', amount: 100},
    {name: '우유', unit: 'ml', amount: 30}
  ]
}];
const request = {op: 'trySlot', revision: '1', day: TODAY, time: '10:00', count: 1, minutes: 60};
const needs = day => ({op: 'stockNeeds', revision: '1', day});
const setHours = value => ({op: 'setHours', revision: '1', hours: value});
const save = lot => ({op: 'saveLot', revision: '1', lot});
const remove = id => ({op: 'removeLot', revision: '1', id, confirmed: true});
const lot = (amount = 900, expiry = THIRD, extra = {}) =>
  ({id: '', name: '딸기', unit: 'g', amount, expiry, ...extra});
const stored = (amount, expiry, extra = {}) => lot(amount, expiry, {id: randomUUID(), ...extra});

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-planning-'));
  const file = path.join(dir, 'shop.sqlite');
  const db = new DatabaseSync(file);
  t.after(() => {
    db.close();
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  });
  return {db, file};
}

function write(db, ...commands) {
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const x of commands) modify(db, x);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function order(number, time, minutes = 60, extra = {}) {
  const o = {
    ...menu, number, day: TODAY, time, minutes, count: 1,
    done: false, lettering: false, ...extra
  };
  return {...o, ...math.startOf(o)};
}

function view(orders = [], lots = [], extra = {}) {
  return {
    today: TODAY, now: '09:00', orders, cancelled: [],
    planning: {hours: structuredClone(hours), lots, bad: false},
    ingredients: math.ingredients, units: math.units,
    materials: math.materials(orders, catalog), ...extra
  };
}

function fails(fn, code = 'VALUE') {
  assert.throws(fn, {code});
}

test('기본 조회는 테이블을 만들지 않고 첫 저장도 외부 트랜잭션에 참여한다', t => {
  const {db} = fixture(t);
  const tables = () => db.prepare(
    "SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name"
  ).all().map(row => row.name);
  assert.deepEqual(load(), empty);
  assert.deepEqual(load(null), empty);
  const first = load(db);
  first.lots.push(lot());
  assert.deepEqual(load(db), empty);
  assert.deepEqual(tables(), []);

  db.exec('BEGIN IMMEDIATE');
  modify(db, setHours(hours));
  modify(db, save(lot()));
  assert.equal(load(db).lots.length, 1);
  db.exec('ROLLBACK');
  assert.deepEqual(load(db), empty);
  assert.deepEqual(tables(), []);

  write(db, setHours(hours), save(lot()));
  assert.deepEqual(tables(), ['shop_planning']);
  assert.equal(db.prepare('SELECT count(*) AS n FROM shop_planning WHERE id=1').get().n, 1);
  assert.throws(() => db.prepare('INSERT INTO shop_planning VALUES(2,?)').run('{}'));
});

test('시간과 로트 저장, 수정, 확인 삭제, 재조회 및 계정별 DB 분리', t => {
  const {db, file} = fixture(t);
  const other = fixture(t).db;
  const input = lot();
  write(db, save(input));
  const first = load(db);
  assert.equal(first.hours, null);
  assert.equal(first.bad, false);
  assert.equal(input.id, '');
  const {id} = first.lots[0];
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(first.lots, [{...input, id}]);

  const edited = lot(99_999_999, '', {id, name: '우유', unit: 'L'});
  write(db, setHours(hours), save(edited), save(lot(1, '2028-02-29')));
  const current = load(db);
  assert.deepEqual(current.hours, hours);
  assert.deepEqual(current.lots[0], edited);
  assert.equal(current.lots.length, 2);
  assert.notEqual(current.lots[1].id, id);

  first.lots[0].amount = 0;
  assert.deepEqual(load(db), current);
  assert.deepEqual(load(other), empty);
  const reader = new DatabaseSync(file, {readOnly: true});
  try {
    assert.deepEqual(load(reader), current);
    fails(() => modify(reader, setHours(hours)), 'STORE');
  } finally {
    reader.close();
  }

  fails(() => write(db, {...remove(id), confirmed: false}));
  fails(() => write(db, {...remove(id), confirmed: 1}));
  fails(() => write(db, remove('')));
  fails(() => write(db, remove(randomUUID())), 'NOT_FOUND');
  fails(() => write(db, save({...edited, id: randomUUID()})), 'NOT_FOUND');
  assert.deepEqual(load(db), current);

  write(db, remove(id));
  assert.deepEqual(load(db), {hours, lots: [current.lots[1]], bad: false});
  fails(() => write(db, remove(id)), 'NOT_FOUND');
  fails(() => write(db, save(edited)), 'NOT_FOUND');
});

test('시간 형상, 실제 날짜, 중복, 범위 및 배열 자체 키를 검사한다', t => {
  const {db} = fixture(t);
  const sparse = Array(2);
  sparse[1] = 6;
  const decorated = [0, 6];
  decorated.extra = true;
  const hidden = {...hours};
  Object.defineProperty(hidden, 'extra', {value: 1});
  const getter = {...hours};
  Object.defineProperty(getter, 'open', {enumerable: true, get: () => '09:00'});
  const holidays = Array.from({length: 91}, (_, i) =>
    new Date(Date.UTC(2027, 0, i + 1)).toISOString().slice(0, 10));

  for (const bad of [
    null, [], {}, {...hours, extra: 1}, hidden, getter,
    Object.assign(Object.create({extra: true}), hours),
    {...hours, open: '9:00'}, {...hours, close: '24:00'},
    {...hours, open: '09:60'}, {...hours, open: '18:00'},
    {...hours, open: '19:00'}, {...hours, limit: 0},
    {...hours, limit: 10_000}, {...hours, limit: 1.5},
    {...hours, limit: '10'}, {...hours, closed: [7]},
    {...hours, closed: [-1]}, {...hours, closed: [1, 1]},
    {...hours, closed: ['0']}, {...hours, closed: sparse},
    {...hours, closed: decorated}, {...hours, holidays},
    {...hours, holidays: [TODAY, TODAY]},
    {...hours, holidays: ['2026-02-29']},
    {...hours, holidays: ['2026-04-31']},
    {...hours, holidays: ['0000-01-01']}
  ]) fails(() => write(db, setHours(bad)));

  const valid = {
    open: '00:00', close: '23:59', limit: 9999,
    closed: [0, 1, 2, 3, 4, 5, 6], holidays: holidays.slice(0, 90)
  };
  write(db, setHours(valid));
  assert.deepEqual(load(db).hours, valid);
});

test('로트 허용목록과 정수 범위 및 엄격한 형상을 검사한다', t => {
  const {db} = fixture(t);
  const hidden = lot();
  Object.defineProperty(hidden, Symbol('extra'), {value: 1});
  const missing = lot();
  delete missing.expiry;
  for (const bad of [
    null, [], {}, missing, hidden, {...lot(), extra: true},
    lot(1, '', {id: null}), lot(1, '', {id: 'bad'}),
    lot(1, '', {name: '임의'}), lot(1, '', {unit: 'G'}),
    lot(1, '', {name: ' 딸기'}), lot(0), lot(-1),
    lot(1.5), lot('1'), lot(NaN), lot(Infinity), lot(100_000_000),
    lot(1, null), lot(1, '2026-02-29'), lot(1, '2026-12-1'),
    lot(1, '2026-12-21T00:00:00Z')
  ]) fails(() => write(db, save(bad)));
  fails(() => write(db, {op: 'unknown'}));
  fails(() => modify(null, save(lot())), 'STORE');
  assert.deepEqual(load(db), empty);
});

test('300행까지 저장하고 한도에서도 기존 로트 수정과 삭제를 허용한다', t => {
  const {db} = fixture(t);
  write(db, ...Array.from({length: 300}, (_, i) => save(lot(i + 1))));
  const before = load(db);
  assert.equal(before.lots.length, 300);
  assert.equal(new Set(before.lots.map(l => l.id)).size, 300);
  fails(() => write(db, save(lot())), 'LIMIT');
  assert.deepEqual(load(db), before);
  write(db, save({...before.lots[0], amount: 1234}));
  assert.equal(load(db).lots[0].amount, 1234);
  write(db, remove(before.lots[1].id), save(lot()));
  assert.equal(load(db).lots.length, 300);
});

test('손상된 전용 데이터는 장부를 유지하고 쓰기와 분석을 차단한다', t => {
  const {db} = fixture(t);
  db.exec("CREATE TABLE ledger(id INTEGER PRIMARY KEY, value TEXT); INSERT INTO ledger VALUES(1,'keep')");
  write(db, setHours(hours));
  const one = stored(100, TODAY);
  for (const raw of [
    '{', 'null', '{}',
    JSON.stringify({hours, lots: [], extra: 1}),
    JSON.stringify({hours: {...hours, limit: 0}, lots: []}),
    JSON.stringify({hours, lots: [one, one]}),
    JSON.stringify({hours, lots: [{...one, id: ''}]}),
    JSON.stringify({hours, lots: [{...one, amount: 0}]}),
    JSON.stringify({hours, lots: Array.from({length: 301}, () => stored(1, ''))})
  ]) {
    db.prepare('UPDATE shop_planning SET data=? WHERE id=1').run(raw);
    const planning = load(db);
    assert.deepEqual(planning, {...empty, bad: true});
    fails(() => write(db, setHours(hours)), 'STORE');
    fails(() => write(db, save(lot())), 'STORE');
    fails(() => write(db, remove(one.id)), 'STORE');
    fails(() => slot(view([], [], {planning}), request), 'STORE');
    fails(() => stockPlan(view([], [], {planning}), needs(TODAY)), 'STORE');
    assert.equal(db.prepare('SELECT data FROM shop_planning').get().data, raw);
  }
  db.exec('DELETE FROM shop_planning');
  assert.equal(load(db).bad, true);
  assert.equal(db.prepare('SELECT value FROM ledger').get().value, 'keep');
});

test('예상과 다른 테이블 형상이나 복수 행을 덮어쓰지 않는다', t => {
  const {db} = fixture(t);
  db.exec('CREATE TABLE shop_planning(id INTEGER, data TEXT)');
  const raw = JSON.stringify({hours: null, lots: []});
  db.prepare('INSERT INTO shop_planning VALUES(1,?), (2,?)').run(raw, raw);
  assert.equal(load(db).bad, true);
  fails(() => write(db, save(lot())), 'STORE');
  assert.equal(db.prepare('SELECT count(*) AS n FROM shop_planning').get().n, 2);
  db.exec('DROP TABLE shop_planning; CREATE TABLE shop_planning(id INTEGER, other TEXT)');
  assert.equal(load(db).bad, true);
  fails(() => write(db, setHours(hours)), 'STORE');
});

test('시간 미설정과 잘못된 조회값을 구분한다', () => {
  const v = view([], [], {planning: empty});
  assert.deepEqual(slot(v, request), {
    ok: false, reasons: ['missing'], clashes: [], choices: [],
    used: 0, limit: 0, overdue: []
  });
  for (const patch of [
    {day: '2026-02-29'}, {day: '2026-12-1'}, {day: null},
    {time: '24:00'}, {time: '9:00'}, {time: '12:60'},
    {count: 0}, {count: 1000}, {count: 1.5}, {count: '1'},
    {minutes: 0}, {minutes: 1441}, {minutes: 0.5}
  ]) fails(() => slot(v, {...request, ...patch}));
  const fullDay = slot(view(), {...request, minutes: 1440});
  assert.ok(fullDay.reasons.includes('hours'));
  assert.deepEqual(fullDay.choices, []);
});

test('제작 시간은 주문 전체에 한 번 적용하고 경계가 맞닿으면 허용한다', () => {
  const v = view([
    order(8, '10:00'), order(2, '11:00'),
    order(4, '12:00', 60, {done: true, count: 3})
  ]);
  const original = structuredClone(v);
  assert.deepEqual(slot(v, {...request, time: '12:00', count: 5}), {
    ok: true, reasons: [], clashes: [], choices: [],
    used: 5, limit: 10, overdue: []
  });
  const result = slot(v, {...request, time: '10:15'});
  assert.deepEqual(result.reasons, ['busy']);
  assert.deepEqual(result.clashes, [2, 8]);
  assert.deepEqual(result.choices, [
    {day: TODAY, time: '12:00', startTime: '11:00'},
    {day: TODAY, time: '12:15', startTime: '11:15'},
    {day: TODAY, time: '12:30', startTime: '11:30'}
  ]);
  assert.deepEqual(v, original);
  assert.equal(slot(view(), request).ok, true);
});

test('닫는 시각에는 받지 않는다. 대체 시간도 그 앞까지만 권하고, 정각에 이미 받은 주문이 있는 날은 그대로 쓴다', () => {
  assert.deepEqual(['17:59', '18:00', '18:01'].map(time => slot(view(), {...request, time}).reasons), [[], ['hours'], ['hours']]);
  const busy = slot(view([order(1, '17:45')]), {...request, time: '17:30', minutes: 10});
  assert.deepEqual([busy.reasons, busy.choices[0]], [['busy'], {day: TOMORROW, time: '09:15', startTime: '09:05'}]);
  assert.equal(slot(view([order(1, '18:00')]), {...request, time: '16:00'}).ok, true);
});

test('제작 시간이 짧아도 최소 준비시간보다 이른 때는 권하지 않는다', () => {
  const ask = (time, lead) => slot(view(), {...request, time, minutes: 30}, lead);
  assert.deepEqual([ask('15:00', 0).reasons, ask('15:00', 359).reasons, ask('15:00', 360).reasons], [[], [], ['lead']]);
  assert.deepEqual(ask('15:00', 360).choices[0], {day: TODAY, time: '15:15', startTime: '14:45'});
  assert.deepEqual(ask('15:00', 1440).choices.map(c => [c.day, c.time]), [[TOMORROW, '09:30'], [TOMORROW, '09:45'], [TOMORROW, '10:00']]);
  assert.deepEqual(ask('09:10', 60).reasons, ['hours', 'past', 'lead']);
  assert.deepEqual(ask('15:00', 200 * 60).choices, [], '이레 안에 준비할 수 없으면 대체 시간도 없다');
});

test('화면은 본체가 내는 까닭을 모두 안다. 하나라도 모르면 답을 통째로 버리기 때문이다', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const made = [...read('src/estimate-shop-planning.cjs').matchAll(/reasons\.push\('(\w+)'\)/g)].map(m => m[1]).sort();
  const why = /const WHY = \{([\s\S]*?)\};/.exec(read('renderer/estimate/modules/shop/time-slots.js'))[1];
  assert.deepEqual([...why.matchAll(/^\s*(\w+):/gm)].map(m => m[1]).sort(), made);
});

test('픽업일 한도는 완료분을 포함하고 취소분은 제외한다', () => {
  const v = view([
    order(1, '11:00', 60, {count: 4}),
    order(2, '12:00', 60, {count: 6, done: true})
  ], [], {cancelled: [order(3, '10:00', 60, {count: 999})]});
  const result = slot(v, request);
  assert.equal(result.used, 10);
  assert.deepEqual(result.reasons, ['limit']);
  assert.deepEqual(result.choices[0], {day: TOMORROW, time: '10:00', startTime: '09:00'});
  assert.deepEqual(slot(view(), {...request, count: 999}).choices, []);
});

test('현재 시각과 영업시간을 지키고 후보를 15분 단위로 제안한다', () => {
  const v = view([], [], {now: '09:01'});
  const result = slot(v, {...request, time: '09:58'});
  assert.deepEqual(result.reasons, ['hours', 'past']);
  assert.deepEqual(result.choices[0], {day: TODAY, time: '10:15', startTime: '09:15'});
  assert.equal(slot(v, {...request, time: '10:01'}).ok, true);
  const late = slot(v, {...request, time: '18:01'});
  assert.deepEqual(late.reasons, ['hours']);
  assert.deepEqual(late.choices[0], {day: TOMORROW, time: '10:00', startTime: '09:00'});
  const holiday = slot(v, {...request, day: '2026-12-25'});
  assert.deepEqual(holiday.reasons, ['closed']);
  assert.deepEqual(holiday.choices[0], {
    day: '2026-12-28', time: '10:00', startTime: '09:00'
  });
});

test('픽업 시각이 지금이거나 지난 미완료 주문은 모든 날짜의 제안을 보류한다', () => {
  const v = view([
    order(9, '11:00'), order(3, '18:00', 60, {day: YESTERDAY}),
    order(4, '10:00', 60, {done: true})
  ], [], {now: '11:00'});
  const result = slot(v, {...request, day: TOMORROW});
  assert.deepEqual(result, {
    ok: false, reasons: ['overdue'], clashes: [], choices: [],
    used: 0, limit: 10, overdue: [3, 9]
  });
});

test('진행 중인 작업은 현황을 확인할 때까지 그날을 제외하고 다시 조회해도 가능한 시간만 제안한다', () => {
  const v = view([order(5, '11:00', 120)], [], {now: '10:15'});
  const result = slot(v, {...request, time: '10:45', minutes: 30});
  assert.deepEqual(result.reasons, ['busy', 'uncertain']);
  assert.deepEqual(result.clashes, [5]);
  assert.deepEqual(result.overdue, []);
  assert.equal(result.choices.length, 3);
  for (const {day,time} of result.choices) {
    assert.equal(day, TOMORROW);
    assert.equal(slot(v, {...request, day, time, minutes:30}).ok, true);
  }
  const later = slot(v, {...request, time: '14:00'});
  assert.deepEqual(later.reasons, ['uncertain']);
  assert.deepEqual(later.clashes, []);
  assert.equal(later.choices[0].day, TOMORROW);
  assert.equal(slot(view([order(5,'11:00',120,{done:true})],[],{now:'10:15'}),
    {...request,time:'14:00'}).ok,true);
});

test('기존 일정끼리 겹친 날과 영업 밖 작업이 있는 날은 후보에서 제외한다', () => {
  const v = view([
    order(3, '11:00'), order(1, '10:30'),
    order(2, '09:15', 30, {day: TOMORROW})
  ]);
  const result = slot(v, {...request, time: '15:00'});
  assert.deepEqual(result.reasons, ['uncertain']);
  assert.deepEqual(result.clashes, []);
  assert.deepEqual(result.choices[0], {day: THIRD, time: '10:00', startTime: '09:00'});
  assert.ok(result.choices.every(c => c.day === THIRD));
});

test('다른 픽업일에서 넘어온 제작 구간도 충돌과 후보 제외에 반영한다', () => {
  const v = view([order(12, '00:30', 90, {day: TOMORROW})]);
  v.planning.hours = {...hours, open: '00:00', close: '23:59'};
  const result = slot(v, {...request, time: '23:45', minutes: 45});
  assert.deepEqual(result.clashes, [12]);
  assert.deepEqual(result.reasons, ['busy', 'uncertain']);
  assert.equal(result.used, 0);
  assert.deepEqual(result.choices[0], {day: THIRD, time: '00:45', startTime: '00:00'});
  assert.equal(slot(v, {...request, day: TOMORROW}).used, 1);
});

test('후보는 요청 시각에서 7일을 넘지 않고 최대 세 개다', () => {
  const v = view();
  v.planning.hours.holidays = [
    TODAY, TOMORROW, THIRD, '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'
  ];
  assert.deepEqual(slot(v, {...request, time: '09:45'}).choices, []);
  assert.deepEqual(slot(v, request).choices, [
    {day: '2026-12-28', time: '10:00', startTime: '09:00'}
  ]);
  v.planning.hours.closed = [0, 1, 2, 3, 4, 5, 6];
  assert.deepEqual(slot(v, request).choices, []);
  assert.deepEqual(slot(view(), {...request, day: '2026-12-01'}).choices, []);
});

test('재고 조회는 실제 날짜와 오늘부터 365일까지의 범위를 검사한다', () => {
  const v = view();
  for (const day of [YESTERDAY, '2027-12-22', '2027-02-29', '2026-13-01', '', null]) {
    fails(() => stockPlan(v, needs(day)));
  }
  const result = {rows: [], missing: [], overdue: [], expiredIds: [], unknownIds: []};
  assert.deepEqual(stockPlan(v, needs(TODAY)), result);
  assert.deepEqual(stockPlan(v, needs('2027-12-21')), result);
  const leap = view([], [], {today: '2028-02-28'});
  assert.deepEqual(stockPlan(leap, needs('2028-02-29')), result);
});

test('오늘부터 제작일 누적 수요, 배합 누락, 기한순 가상 사용량과 잔여 만료량을 계산한다', () => {
  const orders = [
    order(9, '00:30', 60),
    order(2, '12:00', 60, {day: YESTERDAY, flavor: '초코'}),
    order(4, '10:00'),
    order(8, '12:00', 60, {day: TOMORROW, count: 2}),
    order(5, '12:00', 60, {day: THIRD}),
    order(7, '14:00', 60, {day: TOMORROW, flavor: '초코'}),
    order(1, '10:00', 60, {day: YESTERDAY, done: true}),
    order(6, '11:00', 60, {day: '2026-12-25', flavor: '초코'})
  ];
  const late = stored(140, THIRD);
  const early = stored(220, TODAY);
  const old = stored(60, YESTERDAY);
  const unknown = stored(70, '');
  const other = stored(10, YESTERDAY, {unit: 'kg'});
  const mid = stored(80, TOMORROW);
  const milk = stored(180, THIRD, {name: '우유', unit: 'ml'});
  const v = view(orders, [late, early, old, unknown, other, mid, milk]);
  v.materials.reverse();
  const before = structuredClone(v);

  assert.deepEqual(stockPlan(v, needs(TODAY)), {
    rows: [
      {name: '딸기', unit: 'g', need: 100, stock: 570, used: 100,
        short: 0, expired: 60, firstShort: ''},
      {name: '우유', unit: 'ml', need: 30, stock: 180, used: 30,
        short: 0, expired: 0, firstShort: ''}
    ],
    missing: [], overdue: [2, 9], expiredIds: [old.id, other.id], unknownIds: [unknown.id]
  });

  const result = stockPlan(v, needs(THIRD));
  assert.deepEqual(result, {
    rows: [
      {name: '딸기', unit: 'g', need: 400, stock: 570, used: 320,
        short: 80, expired: 180, firstShort: THIRD},
      {name: '우유', unit: 'ml', need: 120, stock: 180, used: 120,
        short: 0, expired: 0, firstShort: ''}
    ],
    missing: [7], overdue: [2, 9],
    expiredIds: [early.id, old.id, other.id], unknownIds: [unknown.id]
  });
  const next = stockPlan(v, needs('2026-12-24'));
  assert.equal(next.rows[1].expired, 60);
  assert.deepEqual(next.expiredIds, [early.id, old.id, other.id, milk.id]);
  assert.deepEqual(v, before);
  assert.deepEqual(stockPlan(v, needs(THIRD)), result);
});

test('과거 제작분은 별도로 알리고 어제 만료된 재고를 사용하지 않는다', () => {
  const expired = stored(100, YESTERDAY);
  const unknown = stored(100, '');
  const v = view([
    order(3, '10:00', 60, {day: YESTERDAY}),
    order(1, '10:00', 60, {day: TOMORROW})
  ], [expired, unknown]);
  const result = stockPlan(v, needs(TOMORROW));
  assert.deepEqual(result.overdue, [3]);
  assert.deepEqual(result.rows[0], {
    name: '딸기', unit: 'g', need: 100, stock: 200, used: 0,
    short: 100, expired: 100, firstShort: TOMORROW
  });
  assert.deepEqual(result.rows[1], {
    name: '우유', unit: 'ml', need: 30, stock: 0, used: 0,
    short: 30, expired: 0, firstShort: TOMORROW
  });
  assert.deepEqual(result.expiredIds, [expired.id]);
  assert.deepEqual(result.unknownIds, [unknown.id]);
});

test('단위별로 분리하고 수요가 없는 재료도 기한 경고에는 포함한다', () => {
  const g = stored(50, TODAY);
  const kg = stored(2, THIRD, {unit: 'kg'});
  const old = stored(15, YESTERDAY, {name: '버터'});
  const unknown = stored(20, '', {name: '설탕'});
  const v = view([], [g, kg, old, unknown]);
  v.materials = [{
    day: TODAY, missing: [], totals: [
      {name: '딸기', unit: 'g', amount: 100},
      {name: '딸기', unit: 'kg', amount: 1}
    ]
  }];
  assert.deepEqual(stockPlan(v, needs(TOMORROW)), {
    rows: [
      {name: '딸기', unit: 'g', need: 100, stock: 50, used: 50,
        short: 50, expired: 0, firstShort: TODAY},
      {name: '딸기', unit: 'kg', need: 1, stock: 2, used: 1,
        short: 0, expired: 0, firstShort: ''}
    ],
    missing: [], overdue: [], expiredIds: [old.id], unknownIds: [unknown.id]
  });
});

test('픽업일 합계와 날짜별 누적 수요의 안전 정수 초과를 거부한다', () => {
  const v = view();
  v.orders = [
    order(1, '10:00', 60, {count: Number.MAX_SAFE_INTEGER, done: true}),
    order(2, '11:00')
  ];
  fails(() => slot(v, request), 'LIMIT');
  v.orders = [];
  const group = (day, amount) => ({
    day, missing: [], totals: [{name: '딸기', unit: 'g', amount}]
  });
  v.materials = [group(TODAY, Number.MAX_SAFE_INTEGER), group(TOMORROW, 1)];
  fails(() => stockPlan(v, needs(TOMORROW)), 'LIMIT');
  v.materials = [group(TODAY, Number.MAX_SAFE_INTEGER + 1)];
  fails(() => stockPlan(v, needs(TODAY)), 'LIMIT');
});

test('큰 누락 목록도 인수 펼치기 없이 처리하고 원본 순서를 유지한다', () => {
  const missing = Array.from({length: 150_000}, (_, i) => 150_000 - i);
  const v = view();
  v.materials = [{day: TODAY, totals: [], missing}];
  const result = stockPlan(v, needs(TODAY));
  assert.equal(result.missing.length, 150_000);
  assert.equal(result.missing[0], 1);
  assert.equal(result.missing.at(-1), 150_000);
  assert.equal(missing[0], 150_000);
  assert.equal(missing.at(-1), 1);
});
