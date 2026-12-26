'use strict';
// 장부가 매출 관리에서 읽어 오는 돈. 자료는 모두 지어낸 값이다
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {createHash} = require('node:crypto'), {DatabaseSync} = require('node:sqlite');
const {runLedger} = require('../src/revenue-ledger.cjs');
const {readMoney} = require('../src/solio-tax-money.cjs');
const F = require('./helpers/solio-tax-files.cjs'), {place, later} = require('./helpers/solio-tax-place.cjs');
const AT = new Date(2026, 11, 19, 15), NONE = {kind: '', owed: [], doubt: [], fixed: [], plans: []};

/* 매출 관리의 장부를 진짜 그대로 짓는다. root: 장부 폴더, base: 앱의 자료 폴더 */
function ledger(root, base) {
  const run = (action, input = {}) => { const out = runLedger(root, action, input, AT, undefined, base, () => []); later(path.join(root, 'revenue.sqlite')); return out; }; run('snapshot');
  return {run, add: (id, ref, type, date, amount, more = {}) => run('add', {entry: {id, ref, type, date, dept: '일반', currency: 'KRW', amount: String(amount), ...more}}), plan: (id, date, amount) => run('plan', {id, date, currency: 'KRW', amount: String(amount)}),
    sql(text, ...v) { const db = new DatabaseSync(path.join(root, 'revenue.sqlite')); try { db.prepare(text).run(...v); } finally { db.close(); } later(path.join(root, 'revenue.sqlite')); },
    fixed(label, day, amount, more = {}) { const r = {token: label, vendor: createHash('sha256').update(label).digest('hex'), purpose: '사업', currency: 'KRW', through: null, ...more}; this.sql('INSERT INTO monthly_cost(token,vendor,amount,currency,label,day,purpose,anchor,baseDate,start,through) VALUES(?,?,?,?,?,?,?,?,?,?,?)', r.token, r.vendor, String(amount), r.currency, label, day, r.purpose, 'a', '2026-11-01', '2026-12', r.through); }};
}
function shop(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-money-')), root = path.join(base, 'BillingAssistant', 'a', 'Revenue'), file = path.join(root, 'revenue.sqlite'); t.after(() => fs.rmSync(base, {recursive: true, force: true}));
  return {file, base, ...ledger(root, base), read: (today = '2026-12-19') => readMoney(file, base, today)};
}

