'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('../../tests/lib/큰견줌.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {EventEmitter} = require('node:events');
const {Worker} = require('node:worker_threads');
const {shopBook, exportCopy, reviewCopy, importCopy} = require('../src/estimate-shop-book.cjs');
const {createEstimateWindow} = require('../src/estimate-window.cjs');

const valid = () => true;
const now = new Date(2028, 1, 29, 12, 30);
const spec = {day: '2028-03-01', time: '00:15', minutes: 45, flavor: '딸기', size: '1호', count: 2, lettering: true};
const add = {op: 'add', spec, code: '', link: 'new', consent: true};
const starter = {op: 'starter', industry: 'nail', base: 35000, price: 1500};
const recall = code => ({op: 'recall', code, consent: true, same: true});
const note = {preferences: ['포장 최소화', '간단한 안내'], cautions: ['수량 재확인']};
const none = {preferences: [], cautions: []};
const remember = (code, values = note) => ({...recall(code), op: 'remember', ...values});
const digest = code => createHash('sha256').update(code).digest('hex');
function changeMember() {
  let checks = 0;
  return () => ++checks === 1;
}

function shop(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-support-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const dir = path.join(root, 'one');
  const file = path.join(dir, 'shop-book.sqlite');
  const read = () => shopBook(dir, {op: 'read'}, valid, now);
  const act = (x, current = valid) => shopBook(dir, {revision: read().revision, ...x}, current, now);
  function refuse(x, code, current) {
    const before = read();
    assert.throws(() => act(x, current), {code});
    assert.deepEqual(read(), before);
  }
  function sql(fn) {
    const db = new DatabaseSync(file);
    try { return fn(db); } finally { db.close(); }
  }
  const hasTable = () => sql(db => !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='service_notes'").get());
  const notes = () => sql(db => db.prepare('SELECT * FROM service_notes').all());
  function complete(code) {
    const row = act(code ? {...add, link: 'existing', code} : add).orders.at(-1);
    act({op: 'done', id: row.id, done: true});
    return row;
  }
  return {root, dir, file, read, act, refuse, sql, hasTable, notes, complete};
}

test('다섯 업종의 단가와 옵션을 계산하고 보낸 견적은 복원 후에도 같은 금액이다', t => {
  const {root, dir, read, act} = shop(t);
  const presets = [
    ['cake', '딸기', '1호', '토퍼', 8, 42000, 1000],
    ['flower', '장미다발', '중형', '포장', 0, 0, 0],
    ['nail', '단색젤', '기본', '아트', 0, 35000, 1500],
    ['photo', '증명사진', '기본', '인화1장추가', 0, 100_000_000, 10_000_000],
    ['cup', '각인컵', '기본', '선물포장', 5, 16000, 500]
  ];
  for (const [industry, flavor, size, name, free, base, price] of presets) {
    const before = read();
    const saved = act({op: 'starter', industry, base, price});
    assert.notEqual(saved.revision, before.revision);
    assert.deepEqual(saved.catalog.at(-1), {flavor, size, base, free, per: 0, recipe: [], extras: [{name, price}]});
    assert.deepEqual(saved.orders, []);
    assert.deepEqual(saved.changes, []);
    assert.deepEqual(saved.samples, []);
  }
  const menus = read();
  assert.deepEqual(menus.custom.menus, ['장미다발', '단색젤', '증명사진', '각인컵']);
  assert.deepEqual(menus.custom.addons, ['아트', '인화1장추가', '선물포장']);
  assert.deepEqual(menus.sizes.slice(-2), ['중형', '기본']);
  for (const [, flavor, size, name, free, base, price] of presets) {
    const row = act({...add, spec: {...spec, flavor, size}, link: 'none', consent: false}).orders.at(-1);
    const {estimate, revision} = act({op: 'calc', flavor, size, count: 2, letters: 10, extras: [name]});
    assert.equal(read().revision, revision);
    assert.deepEqual([estimate.free, estimate.letterWon, estimate.totalWon], [free, 0, 2 * (base + price)]);
    const saved = act({op: 'sent', id: row.id, estimate});
    assert.deepEqual(saved.accounts.at(-1).last.estimate, estimate);
    act({op: 'done', id: row.id, done: true});
  }
  const original = read();
  const payload = exportCopy(dir, original.revision, valid);
  assert.equal(payload.data.version, 3);
  assert.equal(reviewCopy(payload).quotes, 5);
  const restored = importCopy(path.join(root, 'restored'), '0', payload, valid);
  for (const key of ['custom', 'catalog', 'accounts', 'orders', 'changes']) assert.deepEqual(restored[key], original[key]);
  for (const change of [
    d => d.menus.push('장미다발케이크'), d => d.addons.push('인화2장추가'),
    d => d.catalog.push(d.catalog[0]), d => d.catalog[3].extras[0].price++,
    d => d.quotes[3].estimate.extras[0].price++
  ]) {
    const bad = structuredClone(payload);
    change(bad.data);
    assert.throws(() => reviewCopy(bad), {code: 'BACKUP_OPEN'}, String(change));
  }
});

test('잘못된 업종, 단가, 임의 라벨과 지난 판을 거절하고 재시작 후에도 수동 가격을 덮지 않는다', t => {
  const {act, refuse, read} = shop(t);
  for (const industry of ['toString', '__proto__', '기타', ['cake'], null]) refuse({...starter, industry}, 'RATE');
  for (const key of ['base', 'price']) {
    for (const value of [-1, 1.1, '0', null, NaN, Infinity, key === 'base' ? 100000001 : 10000001]) {
      refuse({...starter, [key]: value}, 'RATE');
    }
  }
  refuse({...starter, revision: 0}, 'VALUE');
  refuse({...starter, flavor: '임의 이름'}, 'VALUE');
  refuse({op: 'label', kind: 'menu', name: '단색젤케이크'}, 'RATE');
  refuse({op: 'label', kind: 'addon', name: '선물아트'}, 'RATE');
  const initial = act(starter);
  refuse({...starter, revision: '0'}, 'STALE');
  refuse(starter, 'RATE');
  const manual = {...initial.catalog[0], base: 51000, per: 700, extras: []};
  act({op: 'rate', rate: manual});
  refuse({...starter, price: 0}, 'RATE');
  assert.deepEqual(read().catalog, [manual]);
  act({op: 'rate', rate: {...manual, size: '중형'}});
  act({op: 'dropRate', flavor: '단색젤', size: '기본'});
  assert.equal(act(starter).catalog.length, 2);
  assert.deepEqual(read().custom.addons, ['아트']);
});

test('라벨 한도에서 필요한 항목만 추가하며 옵션이 가득 차면 메뉴도 남기지 않는다', t => {
  const {read, act, refuse} = shop(t);
  const {menuFirst, addonFirst} = read().custom;
  act({op: 'label', kind: 'addon', name: '선물포장'});
  for (const first of addonFirst.slice(0, 11)) act({op: 'label', kind: 'addon', name: first + '장식'});
  refuse(starter, 'FULL');
  const cup = {...starter, industry: 'cup'};
  act(cup);
  const names = menuFirst.flatMap(first => ['타르트','쉬폰','무스'].map(last => first + last));
  for (const name of names.slice(0, 99)) act({op: 'label', kind: 'menu', name});
  refuse({...starter, industry: 'flower'}, 'FULL');
  act({...starter, industry: 'cake'});
  act({op: 'dropRate', flavor: '각인컵', size: '기본'});
  const {custom, catalog} = act(cup);
  assert.deepEqual([custom.menus.length, custom.addons.length, catalog.length], [100, 12, 2]);
});

test('빈 원장에 두 창이 동시에 등록하면 먼저 저장한 단가만 남는다', async t => {
  const {dir, read, refuse} = shop(t);
  const source = require.resolve('../src/estimate-shop-book.cjs');
  const gate = new Int32Array(new SharedArrayBuffer(4));
  const start = base => new Promise((resolve, reject) => {
    const worker = new Worker(`
      const {parentPort, workerData: {dir, source, gate, input}} = require('node:worker_threads');
      const {shopBook} = require(source);
      if (Atomics.add(gate, 0, 1) === 0) Atomics.wait(gate, 0, 1, 5000);
      else Atomics.notify(gate, 0);
      try { parentPort.postMessage(shopBook(dir, input, () => true).catalog[0].base); }
      catch (error) { parentPort.postMessage(error.code); }
    `, {eval: true, workerData: {dir, source, gate, input: {...starter, revision: '0', base}}});
    worker.once('error', reject);
    worker.once('message', resolve);
  });
  const results = await Promise.all([start(31000), start(42000)]);
  const {catalog} = read();
  assert.equal(catalog.length, 1);
  assert.deepEqual(results.sort(), [catalog[0].base, 'STALE']);
  refuse(starter, 'RATE');
});

test('완료 이력과 두 확인이 매번 필요하며 빈 장부와 구판에서 조회는 파일이나 표를 만들지 않는다', t => {
  const {act, read, file, refuse, hasTable} = shop(t);
  refuse(recall('222222222222'), 'NOT_FOUND');
  assert.equal(fs.existsSync(file), false);
  const {orders: [{id, code}]} = act(add);
  for (const x of [remember(code), recall(code)]) refuse(x, 'NOT_FOUND');
  const done = act({op: 'done', id, done: true});
  const before = fs.readFileSync(file);
  assert.deepEqual(act(recall(code)), {...done, serviceNote: none});
  큰견줌(fs.readFileSync(file), before);
  for (const x of [remember(code), recall(code)]) {
    refuse({...x, code: 'invalid'}, 'VALUE');
    refuse({...x, revision: '0'}, 'STALE');
    refuse({...x, revision: 0}, 'VALUE');
    for (const field of ['consent', 'same']) {
      const missing = {...x};
      delete missing[field];
      refuse(missing, 'VALUE');
      for (const value of [false, 1, 'true']) refuse({...x, [field]: value}, 'CONSENT');
    }
    refuse({...x, memo: '자유 입력'}, 'VALUE');
  }
  assert.equal(hasTable(), false);
  assert.deepEqual(read(), done);
});

test('허용된 문구만 중복 없이 저장하며 일반 조회와 이력에 남기지 않고 빈 배열 두 개로 삭제한다', t => {
  const {read, act, refuse, complete, notes, sql} = shop(t);
  const {code} = complete();
  const before = read();
  const body = () => sql(db => db.prepare('SELECT body FROM shop').get().body);
  const original = body();
  const all = {
    preferences: ['포장 최소화', '자세한 안내', '선물용 포장', '간단한 안내'],
    cautions: ['시간 재확인', '문구 재확인', '수량 재확인', '옵션 재확인']
  };
  const saved = act(remember(code, all));
  assert.notEqual(saved.revision, before.revision);
  assert.deepEqual(saved, {...before, revision: saved.revision});
  assert.deepEqual(read(), saved);
  assert.equal(body(), original);
  assert.equal(notes().length, 1);
  assert.equal(notes()[0].hash, digest(code));
  assert.ok(!JSON.stringify(notes()).includes(code));
  assert.deepEqual(act(recall(code)), {...saved, serviceNote: all});
  for (const field of ['preferences', 'cautions']) {
    const first = all[field][0];
    for (const bad of [null, first, {}, [1], ['기타'], [first, first], [...all[field], first],
      new Array(1), Object.assign([first], {text: '메모'}), [field === 'preferences' ? '문구 재확인' : '간단한 안내']]) {
      refuse({...remember(code), [field]: bad}, 'VALUE');
    }
  }
  assert.deepEqual(act(recall(code)).serviceNote, all);
  const replacement = {preferences: [], cautions: ['옵션 재확인']};
  const changed = act(remember(code, replacement));
  assert.deepEqual(act(recall(code)), {...changed, serviceNote: replacement});
  assert.equal(notes().length, 1);
  refuse({...remember(code), revision: saved.revision}, 'STALE');
  const erased = act(remember(code, none));
  assert.deepEqual(notes(), []);
  assert.deepEqual(act(recall(code)), {...erased, serviceNote: none});
  assert.equal(body(), original);
});

test('다른 완료 건이 있으면 유지하고 마지막 완료를 되돌리면 미완료 주문이나 재완료로 되살리지 않는다', t => {
  const {act, complete, notes, refuse} = shop(t);
  const first = complete();
  const {id, code} = complete(first.code);
  const pending = act({...add, link: 'existing', code}).orders.at(-1);
  act(remember(code));
  act({op: 'delete', id: first.id});
  refuse({op: 'cancel', id}, 'VALUE');
  const undo = {op: 'done', id, done: false};
  refuse(undo, 'OVERLAP');
  assert.deepEqual(act(recall(code)).serviceNote, note);
  act({...undo, overlap: [pending.number]});
  assert.deepEqual(notes(), []);
  refuse(recall(code), 'NOT_FOUND');
  refuse(remember(code), 'NOT_FOUND');
  act({op: 'done', id, done: true});
  assert.deepEqual(act(recall(code)).serviceNote, none);
  act(remember(code));
  act({op: 'cancel', id: pending.id});
  assert.deepEqual(act(recall(code)).serviceNote, note);
  act(undo);
  act({op: 'cancel', id});
  const resumed = act({op: 'resume', id});
  assert.equal(resumed.orders[0].code, null);
  assert.deepEqual(notes(), []);
  refuse(recall(code), 'NOT_FOUND');
});

test('연결 해제와 마지막 주문 삭제는 해당 정보만 제거하고 늦은 저장과 조회를 거절한다', t => {
  const {act, refuse, notes, complete} = shop(t);
  const a = complete(), b = complete();
  act(remember(a.code));
  const {revision} = act(remember(b.code, {preferences: ['선물용 포장'], cautions: []}));
  const forgotten = act({op: 'forget', code: a.code});
  assert.deepEqual(notes().map(n => n.hash), [digest(b.code)]);
  assert.ok(!JSON.stringify(forgotten).includes(a.code));
  for (const x of [remember(a.code), recall(a.code)]) {
    refuse({...x, revision}, 'STALE');
    refuse(x, 'NOT_FOUND');
  }
  assert.deepEqual(act(recall(b.code)).serviceNote.preferences, ['선물용 포장']);
  act({op: 'delete', id: a.id});
  act({op: 'cash', id: b.id, received: 0});
  refuse({op: 'delete', id: b.id}, 'VALUE');
  assert.equal(notes().length, 1);
  assert.equal(act({op: 'delete', id: b.id, ack: true}).empty, true);
  assert.deepEqual(notes(), []);
  refuse(remember(b.code), 'NOT_FOUND');
});

test('구판에서 완료만 되돌려 남은 정보는 재완료 때 복구하지 않는다', t => {
  const {act, complete, notes, sql} = shop(t);
  const {code, id} = complete();
  act(remember(code));
  const [orphan] = notes();
  act({op: 'done', id, done: false});
  sql(db => db.prepare('INSERT INTO service_notes(hash, preferences, cautions) VALUES(?,?,?)')
    .run(orphan.hash, orphan.preferences, orphan.cautions));
  act({op: 'done', id, done: true});
  assert.deepEqual(notes(), []);
  assert.deepEqual(act(recall(code)).serviceNote, none);
});

test('회원이 바뀌면 메뉴와 표 생성, 정보 수정, 조회, 연결 해제를 취소하고 이전 판을 지킨다', t => {
  const {act, refuse, hasTable, complete} = shop(t);
  refuse(starter, 'AUTH_CHANGED', changeMember());
  const {id, code} = complete();
  refuse(remember(code), 'AUTH_CHANGED', changeMember());
  assert.equal(hasTable(), false);
  act(remember(code));
  for (const x of [starter, recall(code), remember(code, none), remember(code, {preferences: ['자세한 안내'], cautions: []}),
    {op: 'done', id, done: false}, {op: 'forget', code}, {op: 'delete', id}]) {
    refuse(x, 'AUTH_CHANGED', changeMember());
    assert.deepEqual(act(recall(code)).serviceNote, note);
  }
});

test('백업과 미리보기에서 연결과 단골 정보를 빼고 복원할 때 빈 장부에 남아 있던 정보도 지운다', t => {
  const {dir, act, read, complete, notes, sql, refuse} = shop(t);
  const {code, id} = complete();
  const saved = act(remember(code));
  const payload = exportCopy(dir, saved.revision, valid);
  const preview = reviewCopy(payload);
  for (const value of [saved, payload, preview]) {
    assert.doesNotMatch(JSON.stringify(value), /serviceNote|preferences|cautions|포장 최소화|수량 재확인/);
  }
  assert.ok(!JSON.stringify(payload).includes(code));
  assert.ok(!JSON.stringify(payload).includes(digest(code)));
  assert.equal(payload.data.orders[0].consented, null);
  for (const field of [{serviceNote: note}, {preferences: note.preferences}, {cautions: note.cautions}]) {
    const bad = structuredClone(payload);
    Object.assign(bad.data, field);
    assert.throws(() => reviewCopy(bad), {code: 'BACKUP_OPEN'});
  }
  assert.throws(() => importCopy(dir, saved.revision, payload, valid), {code: 'NOT_EMPTY'});
  assert.deepEqual(act(recall(code)).serviceNote, note);
  const [orphan] = notes();
  const empty = act({op: 'delete', id});
  assert.equal(empty.empty, true);
  assert.deepEqual(notes(), []);
  // 구판에서 주문만 지워 독립 표에 이전 행이 남은 상황을 재현한다.
  sql(db => db.prepare('INSERT INTO service_notes(hash, preferences, cautions) VALUES(?,?,?)')
    .run(orphan.hash, orphan.preferences, orphan.cautions));
  refuse(recall(code), 'NOT_FOUND');
  assert.throws(() => importCopy(dir, empty.revision, payload, changeMember()), {code: 'AUTH_CHANGED'});
  assert.deepEqual(read(), empty);
  assert.deepEqual(notes(), [orphan]);
  const restored = importCopy(dir, empty.revision, payload, valid);
  assert.equal(restored.orders[0].code, null);
  assert.equal(restored.orders[0].consented, null);
  assert.equal(Object.hasOwn(restored, 'serviceNote'), false);
  assert.deepEqual(notes(), []);
  refuse(remember(code), 'NOT_FOUND');
});

test('견적 IPC는 창과 로그인 세대가 바뀌면 이전 요청과 늦게 도착한 단골 조회 응답을 폐기한다', async t => {
  const {root} = shop(t);
  let panel, binding = {owner: 'fixture-owner-A', generation: 1};
  const handlers = new Map();
  class Window extends EventEmitter {
    constructor() { super(); panel = this; }
    webContents = {mainFrame: {}, setWindowOpenHandler() {}, on() {}};
    async loadURL(url) { this.webContents.mainFrame.url = url; }
    isDestroyed() { return false; }
    destroy() { this.emit('closed'); }
    show() {}
  }
  const windows = createEstimateWindow({
    BrowserWindow: Window, userData: root, getParent: () => null, getBinding: () => binding,
    ipcMain: {handle: (name, handle) => handlers.set(name, handle)},
    session: {fromPartition: () => ({setPermissionRequestHandler() {}, setPermissionCheckHandler() {},
      webRequest: {onBeforeRequest() {}}})},
    serviceFactory: () => ({opened() {}, close() {}})
  });
  t.after(() => windows.close());
  async function open() {
    windows.sync();
    assert.ok((await windows.open()).ok);
    const event = {sender: panel.webContents, senderFrame: panel.webContents.mainFrame};
    return x => handlers.get('synk:estimate-action')(event, 'shopBook', x);
  }
  const a = await open();
  const created = (await a({...add, revision: '0'})).data;
  const [{id, code}] = created.orders;
  const done = (await a({op: 'done', id, done: true, revision: created.revision})).data;
  const saved = (await a({...remember(code), revision: done.revision})).data;
  const request = {...recall(code), revision: saved.revision};
  const pending = a(request);
  binding = {owner: 'fixture-owner-B', generation: 2};
  const b = await open();
  const denied = await pending;
  assert.equal(denied.code, 'AUTH_CHANGED');
  assert.equal(denied.data, undefined);
  assert.equal((await a({...starter, revision: '0'})).code, 'AUTH_CHANGED');
  assert.equal((await b({...request, revision: '0'})).code, 'NOT_FOUND');
  assert.ok((await b({op: 'read'})).data.empty);
  assert.equal((await b({...starter, revision: '0'})).data.catalog.length, 1);
  binding = {owner: 'fixture-owner-A', generation: 3};
  const reopened = await open();
  assert.equal((await a(request)).code, 'AUTH_CHANGED');
  const result = (await reopened(request)).data;
  assert.deepEqual(result.catalog, []);
  assert.deepEqual(result.serviceNote, note);
});
