'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {fs} = require('../src/write-guard.cjs');
const {shopBook} = require('../src/estimate-shop-book.cjs');
const {sheet} = require('../src/estimate-shop-confirm.cjs');
const math = require('../src/estimate-shop-math.cjs');
const ledger = require('../src/estimate-shop-ledger.cjs');

const menu = {flavor: '딸기', size: '1호'};
const rate = {...menu, base: 32000, free: 3, per: 500, recipe: [],
  extras: [{name: '토퍼', price: 1000}, {name: '생일초', price: 2000}]};
const options = [...math.options, '생일초'];
const calc = {...menu, count: 2, letters: 5, extras: ['생일초', '토퍼']};
const spec = {...menu, count: 2, day: '2028-03-12', time: '09:05', minutes: 30, lettering: true};
const fields = {place: '정문 <A> & B', design: '딸기 장식', policy: '전날까지 변경 가능', letter: '봄 🎂 축'};

function preview(view) {
  return {op: 'confirmPreview', revision: view.revision, id: view.orders[0].id,
    seq: 1, fields: {...fields}};
}

function file(x, format = 'pdf') {
  return {...x, op: 'confirmFile', format, confirmed: true};
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-confirm-'));
  t.after(() => {
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  });
  const valid = () => true;
  const now = new Date(2028, 2, 10, 9, 0, 0);
  const read = () => shopBook(dir, {op: 'read'}, valid, now);
  const act = x => shopBook(dir, {revision: read().revision, ...x}, valid, now);
  act({op: 'label', kind: 'addon', name: '생일초'});
  act({op: 'rate', rate});
  const {orders: [{id}]} = act({op: 'add', spec, link: 'new', consent: true, code: ''});
  const {estimate} = act({op: 'calc', ...calc});
  const view = act({op: 'sent', id, estimate});
  return {act, read, view, id, estimate, x: preview(view)};
}

// 파일 시스템 없이 실제 ledger.report의 계정 구조를 사용한다.
function sample(letters = 5) {
  const current = {...spec, lettering: letters > 0};
  const orders = [{...current, id: randomUUID(), number: 1, done: false, code: 'PRIVATE'}];
  const estimate = math.quote([rate], {...calc, letters}, options);
  const quotes = [{number: 1, seq: 1, at: '2028-03-10T09:00', spec: current, estimate, voidAt: null}];
  const data = {orders, cancelled: [], quotes, changes: [], costs: [], cash: []};
  const view = {...ledger.report(data), orders, cancelled: [], changes: [],
    revision: randomUUID(), options: [...options], catalog: []};
  const x = preview(view);
  if (!letters) x.fields.letter = '';
  return {view, x};
}

test('shopBook 미리보기는 읽기 전용이며 확인서에 허용한 값만 반환한다', t => {
  const {act, read, view, x} = fixture(t);
  const result = act(x);
  const expected = {
    number: view.orders[0].number, seq: 1, day: spec.day, time: spec.time,
    ...menu, count: 2, extras: ['생일초', '토퍼'], lettering: true,
    fields: {...fields}, total: 72000, received: null, balance: null, diff: []
  };
  assert.deepEqual(result.confirmSheet, expected);
  assert.equal(result.revision, view.revision);
  assert.equal(read().revision, view.revision);
  assert.equal(Object.hasOwn(read(), 'confirmSheet'), false);

  for (const format of ['pdf', 'png']) {
    const frozen = Object.freeze({...file(x, format), fields: Object.freeze({...fields})});
    assert.deepEqual(sheet(view, frozen), expected);
  }

  const changed = act({op: 'rate', rate: {...rate, base: 40000}});
  assert.deepEqual(sheet(changed, {...x, revision: changed.revision}), expected);
  assert.throws(() => sheet(changed, file(x)), {code: 'STALE'});
  assert.throws(() => act(x), {code: 'STALE'});
});

test('shopBook 수금 미확인, 0원, 일부 수금, 완납, 과납을 구분한다', t => {
  const {act, id, view, x} = fixture(t);
  const unknown = sheet(view, x);
  assert.equal(unknown.received, null);
  assert.equal(unknown.balance, null);
  for (const received of [0, 20000, 72000, 73000]) {
    const next = act({op: 'cash', id, received});
    const request = {...x, revision: next.revision};
    const result = act(request).confirmSheet;
    assert.equal(result.received, received);
    assert.equal(result.balance, 72000 - received);
    assert.deepEqual(sheet(next, file(request)), result);
  }
});