test('받을 돈: 다 받지 않은 건의 남은 돈과 기한을 매출 관리의 셈 그대로 준다', t => {
  const x = shop(t); assert.deepEqual(x.read(), NONE);
  x.add('S1', '만든상사', '매출', '2026-12-01', 1100000, {due: '2026-12-31'}); x.add('R1', '만든상사', '입금', '2026-12-05', 300000); x.add('S2', '지난상사', '매출', '2026-10-01', 500000, {due: '2026-10-31'}); x.add('S3', '먼상사', '매출', '2026-12-10', 700000, {due: '2027-06-30'});
  x.add('S4', '다받은상사', '매출', '2026-12-01', 400000, {due: '2026-12-31'}); x.add('R4', '다받은상사', '입금', '2026-12-09', 400000); x.add('S5', '바깥상사', '매출', '2026-12-01', 900, {due: '2026-12-31', currency: 'USD'}); x.add('C6', '계약만한상사', '계약', '2026-12-01', 900000);
  // 같은 날 같은 금액이 겹쳤거나, 돌려준 돈을 깎아 준 것인지 정하지 않은 건은 남은 돈을 모른다
  x.add('S7', '겹친상사', '매출', '2026-12-01', 900000, {due: '2026-12-31'}); x.add('R7', '겹친상사', '입금', '2026-12-05', 100000); x.add('R8', '겹친상사', '입금', '2026-12-05', 100000);
  x.add('S9', '돌려준상사', '매출', '2026-12-01', 900000, {due: '2026-12-31'}); x.add('R9', '돌려준상사', '입금', '2026-12-05', 900000); x.add('B9', '돌려준상사', '반환', '2026-12-08', 200000);
  assert.deepEqual(x.read().owed.sort((a, b) => (a.due < b.due ? -1 : 1)), [{name: '지난상사', g: 500000, due: '2026-10-31', sale: 500000, on: '2026-10-01'}, {name: '만든상사', g: 800000, due: '2026-12-31', sale: 1100000, on: '2026-12-01'}, {name: '먼상사', g: 700000, due: '2027-06-30', sale: 700000, on: '2026-12-10'}]);
  // 그런 건은 따로 준다. 적힌 대로면 얼마가 언제까지인지까지다
  assert.deepEqual(x.read().doubt.sort((a, b) => (a.name < b.name ? -1 : 1)), [{name: '겹친상사', g: 700000, due: '2026-12-31', sale: 900000, on: '2026-12-01'}, {name: '돌려준상사', g: 200000, due: '2026-12-31', sale: 900000, on: '2026-12-01'}]);
});
test('나갈 돈: 가게의 달마다 나갈 돈과 앞으로 한 번 나갈 돈만 준다', t => {
  const x = shop(t); x.fixed('만든빌딩 월세', 1, 900000); x.fixed('편집 프로그램', 17, 33000); x.fixed('내 음악', 5, 10900, {purpose: '개인'}); x.fixed('끊은 것', 9, 50000, {through: '2026-11'}); x.fixed('바깥 구독', 20, '20.00', {currency: 'USD'});
  x.plan('새-의자', '2027-01-20', 300000); x.plan('1월-월세', '2027-01-04', 900000); x.plan('간판', '2027-01-25', 900000);
  const r = x.read(); assert.deepEqual(r.fixed, [{name: '만든빌딩 월세', day: 1, g: 900000}, {name: '편집 프로그램', day: 17, g: 33000}]); assert.deepEqual(r.plans, [{name: '1월-월세', date: '2027-01-04', g: 900000}, {name: '새-의자', date: '2027-01-20', g: 300000}, {name: '간판', date: '2027-01-25', g: 900000}]);
  assert.deepEqual(x.read('2027-01-22').plans.map(p => p.name), ['간판'], '지난 것은 이미 나간 돈이다');
});
test('두 곳에 적으신 같은 돈은 통장 앞일에 한 번만 서고, 금액만 같은 다른 돈은 사라지지 않는다', async t => {
  const x = place(t, {at: AT}), bank = []; for (let d = 1; d <= 100; d += 2) { const q = new Date(Date.UTC(2026, 8, 8 + d)).toISOString().slice(0, 10); bank.push([q + ' 10:00', '손님' + d, 0, 200000 + d * 10, 900000 + d], [q + ' 12:00', '만든재료' + d, 150000 + d * 7, 0, 700000 + d]); }
  assert.equal((await x.act('drop', {paths: [x.put('통장.csv', F.csv(F.bank(bank)))]})).ok, true); const home = path.join(x.dir, 'ud', 'BillingAssistant'), book = ledger(path.join(home, fs.readdirSync(home)[0], 'Revenue'), path.join(x.dir, 'ud'));
  book.fixed('가게 월세', 10, 500000); book.fixed('화재보험', 25, 300000); book.plan('1월-월세', '2027-01-10', 500000); book.plan('간판-인쇄비', '2027-01-23', 300000);
  assert.deepEqual((await x.tax.snapshot()).parts.year.cash.items.filter(i => i.type === 'plan' && i.date.startsWith('2027-01')).map(i => [i.date.slice(5), i.g]).sort(), [['01-11', -500000], ['01-23', -300000], ['01-25', -300000]]);
});
test('매출 폴더에 읽지 못한 파일이 있으면, 매출 관리가 받을 돈을 말하지 못하는 동안이라고 알린다', t => {
  const x = shop(t), bad = path.join(path.dirname(x.file), '입력', '잘못.csv'); x.add('S1', '만든상사', '매출', '2026-12-01', 1100000, {due: '2026-12-31'}); const was = x.read(); assert.equal(was.lost, undefined);
  fs.writeFileSync(bad, '아무 글,아무 글\r\n1,2\r\n'); x.run('scan'); assert.deepEqual(x.read(), {...was, lost: true}); fs.rmSync(bad); x.run('scan'); assert.deepEqual(x.read(), was);
});
test('파일이 없거나 깨졌거나 표가 빠졌으면 그 칸만 비워 둔다', t => {
  const x = shop(t); assert.deepEqual(readMoney(path.join(x.base, 'BillingAssistant', 'b', 'Revenue', 'revenue.sqlite'), x.base, '2026-12-19'), NONE);
  x.run('taxKind', {kind: 'simple'}); x.fixed('만든빌딩 월세', 1, 900000); x.sql('DROP TABLE events'); assert.deepEqual(x.read(), {...NONE, kind: 'simple', fixed: [{name: '만든빌딩 월세', day: 1, g: 900000}]});
  x.sql("UPDATE prefs SET body='{'"); assert.deepEqual([x.read().kind, x.read().fixed.length], ['', 1]); fs.writeFileSync(x.file, '장부가 아닌 파일'); assert.deepEqual(x.read(), NONE);
  assert.deepEqual(readMoney(x.file, path.join(x.base, 'BillingAssistant', 'b'), '2026-12-19'), NONE, '앱의 자료 폴더 밖은 읽지 않는다');
});
test('장부는 매출 관리에 적으신 돈을 갈래에 그대로 주고, 매출 관리가 바뀌면 다시 읽는다', async t => {
  let b = null; const x = place(t, {parts: [{key: 'probe', snap: v => { b = v; return null; }}]}), read = async () => { await x.tax.snapshot(); return b.money; }; await x.act('drop', {paths: [x.put('통장.csv', F.csv(F.bank([['2026-12-02 09:00', '만든상사', 0, 1100000, 1000000]])))]}); assert.deepEqual(await read(), NONE);
  const home = path.join(x.dir, 'ud', 'BillingAssistant'), book = ledger(path.join(home, fs.readdirSync(home)[0], 'Revenue'), path.join(x.dir, 'ud')); book.add('S1', '만든상사', '매출', '2026-12-01', 1100000, {due: '2026-12-31'}); book.fixed('만든빌딩 월세', 1, 900000);
  assert.deepEqual(await read(), {...NONE, owed: [{name: '만든상사', g: 1100000, due: '2026-12-31', sale: 1100000, on: '2026-12-01'}], fixed: [{name: '만든빌딩 월세', day: 1, g: 900000}]}); book.add('R1', '만든상사', '입금', '2026-12-05', 1100000); assert.deepEqual((await read()).owed, []);
});
