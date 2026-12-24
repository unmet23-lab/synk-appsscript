'use strict';
// 솔리오 장부의 읽기 일꾼과, 큰 파일을 읽는 사이에 사장님이 하신 일. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Worker} = require('node:worker_threads');
const {createReader, PAGE} = require('../src/solio-tax-reader.cjs');
const {createSolioTax} = require('../src/solio-tax-desktop.cjs');
const F = require('./helpers/solio-tax-files.cjs');

const how = (name, more) => ({name, my: '', shop: '', maps: {}, pick: null, file: 'f1', ...more});
const many = n => F.csv(F.cardSales(Array.from({length: n}, (_, i) => [`2026-${String(7 + i % 5).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`, `1${i % 10}:${String(i % 60).padStart(2, '0')}:00`, '신한카드', String(10000000 + i), 11000 + i % 7 * 1100])));
const settle = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

test('일꾼이 읽은 것과 바로 읽은 것이 같고, 줄은 천 줄씩 묶어 온다', async t => {
  const far = createReader({small: 0}), near = createReader({small: Infinity}); t.after(() => { far.close(); near.close(); });
  for (const [name, text] of [['카드매출내역', many(2300)], ['거래내역조회', F.csv(F.bank([['2026-07-06 09:00', '만든빌딩', 550000, 0, 900000]]))]]) {
    const bytes = Buffer.from(text), [a, b] = await Promise.all([far.read(bytes, how(name)), near.read(bytes, how(name))]);
    assert.equal(a.ok, true); assert.equal(JSON.stringify(a) === JSON.stringify(b), true); assert.equal(a.pages.length, Math.ceil(a.rows.length / PAGE)); assert.equal(bytes.toString() === text, true, '보낸 바이트는 본체에 그대로 남는다');
  }
  assert.equal((await far.read(Buffer.from(many(2300)), how('카드매출내역'))).rows.length, 2300);
});
test('못 읽는 파일은 까닭을 붙여 돌려보내고 다음 파일은 그대로 읽는다', async t => {
  const r = createReader({small: 0}); t.after(() => r.close()); const good = Buffer.from(many(3));
  const bad = r.read(Buffer.from('PK\x03\x04 깨진 엑셀'), how('x')), next = r.read(good, how('카드매출내역'));
  await assert.rejects(bad, e => typeof e.code === 'string'); assert.equal((await next).rows.length, 3);
});
test('너무 오래 걸리면 그만두고, 닫으면 읽던 것과 기다리던 것을 모두 돌려보낸다', async t => {
  const slow = createReader({small: 0, wait: 1}); t.after(() => slow.close()); await assert.rejects(slow.read(Buffer.from(many(4000)), how('카드매출내역')), {code: 'UNREAD'});
  const r = createReader({small: 0}), all = Promise.allSettled([r.read(Buffer.from(many(4000)), how('카드매출내역')), r.read(Buffer.from(many(3)), how('카드매출내역'))]); await settle(); r.close();
  assert.deepEqual((await all).map(x => x.reason?.code), ['DATA_DELETING', 'DATA_DELETING']); await assert.rejects(r.read(Buffer.from('a'), how('x')), {code: 'DATA_DELETING'});
});

/* 일꾼에게 보내는 파일을 붙잡아 둔다. 「읽는 사이」가 컴퓨터 빠르기에 달리지 않게 한다. hold(n): n개까지는 보내고 그다음부터 붙잡는다 */
const send = Worker.prototype.postMessage, gate = {left: Infinity, held: []};
Worker.prototype.postMessage = function (...a) { if (gate.left > 0) { gate.left--; return send.apply(this, a); } gate.held.push(() => send.apply(this, a)); };
const hold = (n = 0) => { gate.left = n; }, go = () => { gate.left = Infinity; for (const f of gate.held.splice(0)) f(); };
/* 모든 파일을 일꾼에게 맡기는 장부 */
function place(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-tax-read-')), x = {dir, user: 'member-a', generation: 1, down: path.join(dir, 'down')}; fs.mkdirSync(x.down);
  x.put = (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data); return f; };
  x.tax = createSolioTax({userData: path.join(dir, 'ud'), getAuthState: () => (x.user ? {signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: x.generation} : {signedIn: false}), clock: () => new Date(2026, 11, 19, 15), chooseFiles: async () => [], downloads: () => x.down, readProducts: async () => [], onChange: () => {}, timers: null, reading: {small: 0}});
  t.after(() => { gate.left = Infinity; gate.held = []; x.tax.close(); fs.rmSync(dir, {recursive: true, force: true}); });
  x.act = (what, v) => x.tax.act({do: what, ...v});
  /* 읽기가 시작될 때까지 기다린다. 일꾼은 아직 답을 주지 않았다 */
  x.started = async () => { let s; while (!(s = await x.tax.snapshot()).reading) await settle(1); await settle(); return s; };
  return x;
}
/* 알아본 시트와 칸을 여쭐 시트가 함께 든 파일. 다시 넣으시면 마저 읽는다 */
const mixed = () => F.xls([F.cardSales([['2026-07-08', '11:00', '신한카드', '2', 220000]]), [['거래일자', '적요', '거래금액'], ['2026-07-03', '박가상', '50000'], ['2026-07-04', '최가상', '60000']]]);