test('shopBook 같은 금액의 픽업 시각 변경도 재발송 전까지 거절한다', t => {
  const {act, id, estimate, x} = fixture(t);
  const edited = act({op: 'edit', id, spec: {...spec, time: '10:05'}});
  assert.equal(edited.accounts[0].stale, true);
  assert.throws(() => act({...x, revision: edited.revision}), {code: 'QUOTE'});

  const resent = act({op: 'sent', id, estimate});
  const request = {...x, revision: resent.revision, seq: 2};
  assert.throws(() => sheet(resent, {...request, seq: 1}), {code: 'QUOTE'});
  const result = act(request).confirmSheet;
  assert.equal(result.total, estimate.totalWon);
  assert.deepEqual(result.diff, [{key: 'time', before: '09:05', after: '10:05'}]);

  const {estimate: other} = act({op: 'calc', ...calc, extras: []});
  const third = act({op: 'sent', id, estimate: other});
  assert.throws(() => sheet(third, {...request, revision: third.revision}), {code: 'QUOTE'});
  const voided = act({op: 'voidSent', id, seq: 3});
  const restored = {...request, revision: voided.revision};
  assert.throws(() => sheet(voided, {...restored, seq: 3}), {code: 'QUOTE'});
  assert.deepEqual(sheet(voided, restored), result);

  const cancelled = act({op: 'cancel', id});
  assert.throws(() => sheet(cancelled, {...request, revision: cancelled.revision}), {code: 'CANCELLED'});
});

test('shopBook 유효한 보낸 견적이 남지 않으면 거절한다', t => {
  const {act, id, x} = fixture(t);
  const view = act({op: 'voidSent', id, seq: 1});
  assert.throws(() => act({...x, revision: view.revision}), {code: 'QUOTE'});
});

test('요청 종류와 필드의 자체 키, 자료형, 승인 여부를 엄격히 검사한다', () => {
  const {view, x} = sample();
  const save = file(x);
  const missing = {...x};
  delete missing.revision;
  const hidden = Object.defineProperty({...x}, 'hidden', {value: true});
  const getter = Object.defineProperty({...x}, 'seq', {get() { throw new Error('getter'); }});
  const invalid = [
    null, [], {}, missing, hidden, getter, Object.assign(Object.create({}), x),
    {...x, [Symbol('extra')]: true}, {...x, op: 'read'}, {...x, shop: '상점'},
    {...x, format: 'pdf'}, {...x, confirmed: true}, {...x, op: 'confirmFile'},
    {...x, revision: ''}, {...x, revision: null}, {...x, id: 'bad'},
    {...x, seq: 0}, {...x, seq: 1.5}, {...x, seq: '1'}, {...x, seq: 2 ** 53},
    {...x, fields: null}, {...x, fields: []}, {...x, fields: {...fields, shop: '상점'}},
    {...x, fields: {...fields, [Symbol('extra')]: true}},
    {...save, format: 'PDF'}, {...save, format: 'jpg'}, {...save, confirmed: false},
    {...save, confirmed: 1}, {...save, op: 'confirmPreview'}, {...save, memo: '원문'}
  ];
  for (const value of invalid) {
    assert.throws(() => sheet(view, value), {code: 'PDF_INPUT'});
  }
  for (const key of Object.keys(fields)) {
    const partial = {...fields};
    delete partial[key];
    assert.throws(() => sheet(view, {...x, fields: partial}), {code: 'PDF_INPUT'});
  }
  const reordered = {letter: fields.letter, policy: fields.policy, design: fields.design, place: fields.place};
  assert.deepEqual(sheet(view, {...x, fields: reordered}).fields, fields);
});

test('한 줄 필수값과 코드 포인트 길이의 경계를 검사하고 HTML 원문을 유지한다', () => {
  const {view, x} = sample();
  const run = patch => sheet(view, {...x, fields: {...fields, ...patch}});
  for (const [key, max] of [['place', 48], ['design', 80], ['policy', 100]]) {
    const value = '🎂'.repeat(max);
    assert.equal(run({[key]: value}).fields[key], value);
    for (const bad of [value + '가', '', '   ', null, 3, {}, ['가']]) {
      assert.throws(() => run({[key]: bad}), {code: 'PDF_INPUT'});
    }
  }
  for (const ch of ['\n', '\r', '\t', '\0', '\u007f', '\u0085', '\u2028', '\u2029',
    '\u200b', '\u200d', '\u202e', '\u2066', '\ufeff', '\u034f', '\u3164', '\u2800', '\ud800']) {
    for (const key of Object.keys(fields)) {
      assert.throws(() => run({[key]: `가${ch}나다라`}), {code: 'PDF_INPUT'});
    }
  }
  assert.equal(run({}).fields.place, fields.place);
});

test('레터링은 공백과 결합 문자를 포함한 코드 포인트 수가 견적과 일치해야 한다', () => {
  for (const letter of ['봄 🎂 축', ' 가🎂나 ', 'A\u0301🎂', '🎂'.repeat(40), '❤️', '❤\ufe0e']) {
    const {view, x} = sample([...letter].length);
    x.fields.letter = letter;
    assert.equal(sheet(view, x).fields.letter, letter);
  }
  const {view, x} = sample();
  for (const letter of ['', '     ', '가나다라', '가나다라마바', '가\ufe0f나다라', '❤️\ufe0f다라', null, 5]) {
    assert.throws(() => sheet(view, {...x, fields: {...fields, letter}}), {code: 'PDF_INPUT'});
  }
  const long = sample(41);
  long.x.fields.letter = '가'.repeat(41);
  assert.throws(() => sheet(long.view, long.x), {code: 'PDF_INPUT'});

  const plain = sample(0);
  assert.equal(sheet(plain.view, plain.x).fields.letter, '');
  for (const letter of ['가', ' ', null]) {
    plain.x.fields.letter = letter;
    assert.throws(() => sheet(plain.view, plain.x), {code: 'PDF_INPUT'});
  }
});

test('해당 주문의 최신 edit 전후만 원래 자료형으로 비교하고 내부 필드를 제외한다', () => {
  const {view, x} = sample();
  const before = {...spec, day: '2028-03-11', time: '08:00', flavor: '초코',
    size: '2호', count: 1, minutes: 50, lettering: false, code: 'PRIVATE'};
  const edit = {number: 1, kind: 'edit', before, after: {...spec, memo: 'PRIVATE'}};
  view.changes = [
    {number: 1, kind: 'done', before: spec, after: spec},
    {number: 2, kind: 'edit', before: spec, after: before},
    edit,
    {number: 1, kind: 'edit', before: spec, after: before}
  ];
  const result = sheet(view, x);
  assert.deepEqual(result.diff, [
    {key: 'day', before: '2028-03-11', after: '2028-03-12'},
    {key: 'time', before: '08:00', after: '09:05'},
    {key: 'flavor', before: '초코', after: '딸기'},
    {key: 'size', before: '2호', after: '1호'},
    {key: 'count', before: 1, after: 2},
    {key: 'lettering', before: false, after: true}
  ]);
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
  edit.before = {...spec, minutes: 45};
  assert.deepEqual(sheet(view, x).diff, []);
});

test('revision, 주문 소속, 최신 유효 견적과 실제 주문 명세를 다시 대조한다', () => {
  const {view, x} = sample();
  assert.throws(() => sheet(view, {...x, revision: randomUUID()}), {code: 'STALE'});
  assert.throws(() => sheet(view, {...x, id: randomUUID()}), {code: 'NOT_FOUND'});
  assert.throws(() => sheet(view, {...x, seq: 2}), {code: 'QUOTE'});

  for (const change of [
    v => { v.accounts = []; },
    v => { v.accounts[0].number = 2; },
    v => { v.accounts[0].last = null; },
    v => { v.accounts[0].stale = true; },
    v => { v.accounts[0].last.number = 2; },
    v => { v.accounts[0].last.voidAt = '2028-03-10T09:10'; },
    v => { v.accounts[0].quotes = []; },
    v => { v.accounts[0].quotes.unshift({...v.accounts[0].last, seq: 2}); },
    v => { v.orders[0].time = '10:05'; },
    v => { v.orders[0].minutes++; },
    v => { v.orders[0].lettering = false; },
    v => { v.accounts[0].last.estimate.totalWon++; },
    v => { v.accounts[0].last.estimate.letters = -1; },
    v => { v.accounts[0].last.estimate.extras[0].price++; },
    v => { v.accounts[0].last.estimate.extras[0].name = '없는 옵션'; },
    v => { v.accounts[0].balance = 0; },
    v => { v.accounts[0].received = 1000; },
    v => { v.changes = [{number: 1, kind: 'edit', before: null, after: spec}]; }
  ]) {
    const copy = structuredClone(view);
    change(copy);
    assert.throws(() => sheet(copy, x), {code: 'QUOTE'});
  }
  for (const received of [-1, 0.5, NaN, Infinity, '0', 1_000_000_000_001]) {
    const copy = structuredClone(view);
    Object.assign(copy.accounts[0], {received, balance: 72000 - received});
    assert.throws(() => sheet(copy, x), {code: 'QUOTE'});
  }
});

test('입력과 장부를 변경하지 않으며 반환한 배열과 필드도 독립적이다', () => {
  const {view, x} = sample();
  const original = structuredClone({view, x});
  const result = sheet(view, x);
  result.fields.place = '수정';
  result.extras.length = 0;
  result.diff.push({key: 'count', before: 1, after: 2});
  assert.deepEqual({view, x}, original);
  assert.deepEqual(sheet(view, x).extras, calc.extras);
  assert.deepEqual(sheet(view, x).diff, []);
});