test('큰 파일을 읽는 동안에도 장부를 쓸 수 있고, 다 읽을 때까지 앞의 장부가 보인다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('거래내역조회.csv', F.csv(F.bank([['2026-11-22 09:00', '박가상', 0, 1100000, 1800000]])))]});
  const before = await x.tax.snapshot(), list = [x.put('카드매출내역.csv', many(3000)), x.put('사업용카드.csv', F.csv(F.bizCards([['2026-07-18', '만든주유소', '222-22-22222', 100000, 10000]])))];
  hold(); const p = x.act('drop', {paths: list}); const during = await x.started();
  assert.equal(during.tally.total, 1); assert.equal(during.now.vat.due, before.now.vat.due);
  const own = await x.act('pick', {group: during.now.asks[0].key, ans: 'own', mark: during.now.asks[0].mark, key: during.now.key}); assert.equal(own.ok, true); assert.equal(own.snap.now.asks[0].pick, 'own', '읽는 사이에 답하신 것은 바로 보인다');
  go(); const done = await p; assert.deepEqual(done.read.map(r => [r.ok, r.added]), [[true, 3000], [true, 1]]); assert.equal(done.snap.reading, null); assert.equal(done.snap.tally.total, 3002); assert.equal(done.snap.tally.lost, 0); assert.equal(done.snap.now.asks.find(q => q.key === during.now.asks[0].key).pick, 'own');
});
test('읽는 사이에 같은 물음의 거래가 더 들어왔으면, 보지 못하신 거래까지 그 답으로 정하지 않는다', async t => {
  const x = place(t), of = (d, g) => F.csv(F.bank([[d + ' 09:00', '박가상', 0, g, 1800000]])), first = (await x.act('drop', {paths: [x.put('통장1.csv', of('2026-11-22', 1100000))]})).snap, q = first.now.asks[0], say = (ans, mark) => x.act('pick', {group: q.key, ans, key: first.now.key, mark});
  hold(1); const p = x.act('drop', {paths: [x.put('통장2.csv', of('2026-11-25', 2200000)), x.put('카드매출내역.csv', many(3000))]}); let s = await x.started(); while (s.reading?.step < 1) { await settle(1); s = await x.tax.snapshot(); }
  // 둘째 통장은 장부에 들었지만 카드 자료를 마저 읽는 중이라, 화면에는 앞의 한 건만 보인다
  assert.equal(s.reading.step, 1); assert.equal(s.now.asks.find(y => y.key === q.key).n, 1); const r = await say('own', q.mark); assert.equal(r.code, 'INVALID'); assert.match(r.message, /다 읽은 다음/);
  go(); const now = (await p).snap.now.asks.find(y => y.key === q.key); assert.deepEqual([now.n, now.pick], [2, '']); assert.equal((await say('own', q.mark)).code, 'INVALID'); assert.equal((await say('own', now.mark)).snap.now.asks.find(y => y.key === q.key).pick, 'own');
});
test('여러 파일을 넣는 사이에 뒤에 읽을 파일을 빼셔도 되살리지 않고, 되돌리시면 그대로 남는다', async t => {
  for (const back of [false, true]) {
    const x = place(t), a = x.put('카드매출내역.csv', many(3000)), b = x.put('거래내역조회.csv', F.csv(F.bank([['2026-11-22 09:00', '박가상', 0, 1100000, 1800000]]))); await x.act('drop', {paths: [b]});
    const id = (await x.tax.ledger({})).rows[0].raws[0].fid; hold(); const p = x.act('drop', {paths: [a, b]}); await x.started(); const out = await x.act('dropFile', {id}); assert.equal(out.ok, true); if (back) assert.equal((await x.act('undo', {token: out.undo})).ok, true);
    go(); const r = await p; assert.deepEqual(r.read.map(y => y.code || 'OK'), ['OK', back ? 'SAME' : 'DROPPED']); assert.equal(r.snap.tally.total, back ? 3001 : 3000);
  }
});
test('한꺼번에 여러 번 누르셔도 모두 적히고, 답은 저마다 그때까지의 장부다', async t => {
  const x = place(t), cars = Array.from({length: 1200}, (_, i) => [`2026-${String(7 + i % 5).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`, '만든주유소', '222-22-22222', 10000 + i, 1000]);
  const s = (await x.act('drop', {paths: [x.put('사업용카드.csv', F.csv(F.bizCards(cars))), x.put('거래내역조회.csv', F.csv(F.bank([['2026-11-22 09:00', '박가상', 0, 1100000, 1800000], ['2026-11-23 09:00', '최가상', 0, 2200000, 4000000]])))]})).snap, key = s.now.key, say = (group, ans) => x.act('pick', {group, ans, key, mark: s.now.asks.find(q => q.key === group).mark});
  const [own, , van, last] = await Promise.all([say('i:박가상', 'own'), x.tax.snapshot(), say('car', 'van'), say('i:최가상', 'own')]);
  assert.deepEqual([own.ok, van.ok, last.ok], [true, true, true]); const end = await x.tax.snapshot(), picks = Object.fromEntries(end.now.asks.map(q => [q.key, q.pick]));
  assert.deepEqual(picks, {'i:박가상': 'own', car: 'van', 'i:최가상': 'own'}); assert.equal(last.snap.now.vat.due, end.now.vat.due);
});
test('읽는 사이에 빼신 파일은 되살리지 않는다', async t => {
  const x = place(t), f = x.put('묶음.xls', mixed()), first = await x.act('drop', {paths: [f]}); assert.equal(first.read[0].ok, true); assert.equal(first.read[0].more, true);
  const id = (await x.tax.ledger({})).rows[0].raws[0].fid; hold(); const again = x.act('drop', {paths: [f]}); await x.started();
  assert.equal((await x.act('dropFile', {id})).ok, true);
  go(); const r = await again; assert.deepEqual(r.read.map(y => [y.ok, y.code]), [[false, 'DROPPED']]); assert.equal(r.snap.tally.total, 0); assert.equal(r.snap.have.reduce((n, h) => n + h.n, 0), 0);
});
test('읽는 사이에 로그인이 바뀌면 어느 계정에도 적지 않는다', async t => {
  const x = place(t); hold(); const p = x.act('drop', {paths: [x.put('카드매출내역.csv', many(3000))]}); await x.started();
  x.user = 'member-b'; x.generation = 2; x.tax.accountChanged(); go(); assert.equal((await p).code, 'AUTH_CHANGED');
  assert.equal((await x.tax.snapshot()).tally.total, 0); x.user = 'member-a'; x.generation = 3; x.tax.accountChanged(); assert.equal((await x.tax.snapshot()).tally.total, 0);
});
test('자료를 지우려고 닫으면 일꾼이 읽던 것도 멈추고 아무것도 남기지 않는다', async t => {
  const x = place(t); hold(); const p = x.act('drop', {paths: [x.put('카드매출내역.csv', many(3000))]}); await x.started();
  x.tax.close(); assert.equal((await p).ok, false); assert.equal(fs.existsSync(path.join(x.dir, 'ud')), false);
});
/* 2026-12-23에 새로 지킨 것 */
test('일꾼에게 보내는 일 자체가 어긋나도 그 파일만 못 읽은 것으로 두고 다음 파일을 읽는다', async t => {
  const r = createReader({small: 0}); t.after(() => r.close()); await assert.rejects(r.read(Buffer.from(many(3)), how('카드매출내역', {maps: {f: () => 1}})), {code: 'UNREAD'}); assert.equal((await r.read(Buffer.from(many(3)), how('카드매출내역'))).rows.length, 3);
});
test('작은 파일을 읽다가 뜻밖의 오류가 나도 못 읽은 파일이라고 알린다', async t => {
  const r = createReader({}); t.after(() => r.close()); await assert.rejects(r.read(Buffer.from(many(3)), how('카드매출내역', {maps: new Proxy({}, {get() { throw new TypeError('깨짐'); }})})), {code: 'UNREAD'}); assert.equal((await r.read(Buffer.from(many(3)), how('카드매출내역'))).rows.length, 3);
});
test('종류와 달이 아무리 많아도 달마다 읽은 금액을 하나도 빼지 않는다', () => {
  const {monthsOf} = require('../src/solio-tax-read.cjs'), rows = ['biz', 'card', 'cash', 'ii', 'io'].flatMap(kind => Array.from({length: 60}, (_, i) => ({kind, date: `${2022 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-01`, g: 1000}))); assert.equal(monthsOf(rows).length, 300);
});
