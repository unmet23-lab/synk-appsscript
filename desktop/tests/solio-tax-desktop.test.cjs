'use strict';
// 솔리오 장부의 요청 창구: 파일 읽기부터 정하기, 3.3%, 신고 자료, 내보내기, 폴더 지켜보기, 계정 바뀜까지. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createSolioTax, TAKES} = require('../src/solio-tax-desktop.cjs');
const {readSheets} = require('../src/solio-tax-sheet.cjs');
const {readZip} = require('../src/office-ooxml.cjs');
const B = require('../src/solio-tax-book.cjs');
const F = require('./helpers/solio-tax-files.cjs');
const {place, bridgeOf, later} = require('./helpers/solio-tax-place.cjs');

/* 읽은 금액이 맞는지 여쭌 파일에 모두 「네, 맞습니다」라고 한다 */
const agree = async x => { let s = await x.tax.snapshot(); for (let n = 0; n < 9 && s.doubts.length; n++) s = (await x.act('sure', {id: s.doubts[0].id, ok: true})).snap; assert.deepEqual(s.doubts, []); return s; };
const ii = F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든빌딩', 500000, 50000, '임대료'], ['2026-08-11', 'a-2', '555-66-77777', '앨범공방', 220000, 22000, '앨범']]);
const bank = F.bank([['2026-07-06 09:00', '만든빌딩', 550000, 0, 900000], ['2026-08-12 09:00', '앨범공방', 242000, 0, 700000], ['2026-11-22 09:00', '박가상', 0, 1100000, 1800000], ['2026-12-01 10:00', '최가상', 0, 2200000, 4000000]]);
const biz = F.bizCards([['2026-07-18', '만든주유소', '222-22-22222', 100000, 10000], ['2026-09-18', '만든주유소', '222-22-22222', 100000, 10000]]);
/* 지금 장부가 든 폴더 */
const rootOf = x => { const ud = path.join(x.dir, 'ud'); return path.dirname(fs.readdirSync(ud, {recursive: true}).map(n => path.join(ud, n)).find(n => n.endsWith('book.sqlite'))); };
/* 손수 넣으신 통장. 예금주로 우리 가게의 대표자를 안다 */
const mine = x => x.act('drop', {paths: [x.put('내 통장.csv', F.csv(F.bank([['2026-07-01 09:00', '만든문구', 10000, 0, 1]])))]});
/* 손수 넣으신 카드 내역. 같은 모양의 표는 그 뒤로 저절로 읽는다 */
const myCards = x => x.act('drop', {paths: [x.put('내 카드.csv', F.csv(F.bizCards([['2026-07-01', '만든상회', '222-22-22229', 500, 50]])))]});
const fill = x => [x.put('매입전자세금계산서목록.xls', F.xls([ii])), x.put('거래내역조회.csv', Buffer.from('\uFEFF' + F.csv(bank))), x.put('사업용카드.csv', Buffer.from(F.csv(biz)))];

test('비어 있을 때는 장부 파일을 만들지 않고, 파일을 넣으면 한 번에 채워진다', async t => {
  const x = place(t), empty = await x.tax.snapshot();
  assert.equal(empty.ok, true); assert.equal(empty.on, false); assert.equal(empty.need, 'first'); assert.equal(fs.existsSync(path.join(x.dir, 'ud')), false);
  x.picked = fill(x);
  const r = await x.act('files');
  assert.equal(r.ok, true); assert.deepEqual(r.read.map(f => [f.kind, f.n, f.ok]), [['ii', 2, true], ['bank', 4, true], ['biz', 2, true]]);
  const s = r.snap;
  assert.deepEqual(s.tally, {total: 8, merged: 2, lost: 0, calc: 0, entries: 6}); assert.equal(s.need, ''); assert.equal(s.kind.no, '1234567890'); assert.equal(s.now.key, '2026H2');
  assert.equal(s.now.vat.out, 300000); assert.equal(s.now.vat.inn, 72000); assert.equal(s.now.vat.due, 228000); assert.equal(s.showVat, true); assert.equal(s.filing, null);
  assert.equal(s.now.asks.length, 3); assert.equal(s.now.deadline, '2027-01-25');
  assert.ok(x.changed >= 3, '읽는 동안 화면이 걸음을 안다');
  // 같은 파일을 또 넣어도 늘지 않는다
  const again = await x.act('drop', {paths: x.picked});
  assert.deepEqual(again.read.map(f => f.code), ['SAME', 'SAME', 'SAME']); assert.equal(again.snap.tally.entries, 6);
  // 기간이 겹치는 새 파일은 새 줄만 는다
  const more = F.bank([['2026-12-01 10:00', '최가상', 0, 2200000, 4000000], ['2026-12-15 10:00', '만든택배', 5500, 0, 3994500]]);
  const plus = await x.act('drop', {paths: [x.put('거래내역2.csv', F.csv(more))]});
  assert.equal(plus.read[0].added, 1); assert.equal(plus.snap.tally.entries, 7);
});
test('고를 때마다 예상 부가세가 바뀌고, 규칙을 켜 두면 다음 파일에서 묻지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)});
  const a = (await x.act('pick', {group: 'car', ans: 'van', key: '2026H2'})).snap;
  assert.equal(a.now.vat.due, 208000); assert.equal(a.now.start, 228000);
  assert.equal(a.now.asks.find(q => q.key === 'car').pick, 'van', '고른 것은 끝냈다고 할 때까지 그 자리에 남는다');
  const park = a.now.asks.find(q => q.title.startsWith('박가상')), b = (await x.act('pick', {group: park.key, ans: 'own', key: '2026H2'})).snap;
  assert.equal(b.now.vat.due, 108000);
  const more = await x.act('drop', {paths: [x.put('사업용2.csv', F.csv(F.bizCards([['2026-10-18', '다른주유소', '222-22-22222', 50000, 5000]])))]});
  assert.equal(more.snap.now.vat.due, 103000, '주유소는 이미 정했으니 묻지 않고 뺀다'); assert.equal(more.snap.now.asks.filter(q => q.open).length, 1);
  const done = await x.act('asked');
  assert.equal(done.snap.now.asks.length, 1);
  assert.equal((await x.act('undo', {token: done.undo})).snap.now.asks.length, 3);
  // 규칙을 끄면 이번 것만 남고 다음 것은 다시 묻는다
  const off = await x.act('rule', {on: false});
  assert.equal(off.snap.rule, false); assert.equal(off.snap.now.vat.due, 103000, '규칙으로 정해진 것도 정한 것이라 그대로 남는다');
  const last = await x.act('drop', {paths: [x.put('사업용3.csv', F.csv(F.bizCards([['2026-10-20', '또다른주유소', '222-22-22223', 50000, 5000]])))]}); assert.equal(last.snap.now.vat.due, 103000); assert.equal(last.snap.now.asks.find(q => q.key === 'car').open, true);
  assert.equal((await x.act('pick', {group: 'nothing', ans: 'van', key: '2026H2'})).code, 'INVALID'); assert.equal((await x.act('pick', {group: 'car', ans: 'x', key: '2026H2'})).code, 'INVALID');
});
test('장부 자리에서 개인 돈으로 빼기와 분류 바꾸기는 되돌릴 수 있다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)});
  const book = async () => (await x.tax.ledger({})), l = await book(), rent = l.rows.find(r => r.name === '만든빌딩');
  assert.equal(l.year, '2026'); assert.deepEqual(l.cats.in, ['매출', '가족사진', '프로필', '지원금']); assert.equal(rent.cat, '월세');
  assert.deepEqual(rent.raws.map(r => [r.kind, r.line, r.file]), [['ii', 1, '매입전자세금계산서목록.xls'], ['bank', 1, '거래내역조회.csv']]);
  const own = await x.act('own', {id: rent.id, own: true});
  assert.equal(own.snap.now.vat.inn, 22000); assert.equal((await x.act('undo', {token: own.undo})).snap.now.vat.inn, 72000);
  const cat = async () => (await book()).rows.find(r => r.id === rent.id).cat, turn = await x.act('cat', {id: rent.id, cat: '그 밖에'}); assert.equal(await cat(), '그 밖에'); await x.act('undo', {token: turn.undo}); assert.equal(await cat(), '월세', '되돌리면 처음 갈래로 돌아간다');
  const add = await x.act('add', {io: 'in', date: '2026-12-19', name: '현금 손님', g: 110000});
  assert.equal(add.snap.now.vat.out, 310000); assert.equal((await book()).rows.at(-1).mine, true);
  assert.equal((await x.act('dropMine', {id: add.id})).snap.now.vat.out, 300000);
  for (const wrong of [{io: 'in', date: '2026-12-20', name: 'a', g: 1}, {io: 'in', date: '2026-02-30', name: 'a', g: 1000}, {io: 'in', date: '2026-12-01', name: 'a', g: 0}, {io: 'x', date: '2026-12-01', name: 'a', g: 1}]) assert.equal((await x.act('add', wrong)).code, 'INVALID');
});
/* 프리랜서에게서 뗀 세금은 한 해 세금 갈래가 맡는다(solio-year.cjs의 hold). holds: 아직 내지 않은 달, owed: 그달 것을 냈다고 적는다 */
const holds = async x => (await x.tax.snapshot()).parts.year.dues.filter(v => v.type === 'hold' && !v.done), owed = (x, month) => x.act('year.paid', {key: 'hold-' + month});
test('프리랜서 보수의 세율과 내는 달은 적은 날이 아니라 보낸 날로 정한다', async t => {
  const x = place(t, {at: new Date(2027, 0, 3, 9)}), made = await x.act('payNew', {name: '정가상', work: '', pay: 300000}); assert.deepEqual(made.snap.wageMonths, [{month: '2027-01', rate: 2, due: '2027-02-10'}, {month: '2026-12', rate: 3, due: '2027-01-11'}, {month: '2026-11', rate: 3, due: '2026-12-10'}]);
  x.at = new Date(2027, 0, 4, 9); for (const date of ['2027-01-05', '2026-02-30', '어제']) assert.equal((await x.act('paySent', {id: made.id, pay: 300000, date})).code, 'INVALID', date);
  const sent = await x.act('paySent', {id: made.id, pay: 300000, date: '2026-12-31'}); assert.equal(sent.due.tax, '2027-01-11'); assert.deepEqual((await holds(x)).map(v => [v.key, v.date, v.g]), [['hold-2026-12', '2027-01-11', 9900]]);
  assert.equal((await x.tax.ledger({year: '2026'})).rows.find(e => e.pay).got, 290100);
});
test('프리랜서 보수는 보냈다고 하면 장부에 한 건이 되고, 다음 달 초에 뗀 세금을 알린다', async t => {
  const x = place(t), made = await x.act('payNew', {name: '정가상', work: '보조 촬영비', pay: 300000});
  assert.deepEqual([made.snap.pays[0].a, made.snap.pays[0].b, made.snap.pays[0].send, made.snap.pays[0].due.tax], [9000, 900, 290100, '2027-01-11']);
  assert.equal((await x.act('paySet', {id: made.id, pay: 400000})).snap.pays[0].send, 386800);
  assert.match((await x.act('paySent', {id: made.id, pay: 300000})).message, /금액이 그 사이 바뀌었습니다/); const sent = await x.act('paySent', {id: made.id, pay: 400000});
  assert.equal(sent.snap.pays.length, 0); assert.equal(sent.snap.tally.entries, 1);
  assert.equal((await x.act('undo', {token: sent.undo})).snap.pays.length, 1);
  await x.act('paySent', {id: made.id, pay: 400000});
  x.at = new Date(2027, 0, 4, 9);
  assert.deepEqual((await holds(x)).map(v => [v.key, v.date, v.g]), [['hold-2026-12', '2027-01-11', 13200]]);
  assert.equal((await owed(x, '2026-12')).ok, true); assert.deepEqual(await holds(x), []);
});
test('신고하는 달에는 세무사님께 드릴 세 파일과 옮겨 적을 숫자가 준비된다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)});
  x.at = new Date(2027, 0, 18, 9);
  const s = await x.tax.snapshot();
  assert.equal(s.filing.key, '2026H2'); assert.equal(s.filing.vat.due, 228000); assert.equal(s.filing.form.length, 7); assert.equal(s.showVat, false);
  assert.deepEqual(s.year, {year: '2026', filled: [7, 8, 9, 11, 12]});
  assert.equal((await x.act('mail', {to: '잘못', name: ''})).code, 'INVALID');
  await x.act('mail', {to: 'tax@example.com', name: '만든세무'});
  const m = await x.act('vatMail', {key: '2026H2', text: '안녕하세요.\n자료를 보냅니다.'});
  assert.deepEqual(m.files.map(f => f.name), ['매출과 지출_2026_하반기.xlsx', '부가세 계산_2026_하반기.xlsx', '받은 파일_2026_하반기.zip']); assert.equal(m.folder, true); assert.equal(m.mail, true);
  assert.ok(x.urls[0].startsWith('mailto:tax@example.com?subject=')); assert.ok(decodeURIComponent(x.urls[0]).endsWith('&body=안녕하세요.\r\n자료를 보냅니다.'));
  const [sales, spend] = readSheets(fs.readFileSync(path.join(x.opened[0], m.files[0].name)));
  assert.equal(sales.length, 3); assert.equal(spend.length, 5); assert.deepEqual(spend[1].slice(0, 6), ['2026-07-05', '만든빌딩', '월세', '550000', '500000', '50000']);
  const calc = readSheets(fs.readFileSync(path.join(x.opened[0], m.files[1].name)))[0];
  assert.equal(calc.at(-1).at(-1), '228000');
  assert.deepEqual(readZip(fs.readFileSync(path.join(x.opened[0], m.files[2].name))).names().sort(), ['매입전자세금계산서목록.xls', '사업용카드.csv'], '통장 파일은 넣지 않는다'); assert.equal(m.left, 0);
  // 긴 글은 주소에 넣지 않고 복사해 둔다
  const long = await x.act('vatMail', {key: '2026H2', text: '가'.repeat(900)});
  assert.equal(long.pasted, true); assert.equal(x.copied[0].length, 900); assert.ok(!x.urls[1].includes('body='));
  const filed = await x.act('filed', {key: '2026H2'});
  assert.equal(filed.snap.filing, null); assert.equal((await x.act('undo', {token: filed.undo})).snap.filing.key, '2026H2');
  assert.equal((await x.act('vatMail', {key: '2025H2', text: 'a'})).code, 'INVALID');
});
test('부가세 신고 기한을 넘겨도 두 달 동안은 그 기간을 신고하고 적으실 수 있고, 기한 뒤에 처음 넣으신 자료로는 여쭙지 않는다', async t => {
  const x = place(t), at = async (m, d) => { x.at = new Date(2027, m - 1, d, 9); return x.tax.snapshot(); }; await x.act('drop', {paths: fill(x)}); await x.act('mail', {to: 'tax@example.com', name: '만든세무'});
  assert.equal((await at(1, 25)).filing.late, undefined); const s = await at(1, 28); assert.deepEqual([s.filing.key, s.filing.vat.due, s.filing.form.length, s.filing.late, s.showVat], ['2026H2', 228000, 7, {days: 3, months: 1, fine: 11400 + 150}, false]);
  // 늦은 신고도 세무사님께 드릴 파일을 만들 수 있고, 신고했다고 적으시면 내려간다
  assert.equal((await x.act('vatMail', {key: '2026H2', mark: s.filing.mark, text: '늦었습니다.'})).files.length, 3); const done = await x.act('filed', {key: '2026H2'}); assert.deepEqual([done.ok, done.snap.filing], [true, null]); assert.equal((await x.act('undo', {token: done.undo})).snap.filing.key, '2026H2');
  assert.deepEqual([(await at(3, 26)).filing.late.months, (await at(3, 27)).filing], [3, null]); assert.equal((await x.act('filed', {key: '2026H2'})).code, 'INVALID');
  const y = place(t, {at: new Date(2027, 0, 28, 9)}); await y.act('drop', {paths: fill(y)}); assert.equal((await y.tax.snapshot()).filing, null);
});
test('신고할 기간이 다 가기 전에 받으신 자료면 그 뒤가 빠졌다고 알려 주고, 다시 받아 넣으시면 그 말이 사라진다', async t => {
  const x = place(t), at = async (m, d) => { x.at = new Date(2027, m - 1, d, 9); return x.tax.snapshot(); }, paths = fill(x); assert.equal((await x.act('drop', {paths})).snap.now.gaps, undefined, '지금 채우는 기간');
  let s = await at(1, 6); assert.deepEqual([s.filing.gaps.late, s.filing.gaps.wait, s.filing.gaps.sure, s.now.gaps], [{kinds: ['ii', 'biz', 'bank'], day: '2026-12-19', all: true}, '2027-01-15', true, undefined]);
  s = await at(1, 18); assert.deepEqual([s.filing.gaps.wait, s.need], ['', ''], '빠진 파일은 신고 줄에서 한 번만 말한다'); for (const f of paths) fs.utimesSync(f, x.at, x.at);
  let r = await x.act('drop', {paths: paths.slice(1)}); assert.deepEqual([r.read.map(f => f.code), r.snap.filing.gaps.late.kinds], [['SAME', 'SAME'], ['ii']]); r = await x.act('drop', {paths: paths.slice(0, 1)}); assert.deepEqual([r.snap.filing.gaps.late, r.snap.filing.gaps.empty, r.snap.filing.gaps.sure, r.snap.filing.vat.due], [null, ['2026-10'], false, 228000]);
});
test('지난달 파일을 그달이 다 가기 전에 받으셨으면, 다음 달 16일에 남은 날의 것을 청한다', async t => {
  const x = place(t, {at: new Date(2026, 7, 16, 10)}), bank = (...rows) => F.csv(F.bank(rows)), at = async (m, d) => { x.at = new Date(2026, m - 1, d, 10); const s = await x.tax.snapshot(); return [s.need, s.since]; }, half = bank(['2026-07-20 10:00', '가나상사', 0, 110000, 1], ['2026-08-14 10:00', '가나상사', 0, 110000, 1]);
  await x.act('drop', {paths: [x.put('통장.csv', half), x.put('쓴카드.csv', F.csv(F.bizCards([['2026-08-10', '만든문구', '101-02-03045', 10000, 1000]])))]}); assert.deepEqual([await at(8, 31), await at(9, 15)], [['', null], ['', null]]);
  assert.deepEqual(await at(9, 16), ['rest', {kinds: ['biz', 'bank'], day: '2026-08-16', all: true}]); await x.act('drop', {paths: [x.put('통장.csv', half)]}); assert.deepEqual(await at(9, 17), ['rest', {kinds: ['biz'], day: '2026-08-16', all: false}]);
  const off = await x.act('skip', {what: 'files'}); assert.equal(off.snap.need, ''); assert.deepEqual([(await x.act('undo', {token: off.undo})).snap.need, (await at(10, 16))[0]], ['rest', 'month'], '한 달이 통째로 없으면 그달을 청한다');
});
test('간편장부를 엑셀로 내고 폴더를 연다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)});
  const r = await x.act('export', {year: '2026'});
  assert.equal(r.file, '간편장부_2026.xlsx'); assert.equal(r.opened, true);
  const rows = readSheets(fs.readFileSync(x.shown[0]))[0];
  assert.deepEqual(rows[0].slice(0, 6), ['일자', '계정과목', '거래내용', '거래처', '수입 금액', '수입 부가세']);
  assert.deepEqual(rows[2].filter(Boolean), ['2026-07-05', '지급임차료', '임대료', '만든빌딩', '500000', '50000', '세금계산서']);
  assert.deepEqual(rows.at(-1).filter(Boolean), ['합계', '3000000', '300000', '940000', '72000']);
  assert.equal((await x.act('export', {year: '2026'})).file, '간편장부_2026_2.xlsx'); assert.equal((await x.act('export', {year: '2031'})).code, 'INVALID');
});
test('과세 유형과 업종을 바꾸면 한 해로 묶어 다시 센다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)});
  assert.equal((await x.tax.snapshot()).kind.known, false);
  const s = (await x.act('kind', {kind: 'simple'})).snap;
  assert.equal(s.now.key, '2026Y'); assert.equal(s.now.vat.exempt, true); assert.equal(s.now.vat.due, 0); assert.equal(s.kind.known, true);
  assert.equal((await x.act('rate', {rate: 30})).snap.now.vat.rate, 30); assert.equal((await x.act('rate', {rate: 99})).code, 'INVALID');
});
test('모르는 표는 칸을 고르면 읽고, 같은 모양은 다음부터 묻지 않는다', async t => {
  const x = place(t), odd = (n, g) => F.csv([['언제', '어디', '얼마', '메모장'], ['2026-07-0' + n, '만든문구', g, '']]);
  const r = await x.act('drop', {paths: [x.put('이상한 표.csv', odd(3, '11,000')), x.put('녹음.mp3', 'x'), x.put('잠긴 파일.xls', F.xls([ii], {locked: true}))]});
  assert.deepEqual(r.read.map(f => f.code), ['UNKNOWN', 'TYPE', 'LOCKED']); assert.equal(r.snap.unknown.length, 1); assert.deepEqual(r.snap.unknown[0].head, ['언제', '어디', '얼마', '메모장']);
  const {id} = r.snap.unknown[0];
  assert.equal((await x.act('map', {id, kind: 'biz', at: {shop: 1}})).code, 'INVALID');
  const ok = await x.act('map', {id, kind: 'biz', at: {date: 0, shop: 1, total: 2}});
  assert.equal(ok.read[0].n, 1); assert.equal(ok.snap.unknown.length, 0); assert.equal(ok.snap.tally.entries, 1);
  assert.equal((await x.act('drop', {paths: [x.put('이상한 표2.csv', odd(4, '22,000'))]})).read[0].ok, true);
});
test('켜 두면 내려받기 폴더에 새로 생긴, 이름이 맞는 엑셀만 읽는다', async t => {
  const x = place(t), [a, b] = fill(x), old = new Date(2026, 11, 1), put = (from, name, when) => { const f = path.join(x.down, name); fs.copyFileSync(from, f); fs.utimesSync(f, when, when); return f; };
  put(a, '매입전자세금계산서목록(1).xls', old);
  assert.equal(await x.tax.tick(), 0, '켜기 전에는 폴더를 열지 않는다');
  await mine(x); const T = Date.now(); x.at = new Date(T); await x.act('watch', {on: true});
  const later = new Date(T + 60000); x.at = new Date(T + 120000);
  put(b, '거래내역조회_1219.csv', later); put(x.put('다른것.csv', F.csv(F.bizCards([['2026-10-18', '만든택배', '222-22-22222', 50000, 5000]]))), '친구 사진 목록.csv', later);
  assert.equal(await x.tax.tick(), 1);
  const s = await x.tax.snapshot();
  assert.deepEqual(s.last.files.map(f => f.name), ['거래내역조회_1219.csv']); assert.equal(s.watch, true);
  assert.equal(s.tally.total, 5, '켜기 전 파일과 이름이 다른 파일의 거래는 없다');
  assert.equal(await x.tax.tick(), 0, '같은 파일을 또 읽지 않는다');
  // 저절로 읽은 것은 앱을 껐다 켜도, 손수 다른 파일을 넣어도 보셨다고 하실 때까지 남고, 그 사이에 또 읽은 것은 이어 붙는다
  x.tax.close(); x.tax = reopen(x); t.after(() => x.tax.close()); await x.act('drop', {paths: [x.put('손수.csv', F.csv(F.bizCards([['2026-10-19', '만든택배', '222-22-22222', 50000, 5000]])))]});
  put(x.put('다음.csv', F.csv(F.bizCards([['2026-10-20', '만든택배', '222-22-22222', 60000, 6000]]))), '사업용카드 12월.csv', new Date(Date.now() + 90000)); assert.equal(await x.tax.tick(), 1);
  const both = (await x.tax.snapshot()).last; assert.deepEqual(both.files.map(f => f.name), ['거래내역조회_1219.csv', '사업용카드 12월.csv']);
  // 앞의 결과를 보고 누르셨는데 그 사이에 더 읽었으면, 못 보신 결과는 남는다
  assert.ok(both.at > s.last.at); assert.equal((await x.act('told', {stamp: s.last.at})).snap.last.files.length, 2); assert.equal((await x.act('told', {stamp: both.at})).snap.last, null);
});
test('켜기 전에 있던 파일은 고쳐 저장해도 열지 않고, 이름에 은행이 든 다른 파일과 켜 둔 동안의 경로는 적지 않는다', async t => {
  const x = place(t), body = n => F.csv(F.bizCards([['2026-10-18', '만든택배', '222-22-22222', n, n / 10]])), f = path.join(x.down, '사업용카드 옛것.csv'); fs.writeFileSync(f, body(10000));
  await mine(x); await x.act('watch', {on: true}); const later = new Date(Date.now() + 60000); x.at = new Date(Date.now() + 120000);
  fs.writeFileSync(f, body(20000)); fs.utimesSync(f, later, later); for (const n of ['문제은행 1회.xlsx', '환자 개인정보 은행.csv', '계산서 양식.xlsx']) { const g = path.join(x.down, n); fs.writeFileSync(g, body(30000)); fs.utimesSync(g, later, later); }
  assert.equal(await x.tax.tick(), 0); assert.equal((await x.tax.snapshot()).tally.total, 1);
  const g = path.join(x.down, '신한은행_거래내역.csv'); fs.writeFileSync(g, F.csv(bank)); fs.utimesSync(g, later, later); assert.equal(await x.tax.tick(), 1); const s = await x.tax.snapshot(); assert.deepEqual([s.last.files[0].ok, s.tally.total], [true, 5], '읽어서 넣은 뒤에 본다');
  const all = fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).map(n => path.join(x.dir, 'ud', n)).filter(n => fs.statSync(n).isFile()).map(n => fs.readFileSync(n)), has = s => all.some(b => b.includes(Buffer.from(s)));
  assert.equal(has('문제은행'), false); assert.equal(has('옛것'), false); assert.equal(has('개인정보'), false); assert.equal(has(x.down), false);
});
test('저절로 찾은 파일에 암호가 걸려 있으면 알려 드린다', async t => {
  const x = place(t), later = new Date(Date.now() + 60000), f = path.join(x.down, '매입전자세금계산서목록.xls'); await mine(x); await x.act('watch', {on: true}); x.at = new Date(Date.now() + 120000);
  fs.writeFileSync(f, F.xls([ii], {locked: true})); fs.utimesSync(f, later, later); await x.tax.tick(); assert.deepEqual((await x.tax.snapshot()).last.files.map(y => [y.name, y.ok, y.code]), [['매입전자세금계산서목록.xls', false, 'LOCKED']]);
  assert.equal(await x.tax.tick(), 0);
});
test('같은 때에 받은 파일이 아주 많아도 빠뜨리는 것 없이 모두 읽는다', async t => {
  const x = place(t), T = Math.floor(Date.now() / 1000) * 1000 + 60000, later = new Date(T); await myCards(x); await x.act('watch', {on: true}); x.at = new Date(T + 60000);
  // 앞에서 이미 본 것이 거의 가득 차 있다
  B.withBook(rootOf(x), path.join(x.dir, 'ud'), db => { const p = B.prefsOf(db); p.watch.seen = Array.from({length: 390}, (_, i) => [T, 'seen' + i]); B.savePrefs(db, p); });
  for (let i = 0; i < 40; i++) { const f = path.join(x.down, `사업용카드 ${i}.csv`); fs.writeFileSync(f, F.csv(F.bizCards([['2026-10-18', '만든택배', '222-22-22222', 10000 + i * 10, 1000 + i]]))); fs.utimesSync(f, later, later); }
  // 만든 때를 바꿀 수 없는 PC에서도 고친 때가 더 늦어 그 때로 본다
  assert.deepEqual([await x.tax.tick(), await x.tax.tick(), await x.tax.tick()], [30, 10, 0]); assert.equal((await x.tax.snapshot()).tally.total, 41);
});
test('저절로 읽은 파일은 우리 가게 것일 때만 넣고, 누구의 가게인지는 손수 넣으신 파일로만 정한다', async t => {
  const x = place(t), later = new Date(Date.now() + 60000); x.at = new Date(); await x.act('watch', {on: true}); x.at = new Date(Date.now() + 120000);
  const f = path.join(x.down, '매입전자세금계산서목록.xls'); fs.writeFileSync(f, F.xls([F.invoices('ii', [['2026-07-05', 'z-1', '222-33-44444', '남의빌딩', 500000, 50000]], {me: '999-88-77777'})])); fs.utimesSync(f, later, later);
  const other = path.join(x.down, '국민은행_거래내역.csv'); fs.writeFileSync(other, F.csv(F.bank([['2026-07-09 09:00', '박손님', 0, 1100000, 1]]))); fs.utimesSync(other, later, later);
  assert.equal(await x.tax.tick(), 2); const s = await x.tax.snapshot(); assert.deepEqual([s.kind.no, s.kind.name, s.tally.total], ['', '', 0]); assert.deepEqual(s.last.files.map(v => v.code), ['WHO', 'WHO'], '넣지 않은 것도 알린다');
  assert.equal(fs.existsSync(path.join(x.dir, 'ud')) && fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).some(n => /원본.+\.(xls|csv)$/.test(n)), false, '남의 파일은 보관하지 않는다');
  const r = await x.act('drop', {paths: [x.put('내것.xls', F.xls([ii]))]}); assert.equal(r.read[0].ok, true); assert.equal(r.snap.kind.no, '1234567890');
  assert.deepEqual((await x.tax.ledger({})).rows.map(e => e.name), ['만든빌딩', '앨범공방']);
  assert.equal(fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).filter(n => /원본.+\.xls$/.test(n)).length, 1);
  // 손수 넣으신 뒤에는 다른 사업자의 파일로 바뀌지 않는다
  assert.equal((await x.act('drop', {paths: [f]})).read[0].code, 'OTHER');
  // 번호를 안 뒤에는 우리 가게 계산서를 저절로 읽는다. 예금주가 다른 통장은 여전히 넣지 않는다
  const own = path.join(x.down, '매출전자세금계산서목록.xls'), bankB = path.join(x.down, '신한은행_거래내역.csv'), at = new Date(Date.now() + 180000); fs.writeFileSync(own, F.xls([F.invoices('io', [['2026-07-15', 'b-9', '777-88-99999', '만든회사', 100000, 10000]])]));
  fs.writeFileSync(bankB, F.csv(F.bank([['2026-07-10 09:00', '최손님', 0, 500000, 1]])).replace('김가상', '남가상')); for (const p of [own, bankB]) fs.utimesSync(p, at, at); x.at = new Date(Date.now() + 240000);
  assert.equal(await x.tax.tick(), 2); assert.deepEqual((await x.tax.snapshot()).last.files.slice(-2).map(v => [v.name, v.ok, v.code || '']).sort(), [['매출전자세금계산서목록.xls', true, ''], ['신한은행_거래내역.csv', false, 'WHO']]);
  assert.deepEqual((await x.tax.ledger({})).rows.map(e => e.name), ['만든빌딩', '만든회사', '앨범공방'], '예금주가 다른 통장의 거래는 없다');
});
test('넣은 파일은 통째로 빼고 되돌릴 수 있다. 그 파일로만 알던 사업자도 함께 잊고, 다음에 뺄 때 앞의 것을 아주 지운다', async t => {
  const x = place(t), io = F.invoices('io', [['2026-07-15', 'z-9', '777-88-99999', '만든회사', 100000, 10000]], {me: '999-88-77777'}), box = path.join(x.dir, 'ud'), kept = () => fs.readdirSync(box, {recursive: true}).filter(n => /원본.+\.(xls|csv)$/.test(n)).map(n => fs.readFileSync(path.join(box, n)).toString('base64')).sort(), put = (name, data) => [Buffer.from(data).toString('base64'), x.put(name, data)];
  const [other, f1] = put('남의 것.xls', F.xls([io])), [own, f2] = put('내것.xls', F.xls([ii])), [twin, f3] = put('내것 다시.csv', F.csv(ii) + '\r\n');
  await x.act('drop', {paths: [f1]}); const rows = (await x.tax.ledger({})).rows, fid = rows[0].raws[0].fid; assert.ok(fid); assert.equal((await x.tax.snapshot()).kind.no, '9998877777');
  const out = await x.act('dropFile', {id: fid}); assert.equal(out.name, '남의 것.xls'); assert.deepEqual([out.snap.tally.total, out.snap.kind.no, out.snap.have.reduce((n, h) => n + h.n, 0)], [0, '', 0]); assert.deepEqual((await x.tax.ledger({})).rows, []);
  const back = await x.act('undo', {token: out.undo}); assert.deepEqual([back.snap.tally.total, back.snap.kind.no], [1, '9998877777']); assert.deepEqual(kept(), [other]);
  await x.act('dropFile', {id: fid}); assert.equal((await x.act('drop', {paths: [f2]})).snap.kind.no, '1234567890', '뺀 뒤에는 우리 가게 파일을 넣을 수 있다');
  // 같은 줄이 다른 파일에도 있으면 그 줄은 남는다
  await x.act('drop', {paths: [f3]}); const id2 = (await x.tax.ledger({})).rows[0].raws[0].fid, gone = await x.act('dropFile', {id: id2}); assert.equal(gone.snap.tally.total, 2); assert.equal(gone.snap.kind.no, '1234567890');
  assert.deepEqual(kept(), [own, twin].sort(), '앞서 뺀 남의 것은 원본까지 지웠다'); assert.equal((await x.act('dropFile', {id: fid})).code, 'INVALID');
  // 앱을 다시 켜면 마지막에 뺀 것도 지운다
  x.tax.close(); const next = x.keep(createSolioTax({userData: path.join(x.dir, 'ud'), downloads: () => x.down, getAuthState: () => ({signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: 1}), clock: () => x.at, chooseFiles: async () => [], openPath: async () => '', showFile: async () => {}, openExternal: async () => {}}));
  const left = (await next.ledger({})).rows[0].raws[0].file; assert.equal((await next.snapshot()).tally.total, 2); assert.deepEqual(kept(), [left === '내것.xls' ? own : twin], '장부에 남은 파일의 원본만 있다'); next.close();
});
test('지켜보기를 켜지 않으셨으면 내려받기 폴더를 들여다보지 않는다', async t => {
  const x = place(t), {fs: gfs} = require('../src/write-guard.cjs'), list = gfs.readdirSync; let looked = 0; t.mock.method(gfs, 'readdirSync', function (p, ...rest) { if (String(p) === x.down) looked++; return list.call(this, p, ...rest); });
  await x.tax.snapshot(); x.user = null; x.tax.accountChanged(); x.user = 'member-a'; x.generation = 2; x.tax.accountChanged(); await x.tax.snapshot(); await x.tax.tick(); assert.equal(looked, 0);
  await x.act('watch', {on: true}); assert.ok(looked > 0);
});
test('자료를 지우려고 닫으면 읽던 일이 지운 폴더를 다시 만들지 않는다', async t => {
  const x = place(t), home = path.join(x.dir, 'ud'); await x.act('drop', {paths: fill(x)});
  const going = x.act('drop', {paths: [x.put('새것.csv', F.csv(F.bizCards([['2026-10-18', '만든택배', '222-22-22222', 50000, 5000]])))]});
  x.tax.close(); fs.rmSync(home, {recursive: true, force: true}); assert.notEqual((await going)?.ok, true); await new Promise(r => setTimeout(r, 20));
  assert.equal(fs.existsSync(home), false); assert.notEqual((await x.act('rule', {on: false})).ok, true); assert.equal(fs.existsSync(home), false);
});
test('규칙을 껐다 켜면 옛 규칙이 살아나지 않고, 참과 거짓이 아닌 값으로는 바꾸지 않는다', async t => {
  const x = place(t), food = (d, n) => [d, '만든카페' + n, '222-22-2222' + n, 100000, 10000, '선택불공제'], put = (n, ...r) => x.act('drop', {paths: [x.put(n, F.csv(F.bizCards(r)))]});
  await put('1.csv', food('2026-09-03', 1)); await x.act('pick', {group: 'food', ans: 'staff', key: '2026H2'}); await x.act('asked');
  await x.act('rule', {on: false}); await put('2.csv', food('2026-10-03', 2)); await x.act('rule', {on: true});
  const rows = async () => (await x.tax.ledger({})).rows.map(r => [r.name, r.open, r.ded]); assert.deepEqual(await rows(), [['만든카페1', false, true], ['만든카페2', true, false]]);
  const id = (await x.tax.ledger({})).rows[0].id; for (const own of [1, 'own', null, undefined]) assert.equal((await x.act('own', {id, own})).code, 'INVALID');
});
test('손으로 적은 거래를 고친 뒤에는 처음 적을 때의 되돌리기로 지우지 않는다', async t => {
  const x = place(t), m = await x.act('add', {io: 'out', date: '2026-12-01', name: '시장 장보기', g: 30000}), c = await x.act('cat', {id: m.id, cat: '재료'}); assert.equal(c.ok, true); assert.equal(c.ruled, false, '손으로 적은 거래로는 규칙을 만들지 않는다');
  assert.equal((await x.act('undo', {token: m.undo})).code, 'INVALID'); assert.equal((await x.tax.ledger({})).rows[0].cat, '재료');
  assert.equal((await x.act('undo', {token: c.undo})).ok, true); assert.equal((await x.act('own', {id: m.id, own: true})).ruled, false);
});
test('작은 보수도 3.3%를 떼고, 보낸 보수는 지울 수 없다', async t => {
  const x = place(t), p = await x.act('payNew', {name: '정가상', work: '', pay: 900}); assert.equal(p.ok, true); const tiny = (await x.tax.snapshot()).pays[0]; assert.deepEqual([tiny.a, tiny.b, tiny.send], [20, 0, 880], '10원 미만은 버린다'); await x.act('paySet', {id: p.id, pay: 10000}); const s = await x.tax.snapshot(), w = s.pays[0]; assert.deepEqual([w.a, w.b, w.send], [300, 30, 9670]);
  await x.act('paySent', {id: p.id, pay: 10000}); assert.equal((await x.act('payDrop', {id: p.id})).code, 'INVALID');
  x.at = new Date(2027, 0, 6, 9); assert.deepEqual((await holds(x)).map(v => v.g), [330]);
});
test('결제 장부나 매출 관리가 바뀌면 앱을 켜 둔 채로도 다시 세고, 사업자에게만 파는 곳은 카드 매출 공제가 없다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('카드매출.csv', F.csv(F.cardMonths([['2026-10', 3, 11000000]])))]});
  const due = async () => (await x.tax.snapshot()).now.vat, a = await due(); assert.ok(a.credit > 0); await x.act('trade', {on: true}); const b = await due(); assert.equal(b.credit, 0); assert.equal(b.due, 1000000); assert.equal((await x.act('trade', {on: 'x'})).code, 'INVALID');
  const home = path.join(x.dir, 'ud', 'BillingAssistant'), mine = path.join(home, fs.readdirSync(home)[0], 'Revenue'); fs.mkdirSync(mine, {recursive: true});
  const {DatabaseSync} = require('node:sqlite'), kind = async () => (await x.tax.snapshot()).kind.type; assert.equal(await kind(), 'normal'); require('../src/revenue-ledger.cjs').runLedger(mine, 'taxKind', {kind: 'simple'}, x.at, undefined, path.join(x.dir, 'ud')); assert.equal(await kind(), 'simple', '매출 관리에서 고르신 과세 유형을 바로 따른다');
  const {openBillingStore} = require('../src/billing-assistant-store.cjs'), {normalizeParsedEvent} = require('../src/billing-assistant-schema.cjs'), mails = async () => (await rowsOf(x)).filter(r => r.raws.some(v => v.kind === 'mail') || /OpenAI/.test(r.name)).map(r => [r.date, r.g]); assert.deepEqual(await mails(), []);
  const store = openBillingStore(path.join(path.dirname(mine), 'billing.sqlite')); store.append([normalizeParsedEvent({mailId: 'm1', amountMinor: 29000, occurredOn: '2026-12-02', kind: 'receipt', service: 'OpenAI', senderDomain: 'openai.com', invoiceId: 'm1', currency: 'KRW', accountKey: 'acc'})]); store.close(); assert.deepEqual(await mails(), [['2026-12-02', 29000]], '새로 온 결제 메일을 바로 적는다');
  const db = new DatabaseSync(path.join(mine, 'revenue.sqlite')); db.exec('DROP TABLE prefs'); db.close(); later(path.join(mine, 'revenue.sqlite')); assert.equal(await kind(), 'normal', '못 읽어도 장부는 선다');
});
test('앞 해 매출 자료가 없으면 앞 해에 쓴 돈만 있어도 올해 매출로 10억 원을 견준다', async t => {
  const x = place(t), run = async rows => { await x.act('drop', {paths: [x.put(rows.length + '.csv', F.csv(F.cardMonths(rows)))]}); const v = (await x.tax.snapshot()).now.vat; return [v.slipG, v.credit, v.held || 0]; };
  await x.act('drop', {paths: [x.put('작년 지출.csv', F.csv(F.bizCards([['2025-11-18', '만든택배', '222-22-22222', 50000, 5000]])))]});
  assert.deepEqual(await run([['2026-10', 9, 11000000]]), [11000000, 143000, 0], '10억 원 아래면 뺀다'); assert.deepEqual(await run([['2026-10', 900, 1300000000], ['2026-11', 9, 110000000]]), [1410000000, 0, 10000000], '앞 해 매출을 몰라 빼지 않은 공제가 얼마인지 말한다');
});
test('여쭐 표가 너무 많으면 앞의 것을 밀어내지 않는다', async t => {
  const x = place(t), odd = i => x.put(`모르는표${i}.csv`, `가,나,다\r\n2026-07-0${1 + i % 9},${1000 + i},x${i}\r\n`), first = await x.act('drop', {paths: Array.from({length: 30}, (_, i) => odd(i))});
  assert.equal(first.snap.unknown.length, 30); const r = await x.act('drop', {paths: [odd(30)]}); assert.equal(r.read[0].code, 'LATER'); assert.equal(r.snap.unknown.length, 30); assert.deepEqual(r.snap.unknown.map(u => u.id), first.snap.unknown.map(u => u.id));
});
test('보관한 원본의 내용이 달라졌으면 크기가 같아도 다시 채운다', async t => {
  const x = place(t), [f] = fill(x); await x.act('drop', {paths: [f]}); const dir = fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).find(n => /원본.+\.xls$/.test(n)), kept = path.join(x.dir, 'ud', dir), good = fs.readFileSync(kept);
  fs.writeFileSync(kept, Buffer.alloc(good.length, 7)); await x.act('drop', {paths: [f]}); assert.deepEqual(fs.readFileSync(kept), good);
});
test('계정마다 장부가 따로고, 바뀐 뒤의 답은 주지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)});
  x.user = 'member-b'; x.generation = 2;
  assert.equal((await x.tax.snapshot()).on, false);
  x.user = null; assert.equal((await x.tax.snapshot()).code, 'SIGN_IN_REQUIRED');
  x.user = 'member-a'; x.generation = 3; assert.equal((await x.tax.snapshot()).tally.entries, 6);
  // 읽는 사이에 계정이 바뀌면 앞 계정의 장부에도, 새 계정의 장부에도 더 적지 않는다
  const going = x.act('drop', {paths: [x.put('새것.csv', F.csv(F.bizCards([['2026-10-18', '만든택배', '222-22-22222', 50000, 5000]])))]});
  x.user = 'member-b'; assert.equal((await going).code, 'AUTH_CHANGED');
  // 같은 회원이 나갔다 다시 들어온 것도 바뀐 것이다
  x.user = 'member-a'; const again = x.act('drop', {paths: [x.put('새것2.csv', F.csv(F.bizCards([['2026-10-19', '만든택배', '222-22-22222', 50000, 5000]])))]});
  x.generation = 4; assert.equal((await again).code, 'AUTH_CHANGED'); x.user = 'member-b';
  assert.equal((await x.tax.snapshot()).on, false); x.user = 'member-a'; assert.equal((await x.tax.snapshot()).tally.entries, 6);
  for (const wrong of [undefined, {}, {do: 'constructor'}, {do: 'toString'}, {do: 'drop', paths: 'x'}]) assert.equal((await x.tax.act(wrong)).code, 'INVALID');
});
test('다른 사업자의 파일은 섞지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)});
  const other = F.invoices('ii', [['2026-07-05', 'z-1', '222-33-44444', '만든빌딩', 500000, 50000]], {me: '999-88-77777'});
  const r = await x.act('drop', {paths: [x.put('다른가게.xls', F.xls([other]))]});
  assert.equal(r.read[0].code, 'OTHER'); assert.equal(r.snap.tally.entries, 6);
});
test('다시 받은 자료의 정정은 받아들이고, 새 파일에 없는 칸은 앞에서 읽은 것을 지킨다', async t => {
  const x = place(t), month = (n, g) => F.csv(F.cardMonths([['2026-12', n, g]]));
  await x.act('drop', {paths: [x.put('카드매출1.csv', month(3, 110000))]});
  const zero = await x.act('drop', {paths: [x.put('카드매출2.csv', month(0, 0))]});
  // 뒤에 넣은 파일의 달 합계가 적으면 혼자 줄이지 않는다. 앞의 파일을 빼시면 새 금액으로 센다
  assert.equal(zero.read[0].ok, true); assert.deepEqual(zero.read[0].months, [{kind: 'card', month: '2026-12', g: 0}]); assert.equal(zero.snap.now.vat.out, 10000);
  const [old] = (await x.tax.ledger({})).rows, gone = await x.act('dropFile', {id: old.raws[0].fid}); assert.equal(gone.snap.now.vat.out, 0); assert.equal(gone.snap.tally.entries, 0);
  const sale = fee => F.csv([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', ...(fee === null ? [] : ['가맹점수수료'])], ['2026-12-02', '만든카드', '7', '100000', ...(fee === null ? [] : [String(fee)])]]);
  await x.act('drop', {paths: [x.put('건별1.csv', sale(null))]});
  const fees = async () => (await x.tax.ledger({})).rows.filter(r => r.calc === 'fee').map(r => r.g);
  assert.deepEqual(await fees(), []); await x.act('drop', {paths: [x.put('건별2.csv', sale(2000))]}); await agree(x); assert.deepEqual(await fees(), [2000]);
  await x.act('drop', {paths: [x.put('건별3.csv', sale(null) + '\r\n')]}); assert.deepEqual(await fees(), [2000]);
  await x.act('drop', {paths: [x.put('건별4.csv', sale(0))]}); assert.deepEqual(await fees(), [], '수수료가 0원으로 바로잡히면 따른다');
});
test('답은 물어본 기간에만 적히고, 앞 기간에 정한 것은 바뀌지 않는다', async t => {
  const x = place(t), food = (d, n) => [d, '만든카페' + n, '222-22-2222' + n, 100000, 10000, '선택불공제'];
  await x.act('drop', {paths: [x.put('사업용1.csv', F.csv(F.bizCards([food('2026-03-03', 1), food('2026-09-03', 2)])))]});
  const ded = async () => (await x.tax.ledger({})).rows.map(r => r.ded), ids = (await x.tax.ledger({})).rows.map(r => r.id);
  await x.act('pick', {group: 'food', ans: 'staff', id: ids[0]}); assert.deepEqual(await ded(), [true, false], '이미 들어와 있던 다른 기간의 거래는 그대로 여쭙는다');
  await x.act('drop', {paths: [x.put('사업용3.csv', F.csv(F.bizCards([food('2026-09-05', 3)])))]}); assert.deepEqual(await ded(), [true, false, true], '규칙을 켜 두어 그 뒤에 온 것에는 같은 답이 선다');
  await x.act('pick', {group: 'food', ans: 'own', key: '2026H2'}); assert.deepEqual(await ded(), [true, false, true], '여쭌 것에만 적는다. 앞의 답으로 이미 정해진 것까지 바꾸지 않는다');
  await x.act('drop', {paths: [x.put('사업용4.csv', F.csv(F.bizCards([food('2026-09-07', 4), food('2026-09-08', 5)])))]}); assert.deepEqual((await x.tax.ledger({})).rows.slice(-2).map(r => r.own), [true, true], '그 뒤에 온 것에는 마지막 답이 선다');
  const said = (await x.tax.snapshot()).now.asks.find(q => q.key === 'food'); assert.deepEqual([said.pick, said.n], ['own', 3], '마지막으로 하신 답을 고른 채로 보인다');
  // 규칙은 그 기간의 첫날부터다. 뒤에 들어온 앞 기간의 거래는 정하지 않은 채로 여쭙는다
  const y = place(t);
  await y.act('drop', {paths: [y.put('사업용1.csv', F.csv(F.bizCards([food('2026-09-03', 2)])))]}); await y.act('pick', {group: 'food', ans: 'staff', key: '2026H2'});
  await y.act('drop', {paths: [y.put('사업용2.csv', F.csv(F.bizCards([food('2026-03-03', 1)])))]});
  await y.act('pick', {group: 'food', ans: 'own', key: '2026H2'}); assert.deepEqual((await y.tax.ledger({})).rows.map(r => [r.open, r.own]), [[true, false], [false, true]]);
});
test('그 뒤에 바꾼 것이 있으면 옛 되돌리기로 지우지 않고, 달마다의 표시는 저마다 되돌린다', async t => {
  const x = place(t), made = await x.act('payNew', {name: '정가상', work: '', pay: 300000});
  await x.act('paySent', {id: made.id, pay: 300000});
  const late = await x.act('undo', {token: made.undo});
  assert.equal(late.code, 'INVALID'); assert.match(late.message, /그 뒤에/); assert.equal((await x.tax.snapshot()).tally.entries, 1);
  x.at = new Date(2027, 1, 5, 9); const b = await x.act('payNew', {name: '이가상', work: '', pay: 200000}); x.at = new Date(2027, 0, 5, 9); await x.act('paySent', {id: b.id, pay: 200000}); x.at = new Date(2027, 1, 5, 9);
  const jan = await owed(x, '2027-01'); await owed(x, '2026-12'); await x.act('undo', {token: jan.undo});
  assert.deepEqual((await holds(x)).map(v => v.key), ['hold-2027-01'], '12월에 냈다고 적은 것은 남는다');
});
test('로그아웃한 사이에 받은 파일은 읽지 않고, 로그인이 이어져 있으면 앱을 껐다 켜도 읽는다', async t => {
  const x = place(t), [, b] = fill(x), drop = (name, when) => { const f = path.join(x.down, name); fs.copyFileSync(b, f); fs.utimesSync(f, when, when); }, T = Date.now();
  await mine(x); await myCards(x); x.at = new Date(T); await x.act('watch', {on: true});
  x.user = null; x.tax.accountChanged(); x.user = 'member-b'; x.generation = 2; x.tax.accountChanged(); await x.tax.snapshot();
  drop('거래내역_다른분.csv', new Date(T + 60000));
  x.user = 'member-a'; x.generation = 3; x.at = new Date(T + 120000); x.tax.accountChanged();
  assert.equal(await x.tax.tick(), 0); x.at = new Date(T + 150000); assert.equal(await x.tax.tick(), 0); assert.equal((await x.tax.snapshot()).tally.total, 2);
  // 같은 로그인이 잠깐 끊겼다 이어진 것은 나간 것이 아니다
  x.user = null; x.tax.accountChanged(); drop('거래내역_내것.csv', new Date(T + 200000)); x.user = 'member-a'; x.at = new Date(T + 240000); x.tax.accountChanged();
  assert.equal(await x.tax.tick(), 1); assert.equal((await x.tax.snapshot()).tally.total, 6);
  // 앱을 다시 켜도 로그인이 그대로면 그 사이 받은 것을 읽는다
  const again = () => createSolioTax({userData: path.join(x.dir, 'ud'), downloads: () => x.down, getAuthState: () => (x.user ? {signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: x.generation} : {signedIn: false}), clock: () => x.at, chooseFiles: async () => [], openPath: async () => '', showFile: async () => {}, openExternal: async () => {}});
  const more = (name, when, g) => { const f = path.join(x.down, name); fs.writeFileSync(f, F.csv(F.bizCards([['2026-10-18', '만든택배', '222-22-22222', g, 100]]))); fs.utimesSync(f, when, when); };
  more('사업용카드_껐을때.csv', new Date(T + 260000), 1000); x.generation = 0; x.at = new Date(T + 300000);
  x.tax.close(); let next = x.keep(again()); assert.equal(await next.tick(), 1);
  // 로그인이 풀린 채 켜져 다른 분이 먼저 들어왔으면, 그 사이 받은 것은 읽지 않는다
  next.close(); next = x.keep(again()); x.user = null; next.accountChanged(); x.user = 'member-b'; x.generation = 1; next.accountChanged(); assert.equal(await next.tick(), 0);
  more('사업용카드_다른분.csv', new Date(T + 320000), 2000); x.user = 'member-a'; x.generation = 2; x.at = new Date(T + 360000); next.accountChanged();
  assert.equal(await next.tick(), 0); assert.equal((await next.snapshot()).tally.total, 7);
  more('사업용카드_돌아온뒤.csv', new Date(T + 380000), 3000); x.at = new Date(T + 400000); assert.equal(await next.tick(), 1);
  next.close();
});
test('같은 때 생긴 파일이 서른 개를 넘어도 남김없이 읽고, 잠깐 못 연 파일은 다시 본다', async t => {
  const x = place(t), T = Date.now(), when = new Date(T + 60000);
  await myCards(x); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  for (let i = 0; i < 31; i++) { const f = path.join(x.down, `거래내역_${String(i).padStart(2, '0')}.csv`); fs.writeFileSync(f, F.csv(F.bizCards([['2026-10-18', '만든택배', '222-22-22222', 1000 + i, 100]]))); fs.utimesSync(f, when, when); }
  assert.equal(await x.tax.tick(), 30); assert.equal(await x.tax.tick(), 1); assert.equal(await x.tax.tick(), 0); assert.equal((await x.tax.snapshot()).tally.total, 32);
});
test('못 찾은 원본은 몇 개가 빠졌는지 알리고, 폴더를 여는 사이 로그인이 바뀌면 메일 창을 띄우지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)}); x.at = new Date(2027, 0, 18, 9);
  const find = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => (e.isDirectory() ? find(path.join(d, e.name)) : [path.join(d, e.name)]));
  fs.rmSync(find(path.join(x.dir, 'ud')).find(f => f.endsWith('.xls')));
  assert.equal((await x.act('vatMail', {key: '2026H2', text: '글'})).left, 1); assert.equal(x.urls.length, 1);
  x.tax.close(); const tax = x.keep(createSolioTax({userData: path.join(x.dir, 'ud'), getAuthState: () => ({signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: 1}), clock: () => x.at, chooseFiles: async () => [], openPath: async () => { x.user = 'member-b'; return ''; }, showFile: async () => {}, openExternal: async u => { x.urls.push(u); }}));
  const seen = await tax.snapshot(); assert.equal((await tax.act({do: 'vatMail', key: '2026H2', to: seen.mail.to, mark: seen.filing.mark, text: '글'})).code, 'AUTH_CHANGED'); assert.equal(x.urls.length, 1);
});
const NAMED = {food: (d, n, g = 100000) => [d, '만든카페' + n, '222-22-2222' + n, g, g / 10, '선택불공제'], place: (d, g = 100000) => [d, '처음보는가게', '444-44-44444', g, g / 10, '']};
const cards = (...rows) => F.csv(F.bizCards(rows));
const rowsOf = async x => (await x.tax.ledger({})).rows;
test('신고할 기간의 답은 그 기간에만 적고, 맞지 않는 기간이나 거래로는 적지 않는다', async t => {
  const x = place(t, {at: new Date(2027, 0, 18, 9)});
  const s = (await x.act('drop', {paths: [x.put('사업용.csv', cards(NAMED.food('2026-09-03', 1), NAMED.food('2027-01-05', 2)))]})).snap;
  assert.equal(s.filing.key, '2026H2'); assert.equal(s.now.key, '2027H1'); await x.act('rule', {on: false});
  for (const wrong of [{}, {key: '2026H1'}, {id: 'nothing'}, {id: 'nothing', key: '2026H2'}]) assert.equal((await x.act('pick', {group: 'food', ans: 'staff', ...wrong})).code, 'INVALID');
  const done = (await x.act('pick', {group: 'food', ans: 'staff', key: '2026H2'})).snap;
  assert.deepEqual([done.filing.vat.inn, done.filing.open, done.now.vat.inn, done.now.open], [10000, 0, 0, 1]);
});
test('뒤의 기간에 답해도 앞 기간의 정하지 않은 거래는 그대로 남고, 더 뒤에 정한 규칙을 앞 기간의 답이 바꾸지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('사업용.csv', cards(NAMED.place('2026-03-03'), NAMED.place('2026-09-03')))]});
  const [mar, sep] = await rowsOf(x); await x.act('pick', {group: sep.group, ans: 'biz', key: '2026H2'});
  assert.deepEqual((await rowsOf(x)).map(r => [r.open, r.ded]), [[true, false], [false, true]]);
  await x.act('pick', {group: mar.group, ans: 'own', id: mar.id}); assert.deepEqual((await rowsOf(x)).map(r => r.pick), ['own', 'biz']);
  await x.act('drop', {paths: [x.put('사업용3.csv', cards(NAMED.place('2026-10-01', 300000)))]}); assert.deepEqual((await rowsOf(x)).map(r => r.pick), ['own', 'biz', 'biz'], '3월에 한 답이 하반기 규칙을 덮지 않는다');
  // 껐다 켜도 이번 기간에 고르신 답이 규칙이다
  await x.act('rule', {on: false}); await x.act('rule', {on: true});
  await x.act('drop', {paths: [x.put('사업용2.csv', cards(NAMED.place('2026-10-03', 200000)))]}); assert.deepEqual((await rowsOf(x)).map(r => r.pick), ['own', 'biz', 'biz', 'biz']);
});
test('다음부터 이렇게 적기를 끄면 정한 것은 남고, 새로 온 거래에는 옛 규칙을 쓰지 않는다', async t => {
  const x = place(t), rent = (d, ap) => F.xls([F.invoices('ii', [[d, ap, '222-33-44444', '만든빌딩', 500000, 50000, '임대료']])]);
  await x.act('drop', {paths: [x.put('사업용.csv', cards(NAMED.place('2026-09-03'))), x.put('계산서.xls', rent('2026-09-05', 'a-1'))]});
  const find = async (name, n) => (await rowsOf(x)).filter(r => r.name === name)[n];
  await x.act('pick', {group: (await find('처음보는가게', 0)).group, ans: 'biz', key: '2026H2'}); await x.act('cat', {id: (await find('만든빌딩', 0)).id, cat: '그 밖에'});
  await x.act('drop', {paths: [x.put('사업용2.csv', cards(NAMED.place('2026-09-13'))), x.put('계산서2.xls', rent('2026-10-05', 'a-2'))]});
  assert.equal((await find('처음보는가게', 1)).ded, true); assert.equal((await find('만든빌딩', 1)).cat, '그 밖에');
  await x.act('asked'); await x.act('rule', {on: false});
  assert.equal((await find('처음보는가게', 1)).ded, true); assert.equal((await find('만든빌딩', 1)).cat, '그 밖에');
  await x.act('drop', {paths: [x.put('사업용3.csv', cards(NAMED.place('2026-10-13'))), x.put('계산서3.xls', rent('2026-11-05', 'a-3'))]});
  assert.equal((await find('처음보는가게', 2)).open, true); assert.equal((await find('만든빌딩', 2)).cat, '월세');
});
test('한 거래를 개인 돈으로 빼도 같은 곳의 이미 적은 거래와 반대쪽 거래는 바뀌지 않고, 다음 거래부터 그렇게 적는다', async t => {
  const x = place(t), bill = (side, d, ap) => F.xls([F.invoices(side, [[d, ap, '222-33-44444', '만든상사', 100000, 10000]])]);
  await x.act('drop', {paths: [x.put('1.xls', bill('ii', '2026-08-01', 'a-1')), x.put('2.xls', bill('ii', '2026-08-05', 'a-2')), x.put('3.xls', bill('io', '2026-08-06', 'b-1'))]});
  const own = async () => (await rowsOf(x)).map(r => r.own), first = (await rowsOf(x))[0], did = await x.act('own', {id: first.id, own: true});
  assert.deepEqual(await own(), [true, false, false]);
  await x.act('drop', {paths: [x.put('4.xls', bill('ii', '2026-09-01', 'a-3')), x.put('5.xls', bill('io', '2026-09-02', 'b-2'))]}); assert.deepEqual(await own(), [true, false, false, true, false]);
  await x.act('undo', {token: did.undo}); assert.deepEqual(await own(), [false, false, false, false, false]);
});
test('계산서의 대금으로 본 출금을 따로 쓴 돈이라고 바로잡으시면 그 거래만 지출로 서고, 되돌리거나 앱을 다시 켜도 그대로다', async t => {
  const x = place(t), bills = F.invoices('ii', [['2026-03-20', 'a-1', '222-33-44444', '만든개발', 1000000, 100000, '임대료'], ['2026-04-20', 'a-2', '222-33-44444', '만든개발', 1000000, 100000, '임대료']]);
  await x.act('drop', {paths: [x.put('계산서.xls', F.xls([bills])), x.put('통장.csv', F.csv(F.bank([['2026-05-25 09:00', '만든개발', 700000, 0, 900000], ['2026-05-26 09:00', '만든문구', 30000, 0, 870000]])))]});
  const book = tax => tax.ledger({}).then(l => l.rows), pay = async (tax = x.tax) => (await book(tax)).find(r => r.g === 700000), spent = async (tax = x.tax) => (await book(tax)).reduce((n, r) => n + (r.io === 'out' && !r.own ? r.g : 0), 0), was = await pay(), all = await spent();
  assert.deepEqual([was.io, was.dues, was.apart], ['move', {date: '2026-03-20', to: '2026-03-20', name: '만든개발', g: 1100000, n: 1}, undefined]);
  // 계산서와 맞춘 적이 없는 거래와 모르는 값은 받지 않는다
  assert.equal((await x.act('apart', {id: (await book(x.tax)).find(r => r.g === 30000).id, on: true})).ok, false); for (const on of [1, 'apart', null, undefined]) assert.equal((await x.act('apart', {id: was.id, on})).code, 'INVALID');
  const did = await x.act('apart', {id: was.id, on: true}); assert.deepEqual([did.ok, (await pay()).io, (await pay()).apart, (await pay()).dues, await spent()], [true, 'out', true, undefined, all + 700000]);
  const next = reopen(x); t.after(() => next.close()); assert.deepEqual([(await pay(next)).io, await spent(next)], ['out', all + 700000]);
  await x.act('undo', {token: did.undo}); assert.deepEqual([(await pay()).io, await spent()], ['move', all]);
  await x.act('apart', {id: was.id, on: true}); const back = await x.act('apart', {id: was.id, on: false}); assert.deepEqual([(await pay()).io, (await pay()).apart, await spent()], ['move', undefined, all]); await x.act('undo', {token: back.undo}); assert.equal((await pay()).io, 'out');
});
test('다시 들어오신 때부터 지켜보고, 로그인하지 않은 채 켜진 앱에서 손으로 들어오시면 그 앞의 파일은 읽지 않는다', async t => {
  const x = place(t), T = Date.now(), down = (name, ms, g) => { const f = path.join(x.down, name), w = new Date(T + ms); fs.writeFileSync(f, cards(NAMED.place('2026-10-18', g))); fs.utimesSync(f, w, w); };
  await myCards(x); x.at = new Date(T); await x.act('watch', {on: true}); x.user = null; x.tax.accountChanged(); x.user = 'member-a'; x.generation = 2; x.at = new Date(T + 60000); x.tax.accountChanged();
  down('거래내역_나간사이.csv', 30000, 1000); down('거래내역_돌아온뒤.csv', 70000, 2000); x.at = new Date(T + 90000);
  assert.equal(await x.tax.tick(), 1, '첫 지켜보기가 30초 늦어도 들어오신 때부터 센다'); assert.deepEqual((await rowsOf(x)).map(r => r.g), [550, 2200]);
  const again = () => createSolioTax({userData: path.join(x.dir, 'ud'), downloads: () => x.down, getAuthState: () => (x.user ? {signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: x.generation} : {signedIn: false}), clock: () => x.at, chooseFiles: async () => [], openPath: async () => '', showFile: async () => {}, openExternal: async () => {}});
  x.tax.close(); x.user = null; let next = x.keep(again()); next.accountChanged(); down('거래내역_켜진사이.csv', 120000, 3000); x.user = 'member-a'; x.generation = 1; x.at = new Date(T + 150000); next.accountChanged(); assert.equal(await next.tick(), 0);
  // 저절로 이어진 로그인은 앱을 끈 사이에도 같은 분이다
  next.close(); down('거래내역_꺼진사이.csv', 180000, 4000); x.generation = 0; x.at = new Date(T + 240000); next = x.keep(again()); next.accountChanged(); assert.equal(await next.tick(), 1); next.close();
});
test('읽는 사이에 지켜보기를 끄면 남은 파일은 열지 않는다', async t => {
  const x = place(t), T = Date.now(), w = new Date(T + 60000), {fs: gfs} = require('../src/write-guard.cjs'), read = gfs.readFileSync, seen = []; let off = null, told = null;
  t.mock.method(gfs, 'readFileSync', function (p, ...rest) { const r = read.call(this, p, ...rest); if (path.dirname(String(p)) === x.down) { seen.push(path.basename(p)); x.seen = () => { told = x.tax.snapshot(); }; off ??= x.act('watch', {on: false}); } return r; }); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  for (let i = 0; i < 5; i++) { const f = path.join(x.down, `거래내역_${i}.csv`); fs.writeFileSync(f, cards(NAMED.place('2026-10-18', 1000 + i * 10))); fs.utimesSync(f, w, w); }
  assert.ok(await x.tax.tick() < 5); await off; assert.equal(seen.length, 1, '첫 파일을 연 때에 껐으니 나머지 넷은 열지 않는다'); assert.equal((await told)?.reading, null, '멈춘 뒤에도 읽는 중 표시가 내려가게 알린다'); x.seen = null; const n = (await x.tax.snapshot()).tally.total; assert.ok(n < 5); await x.act('watch', {on: true}); assert.equal(await x.tax.tick(), 0); assert.equal((await x.tax.snapshot()).tally.total, n);
});
test('잠깐 못 연 파일은 세 번까지 다시 보고, 지켜보다 못 알아본 파일은 내용을 쥐지 않는다', async t => {
  const x = place(t), T = Date.now(), w = new Date(T + 60000), {fs: gfs} = require('../src/write-guard.cjs'), read = gfs.readFileSync, f = path.join(x.down, '거래내역_1.csv'), g = path.join(x.down, '거래내역_직원계좌.csv'), h = path.join(x.down, '거래내역_늘잠김.csv');
  await myCards(x); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  fs.writeFileSync(f, cards(NAMED.place('2026-10-18'))); fs.writeFileSync(g, F.csv([['이름', '계좌', '연락처', '월급'], ['만든사람', '1-2', '010', '1000']])); fs.writeFileSync(h, cards(NAMED.place('2026-10-19'))); for (const p of [f, g, h]) fs.utimesSync(p, w, w);
  let stop = 2; const tries = {[f]: 0, [g]: 0, [h]: 0};
  t.mock.method(gfs, 'readFileSync', function (p, ...rest) { if (p in tries) tries[p]++; if (p === h || (p === f && stop-- > 0)) throw Object.assign(Error('EBUSY'), {code: 'EBUSY'}); return read.call(this, p, ...rest); });
  for (let i = 0; i < 5; i++) await x.tax.tick(); assert.deepEqual(Object.values(tries), [3, 1, 3], '마지막 차례에 열린 파일은 읽고, 늘 잠긴 파일은 세 번에서 그친다');
  const s = await x.tax.snapshot(); assert.equal(s.tally.total, 2); assert.deepEqual(s.unknown, []); assert.deepEqual(s.last.files.filter(y => !y.ok).map(y => y.code).sort(), ['COLS', 'UNREAD'], '넣지 않은 표와 못 연 파일은 알린다');
  const all = fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).map(n => path.join(x.dir, 'ud', n)).filter(n => fs.statSync(n).isFile()).map(n => read.call(gfs, n)); for (const word of ['만든사람', '연락처']) assert.equal(all.some(b => b.includes(Buffer.from(word))), false, word);
  assert.equal((await x.act('drop', {paths: [g]})).snap.unknown.length, 1, '손으로 넣으시면 칸을 여쭙는다');
});
test('세무사님께 드릴 원본에는 개인 거래나 통장, 못 알아본 표가 든 파일을 넣지 않고 몇 개인지 알린다', async t => {
  const x = place(t), odd = [['거래일자', '적요', '거래금액'], ['2026-07-03', '박가상', '50000'], ['2026-07-04', '최가상', '60000']], sale = F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 110000]]);
  const paths = [x.put('카드.csv', cards(NAMED.place('2026-09-03'), ['2026-09-04', '네이버광고', '111-11-11111', 10000, 1000])), x.put('카드 다시.csv', cards(NAMED.place('2026-09-03'), ['2026-09-05', '네이버광고', '111-11-11111', 20000, 2000])), x.put('광고만.csv', cards(['2026-10-05', '네이버광고', '111-11-11111', 30000, 3000])),
    x.put('매출과 통장.xls', F.xls([sale, bank])), x.put('매출과 모르는 표.xls', F.xls([F.cardSales([['2026-07-08', '11:00', '신한카드', '2', 220000]]), odd]))];
  await x.act('drop', {paths}); await x.act('pick', {group: (await rowsOf(x)).find(r => r.name === '처음보는가게').group, ans: 'own', key: '2026H2'});
  x.at = new Date(2027, 0, 18, 9);
  const m = await x.act('vatMail', {key: '2026H2', text: '글'});
  assert.deepEqual(readZip(fs.readFileSync(path.join(x.opened[0], m.files[2].name))).names(), ['광고만.csv']); assert.equal(m.left, 0); for (const i of [0, 1]) { const text = JSON.stringify(readSheets(fs.readFileSync(path.join(x.opened[0], m.files[i].name)))); assert.doesNotMatch(text, /처음보는가게/, m.files[i].name); if (!i) assert.match(text, /네이버광고/); }
  const inn = (await x.tax.snapshot()).filing.vat.inn; assert.equal(inn, 6000, '개인으로 정한 것의 세액은 들지 않는다'); assert.ok(readSheets(fs.readFileSync(path.join(x.opened[0], m.files[1].name))).flat(2).map(v => String(v).replaceAll(',', '')).includes('6000')); assert.equal(m.held, 4, '같은 개인 거래가 든 파일 둘과 통장이 든 파일 하나, 모르는 표가 든 파일 하나');
});
test('한 파일에 못 알아본 시트가 남으면 칸을 여쭙고, 앱을 다시 켠 뒤에도 같은 파일로 마저 읽는다', async t => {
  const odd = [['거래일자', '적요', '거래금액'], ['2026-07-03', '박가상', '50000'], ['2026-07-04', '최가상', '60000']], x = place(t), f = x.put('묶음.xls', F.xls([F.cardSales([['2026-07-08', '11:00', '신한카드', '2', 220000]]), odd]));
  const r = await x.act('drop', {paths: [f]}); assert.equal(r.read[0].n, 1); assert.equal(r.read[0].more, true); assert.deepEqual(r.snap.unknown.map(u => u.head), [odd[0]]);
  // 같은 로그인에서 인증만 새로 받은 것이면 여쭙던 표가 그대로 있다
  x.tax.accountChanged(); assert.equal((await x.tax.snapshot()).unknown.length, 1);
  x.tax.close(); x.tax = reopen(x); t.after(() => x.tax.close()); const again = await x.act('drop', {paths: [f]}); assert.equal(again.snap.unknown.length, 1); assert.equal(again.snap.tally.total, 1);
  const done = await x.act('map', {id: again.snap.unknown[0].id, kind: 'bank', at: {date: 0, desc: 1, inn: 2}}); assert.equal(done.snap.tally.total, 3); assert.equal(done.snap.unknown.length, 0);
  assert.equal((await x.act('drop', {paths: [f]})).read[0].code, 'SAME');
});
test('원본이 없어졌거나 깨졌으면 같은 파일을 다시 넣을 때 채우고, 서른 개를 넘으면 하나도 읽지 않고 알린다', async t => {
  const x = place(t), f = x.put('카드.csv', cards(NAMED.place('2026-09-03'))), find = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => (e.isDirectory() ? find(path.join(d, e.name)) : [path.join(d, e.name)])), kept = () => find(path.join(x.dir, 'ud')).filter(p => p.endsWith('.csv'));
  assert.equal((await x.act('drop', {paths: [f]})).read[0].kept, true); const [o] = kept();
  fs.writeFileSync(o, '깨짐'); const r = await x.act('drop', {paths: [f]}); assert.deepEqual([r.read[0].code, r.read[0].kept], ['SAME', true]); assert.deepEqual(fs.readFileSync(o), fs.readFileSync(f));
  fs.rmSync(o); await x.act('drop', {paths: [f]}); assert.deepEqual(kept(), [o]);
  const many = await x.act('drop', {paths: Array.from({length: 31}, (_, i) => x.put(`많음${i}.csv`, cards(NAMED.place('2026-10-03', 1000 + i * 10))))}); assert.equal(many.code, 'INVALID'); assert.match(many.message, /30개까지.*31개/); assert.equal((await x.tax.snapshot()).tally.total, 1);
});
test('은행이 웹 문서로 준 표도 넣을 수 있다', async t => {
  const x = place(t), html = `<html><body><table>${bank.map(r => `<tr>${r.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
  assert.deepEqual((await x.act('drop', {paths: [x.put('거래내역.html', html)]})).read.map(f => [f.kind, f.n]), [['bank', 4]]);
});
test('값이 돌고 돌아 처음과 같아져도 그 사이에 고치셨으면 옛 되돌리기로 지우지 않는다', async t => {
  const x = place(t), made = await x.act('payNew', {name: '정가상', work: '', pay: 100000});
  await x.act('paySet', {id: made.id, pay: 200000}); await x.act('paySet', {id: made.id, pay: 100000});
  assert.equal((await x.act('undo', {token: made.undo})).code, 'INVALID'); assert.equal((await x.tax.snapshot()).pays.length, 1);
});
test('달마다 표시한 것은 저마다 되돌아가고, 두 달에 보낸 보수가 모두 남는다', async t => {
  const x = place(t, {at: new Date(2026, 9, 20, 9)}), a = await x.act('payNew', {name: '정가상', work: '', pay: 100000}); await x.act('paySent', {id: a.id, pay: 100000});
  x.at = new Date(2026, 10, 20, 9); const b = await x.act('payNew', {name: '정가상', work: '', pay: 200000}); await x.act('paySent', {id: b.id, pay: 200000});
  x.at = new Date(2026, 11, 8, 9); const due = async () => (await holds(x)).map(v => v.key.slice(5));
  assert.deepEqual(await due(), ['2026-10', '2026-11']); const oct = await owed(x, '2026-10'); await owed(x, '2026-11'); assert.deepEqual(await due(), []);
  assert.equal((await x.act('undo', {token: oct.undo})).ok, true); assert.deepEqual(await due(), ['2026-10']);
});
test('하루 합계로 적은 매출을 다시 받아 금액이 다르면 한 번 여쭙고, 같은 매출이면 달마다 큰 쪽을 센다', async t => {
  const x = place(t), put = async (n, ...rows) => (await x.act('drop', {paths: [x.put(n, F.csv([['일별 카드 매출'], ['거래일자', '카드사', '매출건수', '매출액'], ...rows.map(r => r.map(String))]))]})).snap.now;
  assert.equal((await put('1.csv', ['2026-12-02', '', 2, 110000], ['2026-12-03', '', 1, 220000])).vat.outG, 330000);
  const two = await put('2.csv', ['2026-12-02', '', 3, 330000], ['2026-12-03', '', 1, 220000]), q = two.asks[0]; assert.deepEqual([two.vat.outG, two.asks.length, q.title], [880000, 1, '12월 카드 매출 2건']);
  assert.match(q.why, /^「([12])\.csv」 파일과 「(?!\1)[12]\.csv」 파일에 같은 달의 매출이 있습니다\. 한쪽 매출이 다른 쪽에 다 들어 있을 때만 같은 매출로 고르세요\.$/, '어느 파일들인지 말한다');
  for (const [ans, want] of [['same', 550000], ['other', 880000]]) assert.equal((await x.act('pick', {group: q.key, ans, key: '2026H2'})).snap.now.vat.outG, want);
});
test('달 합계를 다시 받아 금액이 바뀌면 앞 금액에 딸린 수수료와 세액을 옮겨 붙이지 않는다', async t => {
  const x = place(t), month = (g, fee, vat) => F.csv([['카드 매출 월별'], ['승인년월', '건수', '매출액계', ...(fee === null ? [] : ['가맹점수수료']), ...(vat === null ? [] : ['부가세'])], ['2026-11', '3', String(g), ...(fee === null ? [] : [String(fee)]), ...(vat === null ? [] : [String(vat)])]]);
  const fees = async () => (await rowsOf(x)).filter(r => r.calc === 'fee').map(r => r.g), put = async (n, ...v) => { await x.act('drop', {paths: [x.put(n, month(...v))]}); return agree(x); };
  await put('1.csv', 110000, 3000, 10000); assert.deepEqual(await fees(), [3000]); const s = await put('2.csv', 220000, null, null); assert.deepEqual([s.now.vat.out, s.now.asks, await fees()], [20000, [], []]);
});
test('과세 유형은 이번 반기부터 바꾸거나 처음부터 고치고, 앞 기간의 신고는 앞 유형으로 남는다', async t => {
  const x = place(t, {at: new Date(2026, 6, 10, 9)}); await x.act('drop', {paths: [x.put('계산서.xls', F.xls([F.invoices('io', [['2026-03-05', 'a-1', '222-33-44444', '가나상사', 1000000, 100000]])]))]});
  const simple = (await x.act('kind', {kind: 'simple'})).snap; assert.equal(simple.now.key, '2026Y'); assert.equal(simple.filing.key, '2026H1', '상반기에 세금계산서를 발급해 7월에도 신고한다'); assert.equal(simple.filing.part, true); assert.equal(simple.filing.vat.kind, 'simple');
  const normal = (await x.act('kind', {kind: 'normal'})).snap; assert.deepEqual([normal.kind.type, normal.kind.runs, normal.now.key, normal.filing.key, normal.filing.vat.kind], ['normal', 2, '2026H2', '2026H1', 'simple']);
  const whole = (await x.act('kind', {kind: 'normal', all: true})).snap; assert.deepEqual([whole.kind.runs, whole.filing.vat.kind, whole.filing.vat.due], [1, 'normal', 100000]);
});
test('통장에만 있는 지원금에는 계산서라고 적지 않고, 면세로 받은 매입은 계산서라고 적는다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('통장.csv', F.csv(F.bank([['2026-07-06 09:00', '만든지원금', 0, 900000, 1]]))), x.put('면세.xls', F.xls([F.invoices('ii', [['2026-07-07', 'f-1', '222-33-44444', '만든서점', 100000, 0]], {free: true})]))]});
  await x.act('export', {year: '2026'}); const rows = readSheets(fs.readFileSync(x.shown[0]))[0].slice(2, 4); assert.deepEqual(rows.map(r => [r[3], r[10] || '']), [['만든지원금', ''], ['만든서점', '계산서']]);
});
test('규칙이 묻지 않고 세금을 줄인 거래는 몇 건인지 알리고, 들어온 돈을 개인 돈이나 지원금으로 뺀 것은 다음 거래에 쓰지 않는다', async t => {
  const x = place(t), bill = (d, ap) => F.xls([F.invoices('io', [[d, ap, '222-33-44444', '만든상사', 100000, 10000]])]), gas = (n, d) => x.put(n, F.csv(F.bizCards([[d, '만든주유소', '222-22-22222', 50000, 5000]]))), named = async n => (await x.tax.ledger({})).rows.filter(r => r.name.startsWith(n));
  await x.act('drop', {paths: [gas('카드1.csv', '2026-07-03')]}); const said = (await x.act('pick', {group: 'car', ans: 'van', key: '2026H2'})).snap; assert.equal(said.now.ruled, 0, '손수 정하신 것은 세지 않는다');
  const next = (await x.act('drop', {paths: [gas('카드2.csv', '2026-11-03')]})).snap; assert.equal(next.now.ruled, 1); assert.deepEqual((await named('만든주유소')).map(r => !!r.ruled), [false, true]);
  await x.act('drop', {paths: [x.put('1.xls', bill('2026-08-01', 'a-1'))]}); const did = await x.act('own', {id: (await named('만든상사'))[0].id, own: true}); assert.equal(did.ruled, false);
  await x.act('drop', {paths: [x.put('2.xls', bill('2026-09-01', 'a-2'))]}); assert.deepEqual((await named('만든상사')).map(r => r.own), [true, false]);
  await x.act('drop', {paths: [x.put('통장1.csv', F.csv(F.bank([['2026-08-05 09:00', '만든구청', 0, 300000, 1]])))]}); await x.act('cat', {id: (await named('만든구청'))[0].id, cat: '지원금'});
  await x.act('drop', {paths: [x.put('통장2.csv', F.csv(F.bank([['2026-10-05 09:00', '만든구청', 0, 400000, 1]])))]}); assert.deepEqual((await named('만든구청')).map(r => [r.cat, !!r.open]), [['지원금', false], ['매출', true]]);
});
/* 새로 켠 앱. 같은 폴더를 본다 */
const reopen = x => createSolioTax({userData: path.join(x.dir, 'ud'), downloads: () => x.down, getAuthState: () => ({signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: 0}), clock: () => x.at, chooseFiles: async () => [], openPath: async () => '', showFile: async () => {}, openExternal: async () => {}});
const originals = x => { const d = path.join(x.dir, 'ud'); return fs.existsSync(d) ? fs.readdirSync(d, {recursive: true}).filter(n => /원본.+\.(xls|csv)$/.test(n)).length : 0; };
/* 내려받기 폴더에 새로 생긴 파일. ms는 T에서 흐른 때다 */
const arrive = (x, T, name, data, ms) => { const f = path.join(x.down, name), w = new Date(T + ms); fs.writeFileSync(f, data); fs.utimesSync(f, w, w); return f; };
const ODD = [['거래일자', '적요', '거래금액'], ['2026-07-03', '박가상', '50000'], ['2026-07-04', '최가상', '60000']];

test('화면의 다리는 본체의 동작과 칸을 하나도 빠뜨리지 않고 그대로 건넨다', async t => {
  const {bridge, calls} = bridgeOf(), x = place(t); assert.deepEqual(Object.keys(TAKES).sort(), [...x.tax.acts].sort(), '받는 칸을 적지 않은 동작은 없다');
  for (const [what, takes] of Object.entries(TAKES)) {
    const full = {do: what, ...Object.fromEntries(Object.entries(takes).map(([k, v]) => [k, v.eg]))}; for (const [k, v] of Object.entries(takes)) assert.equal(v.ok(v.eg), true, `${what}.${k}의 본보기`);
    // 파일의 자리를 받는 갈래의 동작은 창에 놓은 파일(drop)로만 불린다. 화면은 자리를 모른다
    if (what !== 'drop' && Object.values(takes).some(v => v.paths)) { assert.notEqual((await bridge.act(full))?.ok, true, what); continue; }
    const r = what === 'drop' ? await bridge.drop([{}]) : await bridge.act(full); assert.equal(r.ok, true, what + '은 다리에도 있어야 한다'); assert.deepEqual(calls.at(-1), full, what + '의 칸은 넣은 그대로 건너간다');
    for (const [k, v] of Object.entries(takes)) if (v.also !== undefined) { assert.equal(v.ok(v.also), true); await bridge.act({...full, [k]: v.also}); assert.deepEqual(calls.at(-1), {...full, [k]: v.also}, `다리가 ${what}.${k}의 다른 꼴을 막는다`); }
  }
  const n = calls.length; for (const wrong of [{do: 'nothing'}, {do: 'drop', paths: ['가']}, {do: 'constructor'}]) assert.notEqual((await bridge.act(wrong))?.ok, true); assert.equal(calls.length, n);
});
test('빠진 칸, 꼴이 다른 값, 모르는 칸이 든 부탁은 아무것도 바꾸지 않고 거절한다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)}); await x.act('mail', {to: 'tax@example.com', name: '만든세무'}); await x.act('kind', {kind: 'normal'});
  const was = JSON.stringify(await x.tax.snapshot());
  for (const [what, takes] of Object.entries(TAKES)) {
    const full = {do: what, ...Object.fromEntries(Object.entries(takes).map(([k, v]) => [k, v.eg]))};
    for (const wrong of [{...full, other: 1}, ...Object.entries(takes).flatMap(([k, v]) => [...(v.may ? [] : [{...full, [k]: undefined}]), {...full, [k]: null}, {...full, [k]: {a: 1}}])]) assert.equal((await x.tax.act(wrong)).code, 'INVALID', JSON.stringify(wrong));
  }
  for (const wrong of [{do: 'mail', to: '', name: '가'.repeat(41)}, {do: 'talk', text: '가'.repeat(1001)}, {do: 'payNew', name: '가'.repeat(31), work: '', pay: 1000}]) assert.match((await x.tax.act(wrong)).message, /글이 너무 깁니다. \d+자 안으로/);
  for (const wrong of [{do: 'export', year: 'abcd'}, {do: 'mail', name: '박세무'}, {do: 'map', id: 'x', kind: 'biz', at: {nope: 1}}]) assert.equal((await x.tax.act(wrong)).code, 'INVALID');
  assert.equal(JSON.stringify(await x.tax.snapshot()), was); assert.equal((await x.act('mail', {to: '', name: ''})).snap.mail.to, '', '주소를 비우시는 것은 된다');
});
test('아무 이름도 적히지 않은 파일은 같은 계좌나 같은 모양의 표를 손수 넣으신 뒤에만 저절로 읽는다', async t => {
  const x = place(t), T = Date.now(); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  arrive(x, T, '사업용카드_1.csv', cards(NAMED.place('2026-10-18')), 60000); assert.equal(await x.tax.tick(), 1); const s = await x.tax.snapshot(); assert.equal(s.tally.total, 0); assert.deepEqual(s.last.files.map(f => f.code), ['WHO']);
  await myCards(x); arrive(x, T, '사업용카드_2.csv', cards(NAMED.place('2026-10-19', 3000)), 70000); assert.equal(await x.tax.tick(), 1); assert.equal((await x.tax.snapshot()).tally.total, 2);
  // 같은 은행의 같은 모양이라도 계좌가 다르면 남의 통장일 수 있다
  const none = (no, g) => F.csv(F.bank([['2026-07-06 09:00', '만든문구', g, 0, 1]])).replace('김가상', '').replace(/[\d-]{10,}/, no); await x.act('drop', {paths: [x.put('통장.csv', none('111-222-333444', 1000))]});
  arrive(x, T, '거래내역_다른계좌.csv', none('999-888-777666', 2000), 80000); arrive(x, T, '거래내역_내계좌.csv', none('111-222-333444', 3000), 80000); assert.equal(await x.tax.tick(), 2);
  const end = await x.tax.snapshot(); assert.equal(end.tally.total, 4); assert.deepEqual(end.last.files.filter(f => f.code === 'WHO').map(f => f.name), ['사업용카드_1.csv', '거래내역_다른계좌.csv']);
});
test('못 알아본 시트가 섞인 파일은 저절로 읽은 뒤 다시 받아도 원본을 보관하지 않고, 손수 넣으시면 보관한다', async t => {
  const x = place(t), T = Date.now(), sale = g => F.cardSales([['2026-07-08', '11:00', '신한카드', String(g), g]]), both = F.xls([sale(220000), ODD]);
  await x.act('drop', {paths: [x.put('카드 매출.csv', F.csv(sale(1000)))]}); assert.equal(originals(x), 1); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  arrive(x, T, '카드매출_1.xls', both, 60000); assert.equal(await x.tax.tick(), 1); assert.equal((await x.tax.snapshot()).tally.total, 2); arrive(x, T, '카드매출_2.xls', both, 70000); assert.equal(await x.tax.tick(), 1); assert.equal(originals(x), 1);
  await x.act('drop', {paths: [x.put('카드매출.xls', both)]}); assert.equal(originals(x), 2);
});
test('폴더를 읽지 못하면 지켜보기를 켜지 않고, 이미 있던 파일이 아무리 많아도 하나도 새 파일로 보지 않는다', async t => {
  const x = place(t), T = Date.now(), {fs: gfs} = require('../src/write-guard.cjs'), real = gfs.readdirSync, old = path.join(x.down, '거래내역_옛것.csv'); fs.writeFileSync(old, cards(NAMED.place('2026-10-18'))); await myCards(x); x.at = new Date(T);
  let fail = true; t.mock.method(gfs, 'readdirSync', function (d, ...rest) { if (d !== x.down) return real.call(this, d, ...rest); if (fail) throw Object.assign(Error('EACCES'), {code: 'EACCES'}); return [...Array.from({length: 2500}, (_, i) => ({name: `거래내역_${i}.csv`, isFile: () => true})), ...real.call(this, d, ...rest)]; });
  assert.equal((await x.act('watch', {on: true})).code, 'INVALID'); assert.equal((await x.tax.snapshot()).watch, false); fail = false; assert.equal((await x.act('watch', {on: true})).ok, true);
  fs.writeFileSync(old, cards(NAMED.place('2026-10-18', 7000))); const w = new Date(T + 60000); fs.utimesSync(old, w, w); x.at = new Date(T + 120000); assert.equal(await x.tax.tick(), 0); assert.equal((await x.tax.snapshot()).tally.total, 1);
});
test('앱을 켜고 처음 하신 일이 파일 빼기여도 되돌릴 수 있고, 원본을 못 지운 파일은 다음에 다시 지운다', async t => {
  const x = place(t), {fs: gfs} = require('../src/write-guard.cjs'); await x.act('drop', {paths: [x.put('카드.csv', cards(NAMED.place('2026-09-03')))]}); x.tax.close();
  const next = reopen(x); t.after(() => next.close()); const fid = (await next.ledger({})).rows[0].raws[0].fid, out = await next.act({do: 'dropFile', id: fid}); assert.equal(out.snap.tally.total, 0);
  assert.equal((await next.act({do: 'undo', token: out.undo})).snap.tally.total, 1); await next.act({do: 'dropFile', id: fid}); next.close(); assert.equal(originals(x), 1);
  const rm = gfs.rmSync; let stuck = true; const m = t.mock.method(gfs, 'rmSync', function (p, ...rest) { if (stuck && /원본/.test(p)) throw Object.assign(Error('EBUSY'), {code: 'EBUSY'}); return rm.call(this, p, ...rest); });
  const held = reopen(x); await held.snapshot(); held.close(); assert.equal(originals(x), 1); stuck = false; const free = reopen(x); await free.snapshot(); free.close(); assert.equal(originals(x), 0); m.mock.restore();
});
test('파일을 뺀 사이에 다른 사업자의 파일을 넣으셨으면 되돌리지 않고, 뺀 통장으로만 알던 대표자도 잊는다', async t => {
  const x = place(t), io = F.invoices('io', [['2026-07-15', 'z-9', '777-88-99999', '만든회사', 100000, 10000]], {me: '999-88-77777'}); await x.act('drop', {paths: [x.put('남의 것.xls', F.xls([io]))]});
  const out = await x.act('dropFile', {id: (await rowsOf(x))[0].raws[0].fid}); await x.act('drop', {paths: [x.put('내것.csv', F.csv(ii).replaceAll('김가상', ''))]}); const back = await x.act('undo', {token: out.undo}); assert.equal(back.code, 'INVALID'); assert.equal((await x.tax.snapshot()).kind.no, '1234567890');
  await mine(x); const bankRow = (await rowsOf(x)).flatMap(r => r.raws).find(r => r.kind === 'bank'); await x.act('dropFile', {id: bankRow.fid}); const T = Date.now(); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  arrive(x, T, '거래내역_통장.csv', F.csv(bank), 60000); assert.equal(await x.tax.tick(), 1); assert.deepEqual((await x.tax.snapshot()).last.files.map(f => f.code), ['WHO']);
});
test('같은 거래가 든 파일이 둘이면 둘 다 보이고 하나씩 뺄 수 있다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('1.csv', cards(NAMED.place('2026-09-03'))), x.put('2.csv', cards(NAMED.place('2026-09-03')) + '\r\n')]}); const [r] = await rowsOf(x); assert.deepEqual(r.raws.map(v => v.file).sort(), ['1.csv', '2.csv']); assert.equal(new Set(r.raws.map(v => v.fid)).size, 2);
  for (const v of r.raws) await x.act('dropFile', {id: v.fid}); assert.equal((await x.tax.snapshot()).tally.total, 0);
});
test('장사한 달 수는 처음 파신 달부터 센다. 문을 열기 전의 개인 돈은 세지 않는다', async t => {
  const x = place(t, {at: new Date(2026, 11, 30, 9)}); await x.act('kind', {kind: 'simple'});
  const s = (await x.act('drop', {paths: [x.put('통장.csv', F.csv(F.bank([['2026-01-05 09:00', '생활비', 100000, 0, 1]]))), x.put('카드.csv', F.csv(F.cardMonths(['07', '08', '09', '10', '11', '12'].map(m => ['2026-' + m, 10, 5000000]))))]})).snap; assert.equal(s.now.vat.outG, 30000000); assert.equal(s.now.vat.exempt, false);
});
test('규칙을 꺼 둔 사이에 들어온 거래는 다시 켜도 저절로 정하지 않고, 켜고 끄는 말이 없으면 아무것도 바꾸지 않는다', async t => {
  const x = place(t), gas = (n, d) => x.put(n, F.csv(F.bizCards([[d, '만든주유소', '222-22-22222', 50000, 5000]]))), picks = async () => (await rowsOf(x)).map(r => r.pick);
  await x.act('drop', {paths: [gas('1.csv', '2026-07-03')]}); await x.act('pick', {group: 'car', ans: 'van', key: '2026H2'});
  for (const what of ['rule', 'watch']) assert.equal((await x.act(what, {})).code, 'INVALID'); assert.equal((await x.tax.snapshot()).rule, true);
  await x.act('rule', {on: false}); await x.act('drop', {paths: [gas('2.csv', '2026-08-03')]}); await x.act('rule', {on: true}); assert.deepEqual(await picks(), ['van', '']); await x.act('drop', {paths: [gas('3.csv', '2026-11-03')]}); assert.deepEqual(await picks(), ['van', '', 'van']);
});
test('읽던 중에 지켜보기를 꺼도 이미 적은 파일은 알리고, 켜 둔 채 또 켜도 그 사이 받은 파일을 놓치지 않는다', async t => {
  const x = place(t), T = Date.now(); await myCards(x); x.at = new Date(T); await x.act('watch', {on: true}); arrive(x, T, '사업용카드_1.csv', cards(NAMED.place('2026-10-18', 1000)), 60000); arrive(x, T, '사업용카드_2.csv', cards(NAMED.place('2026-10-19', 2000)), 61000);
  x.at = new Date(T + 120000); await x.act('watch', {on: true}); let off = null, n = 0; x.seen = () => { if (++n === 2) off = x.act('watch', {on: false}); }; await x.tax.tick(); await off; x.seen = null;
  const s = await x.tax.snapshot(); assert.equal(s.watch, false); assert.equal(s.tally.total, 2); assert.deepEqual(s.last.files.map(f => f.name), ['사업용카드_1.csv']);
});
test('파일을 넣으실 때마다 달마다 얼마로 읽었는지 건네고, 홈택스 합계를 다시 받으면 큰 쪽을 센다', async t => {
  const x = place(t), put = async (m, g) => { const r = (await x.act('drop', {paths: [x.put(`카드매출_${m}_${g}.csv`, F.csv(F.cardMonths([['2026-' + m, 3, g]])))]})); return [r.read[0].months, r.snap.now.vat.outG]; }, m = (month, g) => [{kind: 'card', month: '2026-' + month, g}];
  assert.deepEqual([await put('09', 100000), await put('09', 120000), await put('09', 90000), await put('12', 100000), await put('12', 120000)], [[m('09', 100000), 100000], [m('09', 120000), 120000], [m('09', 90000), 120000], [m('12', 100000), 220000], [m('12', 120000), 240000]]);
  const s = await x.tax.snapshot(); assert.deepEqual([s.now.asks, s.doubts], [[], []]);
});
test('여쭐 표가 가득 찼으면 남은 시트를 다시 넣으셔야 한다고 알리고, 이름이 긴 파일도 읽는다', async t => {
  const x = place(t); await x.act('drop', {paths: Array.from({length: 30}, (_, i) => x.put(`모름${i}.csv`, F.csv([...ODD, ['2026-07-05', '가상' + i, '1000']])))}); assert.equal((await x.tax.snapshot()).unknown.length, 30);
  const r = await x.act('drop', {paths: [x.put('묶음.xls', F.xls([F.cardSales([['2026-07-08', '11:00', '신한카드', '2', 220000]]), ODD]))]}); assert.deepEqual([r.read[0].ok, r.read[0].late, r.snap.unknown.length], [true, true, 30]);
  const long = '가'.repeat(60) + 'a'.repeat(62), y = await x.act('drop', {paths: [x.put(long + '.csv', cards(NAMED.place('2026-09-03')))]}); assert.equal(y.read[0].ok, true); assert.equal(y.read[0].name, long + '.csv');
});
test('저절로 읽다가 넣지 못한 통장은 까닭을 알린다', async t => {
  const x = place(t), T = Date.now(); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000); arrive(x, T, '거래내역_모름.csv', F.csv([['거래일자', '적요', '거래금액', '잔액'], ['2026-07-03', '박가상', '50000', ''], ['2026-07-04', '최가상', '60000', '']]), 60000);
  await x.tax.tick(); assert.deepEqual((await x.tax.snapshot()).last.files.map(f => [f.name, f.code]), [['거래내역_모름.csv', 'SIDE']]);
});
test('바이트가 같은 파일은 이름을 바꿔 넣어도 다시 적지 않고, 카드사마다 온 달 합계는 모두 센다', async t => {
  const x = place(t), body = cards(NAMED.place('2026-09-03')); await x.act('drop', {paths: [x.put('원래.csv', body)]}); const r = await x.act('drop', {paths: [x.put('이름만 바꿈.csv', body)]}); assert.deepEqual([r.read[0].code, r.snap.tally.total, originals(x)], ['SAME', 1, 1]);
  const s = (await x.act('drop', {paths: [x.put('카드사별.csv', F.csv([['카드 매출 월별'], ['승인년월', '카드사', '건수', '매출액계'], ['2026-07', '신한카드', '2', '110000'], ['2026-07', '삼성카드', '3', '220000'], ['2026-07', '국민카드', '1', '330000']]))]})).snap; assert.deepEqual([s.now.vat.outG, s.now.vat.out, s.now.vat.slipG], [660000, 60000, 0], '읽은 금액을 확인하시기 전에는 발행 공제를 하지 않는다');
});
/* ── 12-20 넷째 검수에서 고친 것 ── */
test('저절로 읽은 파일의 이름은 글자가 모두 맞아야 우리 것이고, 번호 없는 세금계산서 목록은 번호를 알 때만 넣는다', async t => {
  const x = place(t), T = Date.now(), io = (who, extra = {}) => F.csv(F.invoices('io', [['2026-07-15', 'q-' + who, '777-88-99999', '만든회사', 100000, 10000]], extra)).replaceAll('만든 사진관', who);
  await x.act('drop', {paths: [x.put('우리.csv', io('만든 사진관'))]}); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  const named = (name, boss) => F.csv([['카드 매출 승인내역'], ['상호', name, '대표자 명', boss], ...F.cardSales([['2026-07-08', '11:00', '신한카드', name + boss, 50000]]).slice(1)]);
  arrive(x, T, '카드매출_1.csv', named('만든 사진관 강남점', '박가상'), 60000); arrive(x, T, '카드매출_2.csv', named('만든', '김가상'), 61000); arrive(x, T, '카드매출_3.csv', named('만든사진관', '김가상'), 62000);
  for (let i = 0; i < 3; i++) await x.tax.tick();
  assert.deepEqual((await x.tax.snapshot()).last.files.map(f => [f.name, f.ok ? 'OK' : f.code]), [['카드매출_1.csv', 'WHO'], ['카드매출_2.csv', 'WHO'], ['카드매출_3.csv', 'OK']]);
});
test('손수 넣으신 파일을 빼서 우리 번호를 잊었어도, 남아 있는 파일과 번호가 다른 자료는 섞지 않는다', async t => {
  const x = place(t), T = Date.now(), ours = F.csv(ii), other = F.csv(F.invoices('io', [['2026-07-15', 'z-9', '777-88-99999', '만든회사', 100000, 10000]], {me: '999-88-77777'}));
  await x.act('drop', {paths: [x.put('처음.csv', ours)]}); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  arrive(x, T, '매출 세금계산서_2.csv', F.csv(F.invoices('io', [['2026-08-15', 'k-1', '777-88-99999', '만든회사', 100000, 10000]])), 60000); assert.equal(await x.tax.tick(), 1); assert.equal((await x.tax.snapshot()).tally.total, 3);
  const hand = (await rowsOf(x)).flatMap(r => r.raws).find(r => r.file === '처음.csv'); await x.act('dropFile', {id: hand.fid}); assert.equal((await x.tax.snapshot()).kind.no, '');
  const r = await x.act('drop', {paths: [x.put('남의 것.csv', other)]}); assert.equal(r.read[0].code, 'OTHER'); assert.equal(r.snap.tally.total, 1);
});
test('들어오신 때에 폴더를 못 읽은 채로 앱을 꺼도, 그 앞에 생긴 파일은 다시 켠 뒤에도 열지 않는다', async t => {
  const x = place(t), T = Date.now(), {fs: gfs} = require('../src/write-guard.cjs'), real = gfs.readdirSync; let fail = false; x.at = new Date(T); await myCards(x); await x.act('watch', {on: true});
  t.mock.method(gfs, 'readdirSync', function (d, ...rest) { if (d === x.down && fail) throw Object.assign(Error('EACCES'), {code: 'EACCES'}); return real.call(this, d, ...rest); });
  x.user = null; await x.tax.snapshot(); arrive(x, T, '사업용카드_나간사이.csv', cards(NAMED.place('2026-10-18', 9000)), 60000);
  fail = true; x.user = 'member-a'; x.generation = 2; x.at = new Date(T + 120000); assert.equal(await x.tax.tick(), 0); x.tax.close(); fail = false;
  x.tax = reopen(x); x.at = new Date(T + 180000); for (let i = 0; i < 3; i++) await x.tax.tick(); assert.equal((await x.tax.snapshot()).tally.total, 1);
  arrive(x, T, '사업용카드_그뒤.csv', cards(NAMED.place('2026-10-19', 8000)), 240000); x.at = new Date(T + 300000); assert.equal(await x.tax.tick(), 1); assert.equal((await x.tax.snapshot()).tally.total, 2);
});
test('파일을 빼면 그 파일에서 여쭙던 표도 함께 거두고, 되돌리면 다시 여쭙는다', async t => {
  const x = place(t), both = F.xls([F.cardSales([['2026-07-08', '11:00', '신한카드', '7', 220000]]), ODD]), r = await x.act('drop', {paths: [x.put('묶음.xls', both)]}); assert.equal(r.snap.unknown.length, 1);
  const fid = (await rowsOf(x))[0].raws[0].fid, out = await x.act('dropFile', {id: fid}); assert.equal(out.snap.unknown.length, 0);
  assert.equal((await x.act('map', {id: fid, kind: 'bank', at: {date: 0, total: 2}})).code, 'INVALID'); assert.equal((await x.act('undo', {token: out.undo})).snap.unknown.length, 1);
});
test('이름만 다른 같은 파일은 뺀 뒤에 다시 넣어도 원본이 하나만 남는다', async t => {
  const x = place(t), body = '<table>' + F.bizCards([NAMED.place('2026-09-03')]).map(r => '<tr>' + r.map(v => `<td>${v}</td>`).join('') + '</tr>').join('') + '</table>', all = () => fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).filter(n => /원본.+\.html?$/.test(n));
  const a = await x.act('drop', {paths: [x.put('카드.htm', body)]}); assert.equal(a.read[0].ok, true); await x.act('dropFile', {id: (await rowsOf(x))[0].raws[0].fid});
  assert.equal((await x.act('drop', {paths: [x.put('카드.html', body)]})).read[0].ok, true); assert.equal(all().length, 1); assert.match(all()[0], /\.htm$/);
});
test('거래 하나를 짚은 답은 그 거래의 기간과 맞을 때만 받고, 뒤의 기간에 이미 있던 거래에는 규칙이 번지지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('1.csv', cards(NAMED.place('2026-03-03'), NAMED.place('2026-09-03')))]}); const [mar, sep] = await rowsOf(x);
  assert.equal((await x.act('pick', {group: sep.group, ans: 'biz', id: sep.id, key: '2026H1'})).code, 'INVALID');
  const s = (await x.act('pick', {group: mar.group, ans: 'biz', id: mar.id, key: '2026H1'})).snap; assert.deepEqual((await rowsOf(x)).map(r => [r.pick, r.open]), [['biz', false], ['', true]]); assert.equal(s.now.asks.some(q => q.key === sep.group && !q.pick), true);
});
test('겹친 파일에 적힌 값이 다르면 파일마다 제 값을 건넨다', async t => {
  const x = place(t), month = g => F.csv(F.cardMonths([['2026-09', 3, g]])); await x.act('drop', {paths: [x.put('큰 것.csv', month(120000)), x.put('작은 것.csv', month(90000))]});
  const [r] = await rowsOf(x); assert.deepEqual(r.raws.map(v => [v.file, v.g, !!v.twin]), [['큰 것.csv', 120000, false], ['작은 것.csv', 90000, true]]);
});
test('저절로 읽은 파일을 손수 다시 넣어 세는 값이 바뀌면 이미 넣은 파일이라고만 하지 않는다', async t => {
  const x = place(t), T = Date.now(), sale = (name, g) => F.csv(F.bizCards([['2026-10-18', name, '222-22-22222', g, g / 10]])); await myCards(x); x.at = new Date(T); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  const inv = (item, sup = 100000) => F.csv(F.invoices('ii', [['2026-07-05', 'same-1', '222-33-44444', '만든빌딩', sup, sup / 10, item]])); await x.act('drop', {paths: [x.put('손수.csv', inv('임대료'))]});
  const f = arrive(x, T, '매입 세금계산서.csv', inv('관리비', 200000), 60000); assert.equal(await x.tax.tick(), 1); assert.equal((await rowsOf(x)).find(r => r.name === '만든빌딩').g, 110000, '손수 넣으신 값이 앞선다');
  const r = await x.act('drop', {paths: [f]}); assert.deepEqual([r.read[0].ok, r.read[0].code, r.read[0].added, r.read[0].moved], [true, undefined, 0, 1]); assert.equal((await rowsOf(x)).find(r => r.name === '만든빌딩').g, 220000); void sale;
});
test('거래가 한 건도 없는 기간은 신고했다고 적지 않고, 화면에서 보신 금액만 보신 것으로 적는다', async t => {
  const x = place(t, {at: new Date(2027, 0, 10, 9)}); await x.act('drop', {paths: [x.put('1.csv', F.csv(F.bizCards([['2026-03-03', '만든주유소', '222-22-22222', 100000, 10000]])))]});
  const s = await x.tax.snapshot(); assert.equal(s.filing, null); assert.equal(s.cover, false); assert.equal((await x.act('filed', {key: '2026H2'})).code, 'INVALID');
  const y = place(t); await y.act('drop', {paths: fill(y)}); const was = await y.tax.snapshot(); assert.equal((await y.act('seen', {key: '2026H1', due: 1})).code, 'INVALID');
  assert.equal((await y.act('seen', {key: was.now.key, due: 1000})).snap.showVat, true, '앞서 보신 금액과 크게 다르면 다시 알린다'); assert.equal((await y.act('seen', {key: was.now.key, due: was.now.vat.due})).snap.showVat, false);
});
test('늘 열리지 않는 파일은 세 번 본 뒤 한 번만 알린다', async t => {
  const x = place(t), T = Date.now(), {fs: gfs} = require('../src/write-guard.cjs'), read = gfs.readFileSync; await myCards(x); x.at = new Date(T); await x.act('watch', {on: true}); const f = arrive(x, T, '사업용카드_잠김.csv', cards(NAMED.place('2026-10-18')), 60000); x.at = new Date(T + 120000);
  t.mock.method(gfs, 'readFileSync', function (p, ...rest) { if (p === f) throw Object.assign(Error('EBUSY'), {code: 'EBUSY'}); return read.call(this, p, ...rest); });
  await x.tax.tick(); await x.tax.tick(); assert.equal((await x.tax.snapshot()).last, null); await x.tax.tick(); await x.tax.tick(); assert.deepEqual((await x.tax.snapshot()).last.files.map(v => [v.name, v.code]), [['사업용카드_잠김.csv', 'UNREAD']]);
});
test('표에 없는 칸이 하나라도 든 부탁은 다리를 건너지 않는다', async () => {
  const vm = require('node:vm'), {EventEmitter} = require('node:events'), calls = []; let bridge;
  const electron = {webUtils: {getPathForFile: () => '가'}, contextBridge: {exposeInMainWorld(name, v) { if (name === 'synkDesktop') bridge = v.solioTax; }}, ipcRenderer: Object.assign(new EventEmitter(), {async invoke(name, v) { calls.push(v); return {ok: true}; }})};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/preload.cjs'), 'utf8'), {require: () => electron}); const n = calls.length;
  for (const wrong of [{do: 'mail', to: '', nmae: '만든세무'}, {do: 'hometax', url: 'https://example.com'}, {do: 'filed', key: '2026H1', all: true}]) assert.notEqual((await bridge.act(wrong))?.ok, true); assert.equal(calls.length, n);
});
test('아직 채우는 기간은 매출 자료가 온 마지막 달까지, 앞 해는 시작한 달부터 한 해로 늘려 본다', async t => {
  const x = place(t, {at: new Date(2026, 0, 31, 9)}), credit = async () => (await x.tax.snapshot()).now.vat.credit; await x.act('drop', {paths: [x.put('1월.csv', F.csv(F.cardMonths([['2026-01', 9, 110000000]])))]}); assert.equal(await credit(), 0);
  x.at = new Date(2026, 1, 1, 9); assert.equal(await credit(), 0, '2월 자료가 없다고 1월 매출이 반으로 줄지 않는다');
  const y = place(t); await y.act('drop', {paths: [y.put('a.csv', F.csv(F.cardMonths([['2025-11', 9, 110000000], ['2025-12', 9, 110000000], ['2026-10', 9, 1100000]])))]}); assert.equal((await y.tax.snapshot()).now.vat.credit, 0);
});
test('계좌번호가 없는 통장은 한 번 손수 넣으셨어도 폴더에서 저절로 넣지 않는다', async t => {
  const x = place(t), b = (d, g) => F.csv([['거래일시', '적요', '입금액', '출금액', '잔액'], [d + ' 10:00', '만든상회', '', g, '900000']]), T = Date.now(); x.at = new Date(T);
  await x.act('drop', {paths: [x.put('거래내역조회.csv', b('2026-11-03', '55000'))]}); assert.equal((await rowsOf(x)).length, 1); await x.act('watch', {on: true}); x.at = new Date(T + 120000);
  arrive(x, T, '거래내역조회 (1).csv', b('2026-11-04', '77000'), 60000); await x.tax.tick(); assert.equal((await rowsOf(x)).length, 1); assert.deepEqual((await x.tax.snapshot()).last.files.map(f => f.code), ['WHO']);
});
test('번호가 없는 파일도 뺀 뒤에 넣으신 파일과 상호가 다르면 되돌리지 않고, 다른 상호의 대표자를 우리 대표자로 보지 않는다', async t => {
  const x = place(t), file = (top, d) => F.csv([...top, ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], [d, '신한카드', d.slice(-1), '11000']]), a = x.put('갑.csv', file([['상호', '갑상사'], ['대표자명', '김갑동']], '2026-11-03')), b = x.put('을.csv', file([['사업자등록번호', '123-45-67890'], ['상호', '을가게']], '2026-11-04'));
  await x.act('drop', {paths: [a]}); const off = await x.act('dropFile', {id: (await rowsOf(x))[0].raws[0].fid}); x.at = new Date(x.at.getTime() + 60000);
  await x.act('drop', {paths: [b]}); const back = await x.act('undo', {token: off.undo}); assert.equal(back.code, 'INVALID'); assert.equal((await rowsOf(x)).length, 1);
  // 처음부터 함께 넣어 두신 파일은 뺐다가 되돌릴 수 있다
  const y = place(t), [p, q] = [y.put('갑.csv', fs.readFileSync(a)), y.put('을.csv', fs.readFileSync(b))]; await y.act('drop', {paths: [p, q]}); const out = await y.act('dropFile', {id: (await rowsOf(y)).find(r => r.date === '2026-11-03').raws[0].fid}); assert.equal((await y.act('undo', {token: out.undo})).ok, true); assert.equal((await rowsOf(y)).length, 2);
});
test('상호가 같아도 대표자가 다른 파일은 저절로 넣지 않는다', async t => {
  const x = place(t), T = x.at.getTime(), file = (boss, d, no = '') => F.csv([...(no ? [['사업자등록번호', no]] : []), ['상호', '행복상사'], ['대표자명', boss], ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], [d, '신한카드', d.slice(-1), '11000']]);
  await x.act('drop', {paths: [x.put('내 것.csv', file('김민수', '2026-11-03', '123-45-67890'))]}); await x.act('watch', {on: true}); arrive(x, T, '카드매출_남.csv', file('박영희', '2026-11-04'), 60000); arrive(x, T, '카드매출_나.csv', file('김민수', '2026-11-05'), 60000);
  x.at = new Date(T + 120000); await x.tax.tick(); const s = await x.tax.snapshot(); assert.deepEqual(s.last.files.map(f => [f.name, f.ok, f.code || '']).sort(), [['카드매출_나.csv', true, ''], ['카드매출_남.csv', false, 'WHO']]);
});
test('손수 넣었다가 빼신 파일은 내려받기 폴더에 남아 있어도 저절로 되살아나지 않는다', async t => {
  const x = place(t), T = x.at.getTime(); await myCards(x); await x.act('watch', {on: true});
  const f = arrive(x, T, '카드이용내역_새것.csv', cards(['2026-09-01', '만든상회', '222-22-22229', 9000, 900]), 60000); await x.act('drop', {paths: [f]}); const fid = (await rowsOf(x)).find(r => r.date === '2026-09-01').raws[0].fid, off = await x.act('dropFile', {id: fid});
  x.at = new Date(T + 120000); await x.tax.tick(); assert.equal((await rowsOf(x)).some(r => r.date === '2026-09-01'), false); assert.equal((await x.act('undo', {token: off.undo})).ok, true); assert.equal((await rowsOf(x)).some(r => r.date === '2026-09-01'), true);
});
test('뺀 파일의 원본을 지우기 앞에 되돌리지 못하게 적고, 적지 못했으면 원본도 그대로 둔다', async t => {
  const x = place(t), B = require('../src/solio-tax-book.cjs'); await x.act('drop', {paths: [x.put('가.csv', cards(NAMED.place('2026-07-01')))]}); await x.act('drop', {paths: [x.put('나.csv', cards(NAMED.place('2026-07-02', 20000)))]});
  const ids = new Map((await rowsOf(x)).map(r => [r.date, r.raws[0].fid])), off = await x.act('dropFile', {id: ids.get('2026-07-01')}); assert.equal(originals(x), 2);
  const seal = B.sealFiles; B.sealFiles = () => { throw Object.assign(new Error('잠김'), {code: 'ERR_SQLITE_ERROR'}); }; t.after(() => { B.sealFiles = seal; });
  assert.equal((await x.act('dropFile', {id: ids.get('2026-07-02')})).ok, false); assert.equal(originals(x), 2); B.sealFiles = seal; assert.equal((await x.act('undo', {token: off.undo})).ok, true); assert.equal((await rowsOf(x)).length, 2);
});
test('거래 한 줄이 열두 개 넘는 파일에 있어도 파일마다 뺄 수 있다', async t => {
  const x = place(t), paths = Array.from({length: 14}, (_, i) => x.put(`받은것${i}.csv`, cards(NAMED.place('2026-07-01'), NAMED.place(`2026-08-${String(i + 10)}`, 1000 * (i + 1))))); await x.act('drop', {paths});
  const e = (await rowsOf(x)).find(r => r.date === '2026-07-01'); assert.equal(new Set(e.raws.map(r => r.fid)).size, 14);
});
test('정정해서 다시 받은 파일이 앞의 값을 바꾼 건수를 알리고, 내 가게에 적은 상품은 바로 장부에 보인다', async t => {
  const x = place(t), file = fee => F.csv([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '가맹점수수료'], ['2026-11-03', '신한카드', '1', '110000', fee]]); await x.act('drop', {paths: [x.put('가.csv', file('1000'))]});
  const got = await x.act('drop', {paths: [x.put('나.csv', file('2000'))]}); assert.deepEqual([got.read[0].added, got.read[0].moved], [0, 1]);
  let goods = []; const y = place(t); y.keep(y.tax = createSolioTax({userData: path.join(y.dir, 'ud'), getAuthState: () => ({signedIn: true, account: {synk_user_id: 'member-a'}, sessionGeneration: 1}), clock: () => y.at, chooseFiles: async () => [], readProducts: async () => { if (!goods) throw Error('x'); return goods; }}));
  await y.tax.ledger({}); goods = ['증명사진']; assert.ok((await y.tax.ledger({})).cats.in.includes('증명사진')); goods = null; assert.ok((await y.tax.ledger({})).cats.in.includes('증명사진'), '잠깐 못 읽어도 앞의 것을 쓴다');
});
test('지난해 자료가 1월부터 있으면 지난해 매출을 한 해로 늘려 보지 않고, 빠진 달이 있으면 늘려 본다', async t => {
  const x = place(t), sales = (...rows) => F.csv([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ...rows.map(([d, g], i) => [d, '신한카드', String(i + 1), String(g)])]), late = [['2025-07-10', 660000000], ['2026-11-10', 1100000]];
  await x.act('drop', {paths: [x.put('가.csv', sales(['2025-01-10', 1100000], ...late))]}); assert.ok((await x.tax.snapshot()).now.vat.credit > 0);
  const z = place(t); await z.act('drop', {paths: [z.put('가.csv', sales(['2024-03-10', 1100000], ...late))]}); assert.equal((await z.tax.snapshot()).now.vat.credit, 0, '재작년에 파신 것이 있어도 지난해 상반기 자료가 온 것은 아니다');
  const y = place(t); await y.act('drop', {paths: [y.put('가.csv', sales(...late))]}); assert.equal((await y.tax.snapshot()).now.vat.credit, 0, '지난해 7월에 시작하셨으면 한 해로 늘려 본다');
});
test('안 보신 결과가 많이 쌓여도 못 넣은 파일의 소식은 남는다', async t => {
  const x = place(t), T = x.at.getTime(); await myCards(x); await x.act('watch', {on: true}); arrive(x, T, '거래내역_남의것.csv', F.csv(F.bank([['2026-07-01 09:00', '가', 0, 100, 100]])).replace('김가상', '남의이름'), 60000); x.at = new Date(T + 120000); await x.tax.tick();
  const ud = path.join(x.dir, 'ud'), root = rootOf(x);
  B.withBook(root, ud, db => { const p = B.prefsOf(db); p.last = {...p.last, files: [...p.last.files, ...Array.from({length: 99}, (_, i) => ({...p.last.files[0], name: `카드이용내역_${i}.csv`, ok: true, code: '', skipped: 0}))]}; B.savePrefs(db, p); });
  const at = x.at.getTime(); arrive(x, at, '카드이용내역_끝.csv', cards(['2026-09-01', '만든상회', '222-22-22229', 1000, 100]), 1000); x.at = new Date(at + 120000); await x.tax.tick();
  const {files} = (await x.tax.snapshot()).last; assert.equal(files.length, 100); assert.ok(files.some(f => !f.ok && f.code === 'WHO'));
});
test('사업자번호가 없는 파일만 넣으셔도 그 상호를 우리 가게로 알고, 같은 대표자의 다른 가게 파일은 저절로 넣지 않는다', async t => {
  const x = place(t), T = x.at.getTime(), file = (name, boss, d) => F.csv([['상호', name], ...(boss ? [['대표자명', boss]] : []), ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], [d, '신한카드', d.slice(-1), '11000']]);
  await x.act('drop', {paths: [x.put('내 것.csv', file('만든사진관', '김철수', '2026-11-03'))]}); assert.equal((await x.tax.snapshot()).kind.name, '만든사진관'); await x.act('watch', {on: true});
  arrive(x, T, '카드매출_식당.csv', file('철수식당', '김철수', '2026-11-04'), 60000); arrive(x, T, '카드매출_사진관.csv', file('만든사진관', '', '2026-11-05'), 60000); x.at = new Date(T + 120000); await x.tax.tick();
  assert.deepEqual((await x.tax.snapshot()).last.files.map(f => [f.name, f.ok]).sort(), [['카드매출_사진관.csv', true], ['카드매출_식당.csv', false]]);
});
test('답하시기 전의 부가세는 그 답으로 만든 규칙까지 빼고 다시 센다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('카드.csv', cards(NAMED.place('2026-07-01'), NAMED.place('2026-08-01'))), x.put('매출.csv', F.csv([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-07-03', '신한카드', '1', '1100000']])), x.put('매출2.csv', F.csv([['카드 매출 승인내역'], ['거래일자', '카드사', '승인금액'], ['2026-07-03', '', '1100000']]))]});
  const now = async () => (await x.tax.snapshot()).now, {vat, asks, key} = await now();
  const far = asks.find(q => q.type === 'twice'), near = asks.find(q => q.type === 'place'); assert.ok(far && near);
  await x.act('pick', {group: near.key, ans: near.good, key}); assert.equal((await now()).start, vat.due); await x.act('pick', {group: far.key, ans: 'same', key}); assert.equal((await now()).start, vat.due);
});
test('사업자번호가 같은 파일은 상호 표기가 달라도 빼기를 되돌릴 수 있고, 예금주에 상호가 함께 적힌 통장도 같은 가게로 본다', async t => {
  const file = (no, name, boss, d) => F.csv([...(no ? [['사업자등록번호', no]] : []), ['상호', name], ['대표자명', boss], ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], [d, '신한카드', d.slice(-1), '11000']]);
  const round = async (first, second) => { const y = place(t); await y.act('drop', {paths: [y.put('가.csv', first)]}); const off = await y.act('dropFile', {id: (await rowsOf(y))[0].raws[0].fid}); y.at = new Date(y.at.getTime() + 60000); await y.act('drop', {paths: [y.put('나.csv', second)]}); return (await y.act('undo', {token: off.undo})).ok; };
  assert.equal(await round(file('123-45-67890', '만든사진관', '홍가상', '2026-11-03'), file('123-45-67890', '만든사진관 온라인', '홍가상', '2026-11-04')), true);
  assert.equal(await round(file('', '만든사진관', '홍가상', '2026-11-03'), F.csv(F.bank([['2026-11-05 09:00', '가', 0, 100, 100]])).replace('김가상', '홍가상(만든사진관)')), true);
  assert.equal(await round(file('', '만든사진관', '홍가상', '2026-11-03'), file('', '만든사진관', '이가상', '2026-11-04')), false);
});
test('닫은 뒤에 늦게 온 부탁은 파일을 만들지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)}); x.tax.close(); assert.deepEqual(await x.act('export', {}), {ok: false, code: 'DATA_DELETING'}); assert.equal(x.shown.length, 0);
});
test('장부에서 이미 정하신 거래 하나를 바꾸시면 그 거래만 바뀌고, 같은 물음의 다른 거래와 규칙은 그대로다', async t => {
  const x = place(t), food = (d, n) => [d, '만든카페' + n, '222-22-2222' + n, 100000, 10000, '선택불공제'], rows = async () => (await x.tax.ledger({})).rows;
  await x.act('drop', {paths: [x.put('사업용1.csv', F.csv(F.bizCards([food('2026-09-03', 1), food('2026-09-04', 2), food('2026-09-05', 3)])))]}); await x.act('pick', {group: 'food', ans: 'staff', key: '2026H2'});
  const [, mid] = await rows(); assert.deepEqual([mid.n, mid.only], [1, true]); const done = await x.act('pick', {group: 'food', ans: 'own', id: mid.id}); assert.equal(done.ok, true); assert.deepEqual((await rows()).map(r => r.pick), ['staff', 'own', 'staff']);
  const said = done.snap.now.asks.find(q => q.key === 'food'); assert.deepEqual([said.pick, said.n], ['staff', 2], '오늘 목록은 처음 답을 그대로 보인다');
  await x.act('drop', {paths: [x.put('사업용2.csv', F.csv(F.bizCards([food('2026-09-06', 4)])))]}); assert.equal((await rows()).at(-1).pick, 'staff', '다음에 온 것에는 앞의 규칙이 선다');
  assert.equal((await x.act('pick', {group: 'food', ans: 'own', key: '2026H2'})).ok, true); assert.deepEqual((await rows()).map(r => r.pick), ['own', 'own', 'own', 'own']);
});
test('보내실 글을 보신 뒤에 금액이나 받으실 분이 바뀌면 신고 자료를 보내지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: fill(x)}); x.at = new Date(2027, 0, 18, 9); await x.act('mail', {to: 'tax@example.com', name: '만든세무'});
  const s = await x.tax.snapshot(), send = (more = {}) => x.tax.act({do: 'vatMail', key: '2026H2', to: s.mail.to, mark: s.filing.mark, text: '글', ...more});
  for (const change of [() => x.act('mail', {to: 'other@example.com', name: '다른세무'}), () => x.act('add', {io: 'in', date: '2026-12-02', name: '늦게 적은 매출', g: 11000})]) { const going = send(), other = await change(); assert.equal(other.ok, true); const r = await going; assert.equal(r.code, 'INVALID', '자료를 만드는 사이에 바뀌었다'); await x.act('mail', {to: 'tax@example.com', name: '만든세무'}); }
  assert.match((await send()).message, /거래가 그 사이 바뀌었습니다/); assert.match((await send({to: 'old@example.com'})).message, /받으실 분/); assert.equal(x.urls.length, 0);
  assert.equal((await send({mark: (await x.tax.snapshot()).filing.mark})).ok, true); assert.equal(x.urls.length, 1);
});
test('적은 뒤에 화면을 만들지 못해도 적었다고 답해, 같은 것을 두 번 적지 않게 한다', async t => {
  const x = place(t), V = require('../src/solio-tax-view.cjs'), real = V.snapshotOf, before = x.changed; t.after(() => { V.snapshotOf = real; });
  V.snapshotOf = () => { throw Error('그리지 못함'); }; const r = await x.act('payNew', {name: '정가상', work: '', pay: 300000}); V.snapshotOf = real;
  assert.deepEqual([r.ok, 'snap' in r], [true, false]); assert.ok(x.changed > before, '화면이 따로 다시 읽는다'); assert.equal((await x.tax.snapshot()).pays.length, 1);
});
test('빼셨다가 되돌린 파일은 폴더에 새로 받아도 다시 읽는다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('내 카드.csv', F.csv(F.bizCards([['2026-07-01', '만든상회', '222-22-22229', 500, 50]])))]}); const id = (await x.tax.ledger({})).rows[0].raws[0].fid, out = await x.act('dropFile', {id});
  assert.deepEqual(B.withBook(rootOf(x), path.join(x.dir, 'ud'), db => B.prefsOf(db).dropped.map(f => f.id)), [id]); await x.act('undo', {token: out.undo}); assert.deepEqual(B.withBook(rootOf(x), path.join(x.dir, 'ud'), db => B.prefsOf(db).dropped), []);
});
test('0원이던 세액이 새 파일에 적혀 오면 앞의 표시를 버리고 그 세액으로 센다', async t => {
  const x = place(t), of = v => F.csv([['카드 매출 승인내역'], ['거래일자', '거래시간', '카드사', '승인번호', '승인금액', '부가세'], ['2026-12-02', '10:00', '만든카드', '7', '110000', v]]);
  const a = await x.act('drop', {paths: [x.put('매출1.csv', of('0'))]}); assert.equal(a.snap.now.asks.some(q => q.type === 'zero'), true); const b = await x.act('drop', {paths: [x.put('매출2.csv', of('10000'))]}); assert.equal(b.snap.now.asks.length, 0); assert.equal(b.snap.now.vat.out, 10000);
});
test('문을 연 달을 몰라 세금이 더 나왔을 때만 그 달을 여쭙고, 고르시면 바로 다시 센다', async t => {
  const x = place(t), vat = async () => { const v = (await x.tax.snapshot()).now.vat; return [v.due, v.exempt, !!v.early, v.when || '']; };
  await x.act('drop', {paths: [x.put('달.csv', F.csv(F.cardMonths([['2026-03', 90, 40000000], ['2026-12', 9, 5000000]])))]}); await x.act('kind', {kind: 'simple', all: true}); await x.act('rate', {rate: 15});
  assert.deepEqual(await vat(), [90000, false, true, '2026-03'], '첫 매출이 3월이라 열 달로 본다'); assert.deepEqual(await (async () => { await x.act('born', {month: '2026-02'}); return vat(); })(), [90000, false, false, ''], '열한 달이면 4,909만 원이라 그대로다');
  await x.act('born', {month: '2026-01'}); assert.deepEqual(await vat(), [0, true, false, ''], '1월에 여셨으면 한 해 4,500만 원이라 내지 않는다'); await x.act('born', {month: '2025'}); assert.deepEqual(await vat(), [0, true, false, '']);
  await x.act('born', {month: '2026-11'}); assert.equal((await vat())[0], 90000, '첫 매출보다 늦은 달은 첫 매출을 따른다'); await x.act('born', {month: ''}); assert.equal((await x.tax.snapshot()).now.vat.when, '2026-03');
  for (const month of ['2026-13', '2027-01', '26', '2026-1', 202601]) assert.equal((await x.act('born', {month})).code, 'INVALID', String(month));
});
test('같은 결제가 면세분이 적힌 파일과 안 적힌 파일에 모두 있으면, 확인하신 뒤에는 어느 것을 먼저 넣어도 과세분만 센다', async t => {
  const plain = [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-07-02', '신한카드', '30000001', '20000']], split = [['매출내역'], ['매출일자', '승인번호', '카드종류', '거래금액', '면세금액', '부가세'], ['2026-07-02', '30000001', '신한카드', '20000', '10000', '909']];
  for (const files of [[plain, split], [split, plain]]) {
    const x = place(t), see = v => [v.slipG, v.credit, v.due]; for (const [i, f] of files.entries()) await x.act('drop', {paths: [x.put(i + '.csv', F.csv(f))]});
    assert.deepEqual(see((await x.tax.snapshot()).now.vat), [20000, 260, 1550], '처음 보는 모양의 파일에 적힌 면세는 확인하신 뒤에 믿는다'); assert.deepEqual(see((await agree(x)).now.vat), [10000, 130, 770]);
  }
});
test('올해 문을 연 가게는 앞 해 매출이 없으니 카드 매출 공제를 뺀다', async t => {
  const x = place(t), vat = async () => { const v = (await x.tax.snapshot()).now.vat; return [v.credit, v.held || 0, v.when || '']; };
  await x.act('drop', {paths: [x.put('달.csv', F.csv(F.cardMonths([['2026-10', 900, 1300000000]])))]}); assert.deepEqual(await vat(), [0, 10000000, '2026-10']);
  await x.act('born', {month: '2025'}); assert.deepEqual(await vat(), [0, 10000000, ''], '앞 해부터 여셨으면 앞 해 자료를 기다린다'); await x.act('born', {month: '2026-10'}); assert.deepEqual(await vat(), [10000000, 0, '']);
});
test('과세와 면세를 나눠 적었던 매출이 모두 면세라고 고쳐져 오면 앞의 과세분을 버린다', async t => {
  const x = place(t), t1 = (free, vat) => F.csv([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '면세금액', '부가세'], ['2026-10-05', '신한카드', '30000001', '20000', free, vat]]), now = async () => { const v = (await x.tax.snapshot()).now.vat; return [v.out, v.outG, v.slipG]; };
  await x.act('drop', {paths: [x.put('먼저.csv', t1('10000', '909'))]}); assert.deepEqual(await now(), [909, 10000, 10000]); await x.act('drop', {paths: [x.put('고침.csv', t1('20000', '0'))]}); assert.deepEqual(await now(), [0, 0, 0]);
});
test('낸 뒤에 보수의 합은 같아도 뗄 세금이 달라졌으면 그 달을 다시 알린다', async t => {
  const x = place(t), send = async pay => { const m = await x.act('payNew', {name: '정가상', work: '', pay}); return x.act('paySent', {id: m.id, pay}); }, a = await send(50500), b = await send(49500); assert.deepEqual([a.ok, b.ok], [true, true]);
  x.at = new Date(2027, 0, 4, 9); const due = async () => (await holds(x)).map(v => v.key); assert.deepEqual((await holds(x)).map(v => v.g), [3280]); assert.equal((await owed(x, '2026-12')).ok, true); assert.deepEqual(await due(), []);
  const db = path.join(x.dir, 'ud'), file = fs.readdirSync(db, {recursive: true}).find(n => /book\.sqlite$/.test(n)); const sql = new (require('node:sqlite').DatabaseSync)(path.join(db, file)); for (const r of sql.prepare("SELECT id,body FROM things WHERE kind='pay'").all()) sql.prepare("UPDATE things SET body=? WHERE kind='pay' AND id=?").run(JSON.stringify({...JSON.parse(r.body), pay: 50000}), r.id); sql.close();
  x.tax.close(); x.tax = reopen(x); t.after(() => x.tax.close()); assert.deepEqual(await due(), ['hold-2026-12']);
});
test('부가세를 확인하신 뒤에 문을 연 달을 새로 여쭐 일이 생기면 금액이 조금만 달라져도 다시 보인다', async t => {
  const x = place(t); await x.act('kind', {kind: 'simple'}); await x.act('rate', {rate: 15}); await x.act('drop', {paths: [x.put('통장.csv', F.csv(F.bank([['2026-01-05 10:00', '박가상', 0, 110000, 110000]]))), x.put('카드.csv', F.csv(F.cardSales([['2026-12-02', '11:00', '신한카드', '1', 5000000]])))]});
  const first = (await x.tax.snapshot()).now; assert.deepEqual([first.vat.due, first.vat.when], [0, undefined]); const seen = await x.act('seen', {key: first.key, due: 0}); assert.equal(seen.snap.showVat, false);
  const row = (await rowsOf(x)).find(r => r.name === '박가상'), own = await x.act('pick', {group: row.group, ans: 'own', key: first.key}); assert.equal(own.snap.now.vat.when, '2026-12'); assert.ok(own.snap.now.vat.due < 50000); assert.equal(own.snap.showVat, true); assert.equal((await x.act('seen', {key: first.key, due: own.snap.now.vat.due})).snap.showVat, false);
});
test('돌려받을 금액이나 신고 칸의 금액만 달라져도 앞서 쓴 글로는 보내지 않는다', async t => {
  const x = place(t), one = g => cards(['2026-10-05', '네이버광고', '111-11-11111', g, g / 10]); await x.act('drop', {paths: [x.put('카드.csv', one(100000))]}); x.at = new Date(2027, 0, 18, 9); const was = (await x.tax.snapshot()).filing;
  await x.act('dropFile', {id: (await rowsOf(x))[0].raws[0].fid}); await x.act('drop', {paths: [x.put('카드2.csv', one(200000))]}); const now = (await x.tax.snapshot()).filing; assert.deepEqual([was.vat.due, now.vat.due, was.vat.innN, now.vat.innN], [0, 0, 1, 1]); assert.notEqual(was.mark, now.mark);
});
test('파일에 적힌 상호와 대표자가 모두 아는 이름일 때만 저절로 넣고, 한 글자 상호도 알아본다', async t => {
  const x = place(t), T = x.at.getTime(), file = (d, shop, boss) => F.csv([...(shop ? [['상호', shop]] : []), ...(boss ? [['대표자명', boss]] : []), ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], [d, '신한카드', d.slice(-1), '11000']]), codes = async y => (await y.tax.snapshot()).last.files.map(f => f.ok ? 'OK' : f.code);
  await x.act('drop', {paths: [x.put('통장.csv', F.csv(F.bank([['2026-11-02 10:00', '박가상', 0, 11000, 11000]])))]}); await x.act('watch', {on: true}); arrive(x, T, '카드매출_다른가게.csv', file('2026-11-04', '다른상사', '김가상'), 60000); x.at = new Date(T + 120000); await x.tax.tick();
  assert.deepEqual(await codes(x), ['WHO'], '대표자만 알 때는 처음 보는 상호의 파일을 섞지 않는다');
  const y = place(t); await y.act('drop', {paths: [y.put('내 것.csv', file('2026-11-03', '(주)숲', ''))]}); await y.act('watch', {on: true}); arrive(y, T, '카드매출_숲.csv', file('2026-11-04', '숲', ''), 60000); y.at = new Date(T + 120000); await y.tax.tick(); assert.deepEqual(await codes(y), ['OK']);
});
test('이번에 줄어든 부가세와 다시 고르신 답에는 앞서 정하신 거래를 넣지 않는다', async t => {
  const x = place(t), food = (d, n) => [d, '만든카페' + n, '222-22-2222' + n, 100000, 10000, '선택불공제'], put = (name, ...rows) => x.act('drop', {paths: [x.put(name, F.csv(F.bizCards(rows)))]}), now = async () => (await x.tax.snapshot()).now, picks = async () => (await x.tax.ledger({})).rows.map(r => r.pick);
  await x.act('drop', {paths: [x.put('매출.csv', F.csv(F.cardSales([['2026-09-02', '11:00', '신한카드', '1', 5500000]])))]}); await x.act('rule', {on: false}); await put('가.csv', food('2026-09-03', 1), food('2026-09-04', 2)); await x.act('pick', {group: 'food', ans: 'staff', key: '2026H2'}); await x.act('asked');
  await put('나.csv', food('2026-10-05', 3)); const was = (await now()).vat.due; await x.act('pick', {group: 'food', ans: 'staff', key: '2026H2'}); const s = await now(), q = s.asks.find(a => a.key === 'food');
  assert.deepEqual([s.start, q.n, q.pick], [was, 1, 'staff'], '앞서 줄어든 부가세를 이번에 줄어든 것으로 말하지 않는다'); await x.act('pick', {group: 'food', ans: 'own', key: '2026H2'}); assert.deepEqual((await picks()).filter(Boolean), ['staff', 'staff', 'own']); assert.deepEqual([(await now()).start, (await now()).vat.due, was - s.vat.due], [was, was, 10000]);
});
/* 2026-12-23에 새로 지킨 것 */
test('내용이 같아도 이름에 적힌 카드사가 다른 파일은 따로 넣고, 같은 카드사의 사본은 한 번만 넣는다', async t => {
  const x = place(t), body = F.csv([['월별 매출내역'], ['매출년월', '매출건수', '매출금액'], ['2026-11', '1', '11000']]), n = async () => (await rowsOf(x)).map(r => r.g);
  await x.act('drop', {paths: [x.put('신한카드 매출내역.csv', body), x.put('삼성카드 매출내역.csv', body)]}); assert.deepEqual(await n(), [11000, 11000]); await x.act('drop', {paths: [x.put('신한카드 매출내역 (1).csv', body), x.put('내역.csv', body)]}); assert.deepEqual(await n(), [11000, 11000]);
  const files = [...new Set((await rowsOf(x)).map(r => r.raws[0].fid))]; assert.equal(files.length, 2); x.at = new Date(2027, 0, 18, 9); const pack = await x.act('vatMail', {key: '2026H2', text: 'a'}); assert.deepEqual([pack.ok, pack.left], [true, 0], '두 원본을 모두 찾는다');
});
test('상호와 대표자가 칸마다 적힌 파일은 상호를 상호와만 견주고, 처음 보는 계좌의 통장은 예금주가 같아도 저절로 넣지 않는다', async t => {
  const x = place(t), T = x.at.getTime(), file = (d, shop, boss) => F.csv([['상호', shop], ['대표자명', boss], ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], [d, '신한카드', d.slice(-1), '11000']]), code = async () => { const f = (await x.tax.snapshot()).last.files.at(-1); return f.ok ? 'OK' : f.code; };
  await x.act('drop', {paths: [x.put('내 것.csv', file('2026-11-03', '만든가게', '김가상'))]}); await x.act('watch', {on: true});
  arrive(x, T, '카드매출_다른가게.csv', file('2026-11-04', '김가상', '김가상'), 60000); x.at = new Date(T + 120000); await x.tax.tick(); assert.equal(await code(), 'WHO');
  const book = no => F.csv([['거래내역조회'], ['계좌번호', no, '예금주', '김가상'], ...F.bank([['2026-11-05 10:00', '박가상', 0, 11000, 11000]]).slice(2)]); await x.act('drop', {paths: [x.put('통장.csv', book('110-123-456789'))]});
  arrive(x, T, '거래내역조회_개인.csv', book('220-999-456789').replace('박가상', '최가상'), 180000); x.at = new Date(T + 240000); await x.tax.tick(); assert.equal(await code(), 'WHO', '사장님 개인 통장일 수 있다');
  arrive(x, T, '거래내역조회_가게.csv', book('110-123-456789').replace('박가상', '이가상'), 300000); x.at = new Date(T + 360000); await x.tax.tick(); assert.equal(await code(), 'OK');
});
test('손수 넣으신 합계와 저절로 읽은 합계가 다르면 다 세어 두고 한 번 여쭙는다', async t => {
  const x = place(t), T = x.at.getTime(), months = (g, n, m = '2026-12') => F.csv([['월별 카드매출'], ['사업자등록번호', F.ME], ['매출년월', '카드사', '매출건수', '매출금액'], [m, '신한카드', String(n), String(g)]]);
  await x.act('drop', {paths: [x.put('월별.csv', months(110000, 10))]}); await agree(x); await x.act('watch', {on: true}); arrive(x, T, '월별 카드매출.csv', months(220000, 20), 60000); x.at = new Date(T + 120000); await x.tax.tick();
  const s = await x.tax.snapshot(); assert.deepEqual([s.last.files[0].months, s.doubts, s.now.vat.outG, s.now.asks.length], [[{kind: 'card', month: '2026-12', g: 220000}], [], 330000, 1]);
  assert.equal((await x.act('pick', {group: s.now.asks[0].key, ans: 'same', key: '2026H2'})).snap.now.vat.outG, 220000);
});
test('사업자번호가 적힌 파일에 상호가 없으면 대표자가 어긋나지 않는 다른 파일의 상호를 이어 쓴다', async t => {
  const x = place(t), file = (d, ...facts) => F.csv([...facts, ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], [d, '신한카드', d.slice(-1), '11000']]);
  await x.act('drop', {paths: [x.put('가.csv', file('2026-11-03', ['상호', '만든가게'], ['대표자명', '김가상']))]}); await x.act('drop', {paths: [x.put('나.csv', file('2026-11-04', ['사업자등록번호', F.ME], ['대표자명', '김가상']))]});
  const {owner} = B.withBook(rootOf(x), path.join(x.dir, 'ud'), db => B.load(db)).prefs; assert.deepEqual([owner.name, owner.boss], ['만든가게', '김가상']);
});
test('묶음에 넣은 원본에 신고 기간 밖의 거래가 있으면 몇 개인지 알린다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('해.csv', F.csv(F.cardSales([['2026-05-03', '10:00', '신한카드', '1', 11000], ['2026-10-03', '10:00', '신한카드', '2', 11000]]))), x.put('하반기.csv', F.csv(F.cardSales([['2026-11-03', '10:00', '신한카드', '3', 11000]])))]});
  x.at = new Date(2027, 0, 18, 9); assert.equal((await x.act('vatMail', {key: '2026H2', text: 'a'})).wide, 1);
});
/* ── 읽은 금액 확인 ── */
/* 처음 보는 모양의 표. 산 것, 판 것, 적힌 합계와 맞지 않는 것 */
const ODDS = {
  buy: (g = 110000) => F.csv([['우리카드 쓴 내역'], ['이용일', '가맹점', '이용금액', '부가세', '공제여부'], ['2026-08-03', '만든문구', String(g), String(Math.round(g / 11)), '공제']]),
  sell: (g = 110000, free = 0) => F.csv([['가게 단말기 매출'], ['매출일', '승인번호', '카드종류', '결제금액', '면세금액', '취소여부'], ['2026-08-04', '40000001', '신한카드', String(g), String(free), ''], ['2026-08-05', '40000002', '신한카드', '-11000', '0', '취소']]),
};
test('처음 보는 모양의 파일은 확인하시기 전까지 판 것은 다 세고 산 것은 빼 주지 않으며, 확인하신 모양은 다시 여쭙지 않는다', async t => {
  const x = place(t), a = await x.act('drop', {paths: [x.put('산 것.csv', ODDS.buy()), x.put('판 것.csv', ODDS.sell(110000, 110000))]});
  assert.deepEqual(a.read.map(f => f.months), [[{kind: 'biz', month: '2026-08', g: 110000}], [{kind: 'card', month: '2026-08', g: 99000}]]);
  assert.deepEqual([a.snap.now.vat.out, a.snap.now.vat.inn, a.snap.unknown.length], [10000, 0, 0]); const of = name => a.snap.doubts.find(d => d.name === name + '.csv').id; assert.deepEqual(a.snap.doubts.map(d => [d.name, d.off, d.months.length]).sort(), [['산 것.csv', false, 1], ['판 것.csv', false, 1]]);
  const why = (await rowsOf(x)).map(r => [r.g, r.io, r.why]); assert.deepEqual(why, [[110000, 'out', '읽은 금액 확인 전'], [110000, 'in', '읽은 금액 확인 전'], [-11000, 'move', '읽은 금액 확인 전']]);
  const b = await x.act('sure', {id: of('산 것'), ok: true}); assert.deepEqual([b.name, b.form, b.snap.now.vat.inn, b.snap.doubts.length], ['산 것.csv', true, 10000, 1]);
  const c = await x.act('sure', {id: of('판 것'), ok: true}); assert.deepEqual([c.snap.now.vat.out, c.snap.doubts], [0, []], '면세라고 적힌 것과 취소를 이제 믿는다');
  // 되돌리면 다시 확인 전이다
  const back = await x.act('undo', {token: c.undo}); assert.deepEqual([back.snap.now.vat.out, back.snap.doubts.length], [10000, 1]); await agree(x);
  // 같은 모양은 앱을 껐다 켜도, 같은 모양의 다른 파일을 넣어도 여쭙지 않는다
  const more = await x.act('drop', {paths: [x.put('산 것 9월.csv', ODDS.buy(220000).replace('2026-08-03', '2026-09-03'))]}); assert.deepEqual([more.snap.now.vat.inn, more.snap.doubts], [30000, []]);
  assert.equal((await x.act('sure', {id: of('산 것'), ok: true})).code, 'INVALID', '이미 정하신 파일이다');
});
test('적힌 합계와 어긋난 파일은 같은 모양을 확인하신 적이 있어도 파일마다 여쭙고, 그 확인은 그 파일에만 쓴다', async t => {
  const x = place(t), file = (day, total) => F.csv([['일별 단말기 매출'], ['매출일', '카드종류', '결제금액', '매출건수'], [day, '신한카드', '11000', '1'], [day, '삼성카드', '22000', '1'], [day, '신한카드', '33000', '1'], ['합계', '', String(total), '3']]);
  const a = await x.act('drop', {paths: [x.put('1.csv', file('2026-08-03', 77000))]}); assert.deepEqual([a.snap.doubts.map(d => d.off), a.snap.now.vat.outG], [[true], 66000]);
  const b = await x.act('sure', {id: a.snap.doubts[0].id, ok: true}); assert.deepEqual([b.form, b.snap.doubts], [false, []]);
  assert.deepEqual((await x.act('drop', {paths: [x.put('2.csv', file('2026-09-03', 88000))]})).snap.doubts.map(d => [d.name, d.off]), [['2.csv', true]]);
  // 합계와 꼭 맞으면 처음 보는 모양이어도 여쭙지 않는다
  assert.deepEqual((await x.act('drop', {paths: [x.put('3.csv', file('2026-10-03', 66000))]})).snap.doubts.map(d => d.name), ['2.csv']);
});
test('금액이 다르다고 하시면 장부에 둔 채 칸을 다시 여쭙고, 새 칸으로 읽은 것이 앞의 것을 바꾼다', async t => {
  const x = place(t), file = F.csv([['단말기 매출 모음'], ['매출일', '카드종류', '승인번호', '결제금액', '실제금액'], ['2026-08-03', '신한카드', '1', '11000', '110000'], ['2026-08-04', '신한카드', '2', '22000', '220000']]);
  const a = await x.act('drop', {paths: [x.put('모음.csv', file)]}), [d] = a.snap.doubts; assert.equal(a.snap.now.vat.outG, 33000);
  const no = await x.act('sure', {id: d.id, ok: false}), [u] = no.snap.unknown; assert.deepEqual([no.ok, no.snap.now.vat.outG, no.snap.unknown.length, u.again, u.id === d.id], [true, 33000, 1, true, true]);
  const col = u.head.indexOf('실제금액'), old = u.at.total ?? u.at.inn, key = u.at.total === undefined ? 'inn' : 'total'; assert.equal(u.head[old], '결제금액', '지금 읽은 칸이 골라져 있다');
  const {kind, ...at} = u.at, fix = await x.act('map', {id: u.id, kind, at: {...at, [key]: col}}); assert.equal(fix.ok, true, JSON.stringify(fix).slice(0, 300));
  assert.deepEqual([fix.snap.now.vat.outG, fix.snap.unknown.length, fix.snap.doubts.length, (await rowsOf(x)).filter(r => r.g).length], [330000, 0, 1, 2], '칸이 바뀌었으니 새로 읽은 금액을 한 번 여쭙는다');
  assert.deepEqual((await agree(x)).doubts, []);
  // 칸을 다시 고르지 않고 그 파일을 빼시면 장부에서도 빠지고, 되돌리실 수 있다
  const y = place(t), b = await y.act('drop', {paths: [y.put('모음.csv', file)]}); await y.act('sure', {id: b.snap.doubts[0].id, ok: false});
  const out = await y.act('forget', {id: b.snap.doubts[0].id}); assert.deepEqual([out.name, out.snap.tally.entries, out.snap.unknown], ['모음.csv', 0, []]); assert.equal((await y.act('undo', {token: out.undo})).snap.now.vat.outG, 33000);
});
test('금액이 다르다고 하신 뒤 앱을 껐다 켜도 그 파일은 장부에 확인 전으로 남아 있다', async t => {
  const x = place(t), a = await x.act('drop', {paths: [x.put('산 것.csv', ODDS.buy())]}); await x.act('sure', {id: a.snap.doubts[0].id, ok: false}); x.tax.close();
  const again = x.keep(createSolioTax({userData: path.join(x.dir, 'ud'), getAuthState: () => ({signedIn: true, account: {synk_user_id: x.user}, sessionGeneration: 1}), clock: () => x.at, onChanged: () => {}})), s = await again.snapshot();
  assert.deepEqual([s.unknown, s.doubts.length, s.now.vat.inn], [[], 1, 0]);
});
test('파일에서 읽은 달마다의 금액은 장부에 선 매출과 같다', async t => {
  // 보인 금액에서 세지 않은 것을 빼면 장부의 매출이다. 홈택스 다섯 가지와 통장을 함께 넣어도 겹치는지 여쭙지 않는다
  const x = place(t), days = [['2026-07-02', '11:00', '신한카드', '1', 110000], ['2026-07-09', '11:00', '신한카드', '2', 220000], ['2026-08-02', '11:00', '삼성카드', '3', 330000], ['2026-08-03', '11:00', '삼성카드', '4', 55000]];
  const r = await x.act('drop', {paths: [['카드합계.csv', F.cardMonths([['2026-07', 2, 330000], ['2026-08', 3, 440000]])], ['카드건별.csv', F.cardSales(days)], ['현금.csv', F.cashes([['2026-07-03 10:00', 66000, 'c1']])], ['산 카드.csv', F.bizCards([['2026-07-11', '만든문구', '222-22-22225', 20000, 2000]])], ['계산서.csv', F.invoices('io', [['2026-07-15', 'b-1', '222-33-44444', '만든상사', 100000, 10000, '촬영']])], ['통장.csv', F.bank([['2026-07-04 01:00', '신한카드', 0, 108900, 1]])]].map(([n, v]) => x.put(n, F.csv(v)))});
  assert.deepEqual([r.read.every(f => f.ok), r.snap.unknown, r.snap.doubts, r.snap.now.asks.filter(q => q.type === 'twice')], [true, [], [], []]);
  const shown = {}; for (const f of r.read) for (const m of f.months) if (['card', 'cash', 'io'].includes(m.kind)) shown[m.month] = (shown[m.month] || 0) + m.g;
  const rows = await rowsOf(x), sum = (io, m, why) => rows.filter(e => e.date.startsWith(m) && e.io === io && (why ? /매출/.test(e.why) && !e.raws.some(z => z.kind === 'bank') : true)).reduce((n, e) => n + e.g, 0);
  for (const m of ['2026-07', '2026-08']) assert.equal(shown[m] - sum('move', m, true), sum('in', m), m);
  assert.deepEqual([sum('in', '2026-07'), sum('in', '2026-08')], [330000 + 66000 + 110000, 440000]);
});
test('보관해 둔 원본이 없으면 칸을 다시 여쭐 수 없다고 말하고, 같은 파일을 다시 넣으시면 이어서 여쭌다', async t => {
  const x = place(t), f = x.put('산 것.csv', ODDS.buy()), a = await x.act('drop', {paths: [f]}), [d] = a.snap.doubts; fs.rmSync(path.join(rootOf(x), '원본'), {recursive: true});
  const no = await x.act('sure', {id: d.id, ok: false}); assert.equal(no.ok, false); assert.match(no.message, /같은 파일을 한 번 더 넣으신 뒤/); assert.deepEqual((await x.tax.snapshot()).unknown, []);
  const more = await x.act('drop', {paths: [f]}); assert.equal(more.read[0].code, 'SAME'); assert.equal((await x.act('sure', {id: d.id, ok: false})).snap.unknown.length, 1);
});
test('모양을 확인하신 뒤에도 적힌 합계와 어긋나면 다시 여쭙고, 어긋난 파일에 하신 확인은 같은 모양의 다른 파일로 번지지 않는다', async t => {
  const rows = (day, total) => F.csv([['일별 단말기 매출'], ['매출일', '카드종류', '결제금액', '매출건수'], [day, '신한카드', '11000', '1'], [day, '삼성카드', '22000', '1'], ...(total ? [['합계', '', String(total), '2']] : [])]);
  const x = place(t), see = async (n, ...v) => (await x.act('drop', {paths: [x.put(n + '.csv', rows(...v))]})).snap.doubts.map(d => [d.name, d.off]);
  assert.deepEqual(await see(1, '2026-08-03'), [['1.csv', false]]); await agree(x); assert.deepEqual(await see(2, '2026-09-03'), []); assert.deepEqual(await see(3, '2026-10-03', 77000), [['3.csv', true]], '확인하신 모양이어도 합계가 다르다');
  const y = place(t), put = async (n, ...v) => (await y.act('drop', {paths: [y.put(n + '.csv', rows(...v))]})).snap.doubts.map(d => [d.name, d.off]);
  assert.deepEqual(await put(1, '2026-08-03', 77000), [['1.csv', true]]); await agree(y); assert.deepEqual(await put(2, '2026-09-03'), [['2.csv', false]], '어긋난 파일을 맞다고 하신 것은 그 파일 이야기다');
  // 홈택스가 내준 모양이어도 적힌 합계와 다르면 여쭙는다
  const z = place(t), tax = [...F.cardSales([['2026-08-03', '11:00', '신한카드', '1', 11000], ['2026-08-04', '11:00', '신한카드', '2', 22000]]), ['합계', '', '', '', '99,000', '']]; assert.deepEqual((await z.act('drop', {paths: [z.put('승인.csv', F.csv(tax))]})).snap.doubts.map(d => d.off), [true]);
});
test('시트가 여럿인 파일은 처음 보는 시트의 줄만 확인 전으로 두고, 나중에 칸을 골라 주신 시트는 따로 확인받는다', async t => {
  const odd = [['가게 단말기 매출'], ['매출일', '승인번호', '카드종류', '결제금액', '면세금액'], ['2026-08-04', '40000001', '신한카드', '110000', '110000']], x = place(t), a = await x.act('drop', {paths: [x.put('묶음.xls', F.xls([F.bizCards([['2026-08-11', '만든문구', '222-22-22225', 100000, 10000]]), odd]))]});
  assert.deepEqual([a.snap.doubts.length, a.snap.doubts[0].months.map(m => m.kind), a.read[0].months.map(m => m.kind).sort(), a.snap.now.vat.inn, a.snap.now.vat.out], [1, ['card'], ['biz', 'card'], 10000, 10000], '아는 모양의 시트는 그대로 센다');
  const y = place(t), b = await y.act('drop', {paths: [y.put('둘.xls', F.xls([odd, [...ODD, ['2026-08-05', '가상', '5500']]]))]}); assert.deepEqual([b.snap.doubts.length, b.snap.unknown.length], [1, 1]); const [u] = b.snap.unknown;
  const c = await y.act('sure', {id: b.snap.doubts[0].id, ok: true}); assert.deepEqual([c.snap.doubts, c.snap.now.vat.out], [[], 0]);
  const d = await y.act('map', {id: u.id, kind: 'biz', at: {date: 0, shop: 1, total: 2}}); assert.equal(d.ok, true, JSON.stringify(d).slice(0, 200)); assert.deepEqual([d.snap.doubts.length, d.snap.now.asks.length], [1, 0], '새로 고르신 시트는 아직 확인 전이다'); assert.equal((await agree(y)).now.asks.length, 3, '확인하시면 다른 지출처럼 가게에서 쓴 것인지 여쭌다');
});
test('확인 전 파일은 이미 확인된 같은 결제의 공제를 막지도, 여쭐 것을 대신 정하지도 않는다', async t => {
  const x = place(t), plain = shop => F.csv(F.bizCards([['2026-08-03', shop, '', 100000, 10000]])), odd = shop => F.csv([['우리카드 쓴 내역'], ['이용일', '가맹점', '이용금액', '부가세', '공제여부'], ['2026-08-03', shop, '110000', '10000', '공제']]), inn = r => [r.snap.now.vat.inn, r.snap.now.asks.length, r.snap.tally.entries];
  assert.deepEqual(inn(await x.act('drop', {paths: [x.put('홈택스.csv', plain('만든문구'))]})), [10000, 0, 1]); assert.deepEqual(inn(await x.act('drop', {paths: [x.put('카드사.csv', odd('만든문구'))]})), [10000, 0, 1]);
  const y = place(t); await y.act('drop', {paths: [y.put('홈택스.csv', plain('들꽃식당'))]}); const r = await y.act('drop', {paths: [y.put('카드사.csv', odd('들꽃식당'))]}); assert.deepEqual(inn(r), [0, 1, 1], '식당은 그대로 여쭙는다');
});
test('홈택스 합계를 다시 받아 금액이 바뀌어도 앞에서 고르신 분류가 남고, 장부에는 한 거래로 보인다', async t => {
  const x = place(t), put = g => x.act('drop', {paths: [x.put(g + '.csv', F.csv(F.cardMonths([['2026-08', 3, g]])))]}); await put(110000);
  const [e] = await rowsOf(x); assert.equal((await x.act('cat', {id: e.id, cat: '가족사진'})).ok, true); await put(220000); const rows = await rowsOf(x);
  assert.deepEqual(rows.map(r => [r.g, r.cat, r.raws.map(z => [z.file, z.g, !!z.twin])]), [[220000, '가족사진', [['220000.csv', 220000, false], ['110000.csv', 110000, true]]]]);
});
test('확인하신 모양이라도 다른 칸으로 다시 읽으시면, 새 칸으로 읽은 금액을 한 번 더 여쭌다', async t => {
  const x = place(t), file = (day, total) => F.csv([['단말기 매출 모음'], ['매출일', '카드종류', '승인번호', '결제금액', '실제금액'], [day, '신한카드', '1', '11000', '110000'], [day, '신한카드', '2', '22000', '220000'], ...(total ? [['합계', '', '', String(total), '330000']] : [])]);
  await x.act('drop', {paths: [x.put('1.csv', file('2026-08-03'))]}); await agree(x); const [d] = (await x.act('drop', {paths: [x.put('2.csv', file('2026-09-03', 44000))]})).snap.doubts; assert.deepEqual([d.name, d.off], ['2.csv', true]);
  const [u] = (await x.act('sure', {id: d.id, ok: false})).snap.unknown, {kind, ...at} = u.at, key = at.total === undefined ? 'inn' : 'total', fix = await x.act('map', {id: u.id, kind, at: {...at, [key]: u.head.indexOf('실제금액')}}); assert.equal(fix.ok, true);
  assert.deepEqual(fix.snap.doubts.map(z => [z.name, z.off]), [['2.csv', false]]); assert.equal(fix.snap.now.vat.outG, 33000 + 330000);
});
test('확인 전 파일에 적힌 금액이나 공제라는 말은 믿는 파일에 적힌 것을 덮지 않고, 세금은 어느 답보다 적지 않게 센다', async t => {
  // 승인번호가 같은 결제. 뒤에 받은 파일은 부가세가 다르게 적혀 있고, 적힌 합계도 어긋나 아직 믿을 수 없다
  const x = place(t), card = (vat, ...more) => F.csv([['우리카드 쓴 내역'], ['이용일', '승인번호', '가맹점', '이용금액', '부가세', '공제여부'], ['2026-08-03', '30012345', '만든문구', '110000', vat, '공제'], ...more]);
  await x.act('drop', {paths: [x.put('먼저.csv', card('10000'))]}); assert.equal((await agree(x)).now.vat.inn, 10000);
  const r = await x.act('drop', {paths: [x.put('뒤.csv', card('5000', ['합계', '', '', '990000', '', '']))]}); assert.deepEqual([r.snap.doubts.map(d => d.name), r.snap.now.vat.inn, r.snap.tally.entries, (await rowsOf(x))[0].vat], [['뒤.csv'], 5000, 1, 10000], '맞다고 하시면 부가세가 5,000원이라, 덜 빼 주는 쪽을 보인다');
  const w = place(t); await w.act('drop', {paths: [w.put('먼저.csv', card('5000'))]}); await agree(w); assert.equal((await w.act('drop', {paths: [w.put('뒤.csv', card('10000', ['합계', '', '', '990000', '', '']))]})).snap.now.vat.inn, 5000);
  // 간이과세자에게 산 것은 홈택스가 공제라고 적었을 때만 빼 준다. 처음 보는 표의 「공제」는 확인하신 뒤에 믿는다
  const y = place(t); await y.act('drop', {paths: [y.put('홈택스.csv', F.csv(F.bizCards([['2026-08-03', '만든문구', '', 100000, 10000, '', '간이과세자']])))]});
  const s = await y.act('drop', {paths: [y.put('카드사.csv', F.csv([['우리카드 쓴 내역'], ['이용일', '가맹점', '이용금액', '부가세', '공제여부'], ['2026-08-03', '만든문구', '110000', '10000', '공제']]))]});
  assert.deepEqual([s.snap.doubts.length, s.snap.now.vat.inn], [1, 0]); assert.equal((await agree(y)).now.vat.inn, 10000);
});
/* 검수에서 재현된 것 (2026-12-23 밤) */
const MONTHLY = F.csv([['월별 매출내역'], ['매출년월', '매출건수', '매출금액'], ['2026-11', '1', '11000']]), putAll = async (x, body, ...names) => { let r; for (const n of names) r = await x.act('drop', {paths: [x.put(n + '.csv', body)]}); return r; };
const watching = async x => { const T = Date.now(); x.at = new Date(T); await x.act('watch', {on: true}); let n = 0; return async (name, data) => { n++; arrive(x, T, name, data, n * 120000 - 60000); x.at = new Date(T + n * 120000); await x.tax.tick(); return (await x.tax.snapshot()).last?.files.at(-1); }; };
test('내용이 같은 두 카드사의 파일은 어떤 차례로 넣어도 둘 다 들어간다', async t => {
  const [a, b, c] = ['내역', '신한카드 매출내역', '국민카드 매출내역'];
  for (const names of [[a, b, c], [b, c, a], [b, a, c], [c, b, b + ' (1)']]) { const x = place(t); await putAll(x, MONTHLY, ...names); assert.deepEqual((await rowsOf(x)).map(r => r.g), [11000, 11000], names.join()); }
  // 이름이 길어 화면에서 잘려도 카드사는 끝까지 본다
  const x = place(t), long = 'a'.repeat(118); await putAll(x, MONTHLY, long + ' 신한카드 매출', long + ' 국민카드 매출'); assert.equal((await rowsOf(x)).length, 2);
});
test('빼신 카드사 파일은 같은 내용의 다른 파일이 있어도 되살아나거나 두 번 들어가지 않는다', async t => {
  const x = place(t), fid = async name => (await rowsOf(x)).flatMap(r => r.raws).find(r => r.file.startsWith(name))?.fid, [a, b] = ['신한카드 매출내역', '국민카드 매출내역']; await putAll(x, MONTHLY, a, b);
  await x.act('dropFile', {id: await fid(b)}); const come = await watching(x); await come(b + '.csv', MONTHLY); assert.deepEqual((await rowsOf(x)).map(r => r.raws[0].file), [a + '.csv']);
  const y = place(t), of = async name => (await rowsOf(y)).flatMap(r => r.raws).find(r => r.file.startsWith(name)).fid; await putAll(y, MONTHLY, a, b); await y.act('drop', {paths: [y.put('산 카드.csv', cards(NAMED.place('2026-08-03')))]});
  // 다음 파일을 빼실 때 앞에 빼신 파일이 아주 지워진다. 그 뒤에 남은 파일을 다시 넣어도 같은 파일이다
  await y.act('dropFile', {id: await of(a)}); await y.act('dropFile', {id: await of('산 카드')}); assert.equal((await putAll(y, MONTHLY, b)).read[0].code, 'SAME'); assert.equal((await rowsOf(y)).length, 1);
});
test('같은 통장을 다른 꼴의 파일로 한 번 더 넣으셔도 두 번 세지 않고, 앞서 정하신 답과 이름이 그대로 남는다', async t => {
  const won = n => n.toLocaleString('en-US'), days = [['2026-07-03 09:10', '박가상', 0, 330000, 1330000], ['2026-07-10 11:00', '만든빌딩', 550000, 0, 780000], ['2026-08-03 14:20', '최가상', 0, 440000, 1220000], ['2026-08-21 10:05', '만든상회', 22000, 0, 1198000], ['2026-09-07 16:40', '정가상', 0, 220000, 1418000]];
  // 앞의 파일을 받으신 날에 더 들어온 것까지 든 새 파일이다. 휴대폰 앱의 것은 날짜와 시각이 나뉘고, 금액이 한 칸이고, 새것부터 적히고, 적요가 다르다
  const full = [...days, ['2026-09-07 18:00', '송가상', 0, 110000, 1528000], ['2026-09-07 19:00', '한가상', 0, 330000, 1858000], ['2026-10-02 10:00', '서가상', 0, 55000, 1913000]], sale = rows => rows.reduce((n, r) => n + r[3], 0);
  const app = (rows, no) => [...(no ? [['계좌번호', no]] : []), ['거래일자', '거래시간', '거래구분', '거래금액', '거래후잔액', '적요'], ...[...rows].reverse().map(([d, n, o, i, left]) => [d.slice(0, 10), d.slice(11) + ':00', o ? '출금' : '입금', won(o || i), won(left), '이체 ' + n])], plain = rows => [['거래일자', '내용', '출금액', '입금액'], ...rows.map(([d, n, o, i]) => [d.slice(0, 10), n, won(o), won(i)])];
  const seen = async x => (await x.tax.ledger({year: '2026'})).rows, came = l => l.filter(r => r.io === 'in' && !r.own).reduce((n, r) => n + r.g, 0), add = async (x, name, rows) => { const r = await x.act('drop', {paths: [x.put(name + '.csv', F.csv(rows))]}); assert.equal(r.read[0].ok, true, name); return r.read[0]; };
  for (const [name, a, b] of [['번호 없는 앱의 파일', F.bank(days), app(full)], ['번호를 가린 파일', F.bank(days), F.bank(full, {no: '111-222-***444'})], ['번호는 같고 적요가 다른 파일', F.bank(days), app(full, '111-222-333444')], ['앱의 파일이 먼저', app(days), F.bank(full)], ['남은 돈이 없는 파일', F.bank(days), plain(full)]]) {
    const x = place(t); await add(x, '앞', a); const names = (await seen(x)).map(r => r.name), r = await add(x, '뒤', b), l = await seen(x);
    assert.deepEqual([l.length, came(l), r.added], [8, sale(full), 3], name); assert.deepEqual(names.filter(n => !l.some(e => e.name === n)), [], name + ': 앞서 보시던 이름이 바뀐다');
  }
  // 답하신 뒤에 다른 꼴로 다시 받아 넣고 앞의 파일을 빼셔도, 그 거래는 답하신 그대로다
  const x = place(t); await add(x, '앞', F.bank(days)); const [first] = await seen(x); assert.equal((await x.act('pick', {group: first.group, ans: 'own', mark: first.mark, id: first.id})).ok, true); await add(x, '뒤', app(full)); await x.act('dropFile', {id: first.raws[0].fid});
  const left = await seen(x); assert.deepEqual([left.length, left.find(r => r.id === first.id)?.own, came(left)], [8, true, sale(full) - 330000]);
  // 다른 계좌에서 우연히 같은 날 같은 금액이 오간 것은 그대로 둘로 센다. 같은 은행의 같은 꼴이라 계좌를 모르는 두 파일도, 가린 번호의 보이는 자리가 다른 파일도 그렇다
  const other = [['2026-07-03 09:10', '박가상', 0, 330000, 5330000], ['2026-07-15 10:00', '오가상', 0, 70000, 5400000], ['2026-08-03 14:20', '최가상', 0, 440000, 5840000], ['2026-08-30 09:00', '유가상', 0, 90000, 5930000]];
  for (const [name, a, b] of [['번호 없는 다른 계좌', F.bank(days), app(other)], ['같은 꼴의 다른 계좌', app(days), app(other)], ['보이는 자리가 다른 번호', F.bank(days), F.bank(days, {no: '111-299-***444'})]]) { const y = place(t); await add(y, '앞', a); await add(y, '뒤', b); const l = await seen(y); assert.equal(l.length, days.length + b.length - (name === '보이는 자리가 다른 번호' ? 3 : 1), name); }
});
test('사업자번호가 맞아도 손수 넣으신 적 없는 계좌의 통장은 저절로 넣지 않고, 칸을 모르는 표는 넣지 않았다고 알린다', async t => {
  const x = place(t), book = (no, name) => F.csv([['사업자등록번호', F.ME], ...F.bank([['2026-11-05 10:00', name, 0, 11000, 11000]], {no})]); await x.act('drop', {paths: [x.put('통장.csv', book('110-123-456789', '박가상'))]}); const come = await watching(x);
  assert.equal((await come('거래내역조회_개인.csv', book('220-999-456789', '최가상'))).code, 'WHO'); assert.equal((await come('거래내역조회_가게.csv', book('110-123-456789', '이가상'))).ok, true);
  assert.equal((await come('매출내역.csv', F.csv(ODD))).code, 'COLS'); assert.deepEqual((await x.tax.snapshot()).unknown, []);
});
test('칸을 여쭐 표가 가득 찼으면 금액이 다르다고 하신 파일도 앞의 표부터 정하시게 한다', async t => {
  const x = place(t), a = await x.act('drop', {paths: [x.put('산 것.csv', ODDS.buy())]}); await x.act('drop', {paths: Array.from({length: 30}, (_, i) => x.put(`모름${i}.csv`, F.csv([...ODD, ['2026-07-05', '가상' + i, '1000']])))});
  const no = await x.act('sure', {id: a.snap.doubts[0].id, ok: false}), s = await x.tax.snapshot(); assert.match(no.message, /앞의 표부터/); assert.deepEqual([s.unknown.length, s.doubts.length], [30, 1]);
});
test('고르신 칸으로 읽지 못해도 금액이 다르다고 하신 표시가 남아, 그 파일을 빼실 수 있다', async t => {
  const x = place(t), a = await x.act('drop', {paths: [x.put('묶음.xls', F.xls([[['우리카드 쓴 내역'], ['이용일', '가맹점', '이용금액', '비고'], ['2026-08-03', '만든문구', '110000', '']], [...ODD, ['2026-08-05', '가상', '5500']]]))]}), id = a.snap.doubts[0].id;
  const [u] = (await x.act('sure', {id, ok: false})).snap.unknown, bad = await x.act('map', {id: u.id, kind: 'biz', at: {date: 1, total: 3}}); assert.equal(bad.ok, false); assert.equal((await x.tax.snapshot()).unknown[0].again, true);
  assert.equal((await x.act('forget', {id})).snap.tally.entries, 0);
});
test('읽은 금액을 확인하시기 전인 파일의 원본은 신고 자료에 넣지 않고, 세금 낸 줄뿐인 해의 장부는 내보내지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('산 것.csv', ODDS.buy()), ...fill(x).slice(0, 1)]}); x.at = new Date(2027, 0, 18, 9);
  assert.equal((await x.act('vatMail', {key: '2026H2', text: 'a'})).held, 1); const y = place(t); await y.act('drop', {paths: [y.put('산 것.csv', ODDS.buy()), ...fill(y).slice(0, 1)]}); await agree(y); y.at = new Date(2027, 0, 18, 9); assert.equal((await y.act('vatMail', {key: '2026H2', text: 'a'})).held, 0);
  const z = place(t); await z.act('drop', {paths: [z.put('통장.csv', F.csv(F.bank([['2026-07-20 09:00', '부가가치세', 500000, 0, 1]])))]}); assert.equal((await rowsOf(z))[0].io, 'tax'); assert.equal((await z.act('export', {year: '2026'})).ok, false);
});
test('확인 전인 두 파일에 같은 달의 금액이 다르게 적혀 있으면, 넣은 차례와 상관없이 매출은 큰 금액을 센다', async t => {
  const file = g => F.csv([['가게 단말기 매출'], ['매출년월', '카드종류', '결제금액', '매출건수'], ['2026-08', '신한카드', String(g), '3']]), sum = async (...l) => { const x = place(t); for (const g of l) await x.act('drop', {paths: [x.put(g + '.csv', file(g))]}); return (await x.tax.snapshot()).now.vat.outG; };
  const [a, b] = [await sum(220000, 110000), await sum(110000, 220000)]; assert.equal(a, b); assert.ok(a >= 220000);
});
test('다시 받은 파일에 모두 면세라고 적혀 있으면 앞에 적힌 세액을 함께 버리고, 세액 0원으로만 고쳐 왔으면 면세라는 표시를 버린다', async t => {
  const x = place(t), file = (sort, vat) => F.csv([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '과세구분', '부가세'], ['2026-08-03', '신한카드', '40000001', '110000', sort, vat]]), put = async (...v) => { await x.act('drop', {paths: [x.put(v.join('_') + '.csv', file(...v))]}); const s = await agree(x), [e] = await rowsOf(x); return [s.tally.entries, s.now.vat.out, e.vat, e.ask || '']; };
  assert.deepEqual(await put('과세', '10000'), [1, 10000, 10000, '']); assert.deepEqual(await put('면세', '0'), [1, 0, 0, '']); assert.deepEqual((await put('', '0')).slice(0, 2), [1, 10000], '세액이 0원이라고만 적힌 매출은 면세인지 여쭙기 전까지 과세로 센다');
});
test('빼신 파일을 지우는 사이에 같은 파일을 다시 넣으셨으면 지우지 않는다', async t => {
  const x = place(t); await x.act('drop', {paths: [x.put('가.csv', cards(NAMED.place('2026-08-03'))), x.put('나.csv', cards(NAMED.place('2026-08-04', 200000)))]}); const drop = B.dropFiles; t.after(() => { B.dropFiles = drop; }); const ids = (await rowsOf(x)).map(r => r.raws[0].fid);
  await x.act('dropFile', {id: ids[0]}); B.dropFiles = (db, l) => { for (const id of l) db.prepare('UPDATE files SET off=0 WHERE id=?').run(id); return drop(db, l); }; await x.act('dropFile', {id: ids[1]}); B.dropFiles = drop;
  const again = reopen(x); x.keep(again); x.tax.close(); assert.deepEqual((await again.ledger({})).rows.map(r => r.raws[0].fid), [ids[0]]);
});
test('법인 이름을 괄호 안에 적은 예금주도 같은 가게로 본다', async t => {
  const x = place(t), a = F.csv([['상호', '주식회사 만든사진관'], ['대표자명', '홍가상'], ['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-11-03', '신한카드', '3', '11000']]);
  await x.act('drop', {paths: [x.put('가.csv', a)]}); const off = await x.act('dropFile', {id: (await rowsOf(x))[0].raws[0].fid}); x.at = new Date(x.at.getTime() + 60000); await x.act('drop', {paths: [x.put('나.csv', F.csv(F.bank([['2026-11-05 09:00', '가', 0, 100, 100]])).replace('김가상', '홍가상((주)만든사진관)'))]}); assert.equal((await x.act('undo', {token: off.undo})).ok, true);
});
test('금액 칸을 다시 고르신 시트만 바뀌고, 다음에 받는 같은 모양의 파일도 그 시트만 새 칸으로 읽는다', async t => {
  const sheet = (title, day, g) => [[title], ['승인일자', '가맹점명', '카드사', '승인금액', '결제금액'], [day, '만든가게', '신한카드', String(g), String(g * 2)], [day, '만든문구', '신한카드', String(g), String(g * 2)]], file = m => F.xls([sheet('카드 매출내역', `2026-${m}-04`, 11000), sheet('사업용 카드 사용내역', `2026-${m}-05`, 33000)]);
  const x = place(t), sums = async m => { const l = (await rowsOf(x)).filter(r => r.date.startsWith('2026-' + m)); return ['card', 'biz'].map(k => l.filter(r => r.raws[0].kind === k).reduce((n, r) => n + r.g, 0)); }, a = await x.act('drop', {paths: [x.put('8.xls', file('08'))]}); assert.deepEqual(await sums('08'), [22000, 66000]);
  const [u] = (await x.act('sure', {id: a.snap.doubts[0].id, ok: false})).snap.unknown, {kind, ...at} = u.at; assert.equal(kind, 'card'); const key = at.total === undefined ? 'inn' : 'total', fix = await x.act('map', {id: u.id, kind, at: {...at, [key]: u.head.indexOf('결제금액')}}); assert.equal(fix.ok, true, fix.message);
  assert.deepEqual(await sums('08'), [44000, 66000]); await agree(x); await x.act('drop', {paths: [x.put('9.xls', file('09'))]}); assert.deepEqual(await sums('09'), [44000, 66000]);
});
test('면세 계산서가 두 파일에 겹쳐도 낼 부가세가 숫자이고, 바뀐 칸만 새 파일을 따른다', async t => {
  const x = place(t), free = item => F.xls([F.invoices('io', [['2026-08-10', 'free-1', '222-33-44444', '만든서점', 110000, 0, item]], {free: true})]);
  await x.act('drop', {paths: [x.put('매출.xls', F.xls([F.invoices('io', [['2026-08-05', 'a-1', '222-33-44444', '가나상사', 1000000, 100000]])])), x.put('면세1.xls', free('')), x.put('면세2.xls', free('책'))]});
  const s = await agree(x), l = await rowsOf(x); assert.deepEqual([s.now.vat.out, s.now.vat.due, s.tally.entries, l.map(e => e.vat).sort()], [100000, 100000, 2, [0, 100000]]);
});
test('내용이 같은 파일을 이름만 바꿔 여러 번 넣어도 카드사마다 한 번만 센다', async t => {
  const x = place(t), rows = [['카드 매출 승인내역'], ['거래일자', '승인번호', '승인금액'], ['2026-08-03', '40000001', '110000']], names = async () => { await agree(x); return new Map((await rowsOf(x)).flatMap(e => e.raws.map(r => [r.file, r.fid]))); };
  const put = async (name, body = F.csv(rows)) => { await x.act('drop', {paths: [x.put(name, body)]}); return [...(await names()).keys()].sort(); };
  await put('매출.csv'); assert.deepEqual(await put('신한카드 매출.csv'), ['신한카드 매출.csv']); assert.deepEqual(await put('삼성카드 매출.csv'), ['삼성카드 매출.csv', '신한카드 매출.csv']);
  await x.act('dropFile', {id: (await names()).get('신한카드 매출.csv')}); assert.deepEqual(await put('매출.csv'), ['삼성카드 매출.csv'], '이름에 카드사가 없으면 내용이 같은 파일과 같은 것이다'); assert.deepEqual(await put('삼성카드 매출.csv'), ['삼성카드 매출.csv'], '이미 넣은 카드사의 파일이다');
});
test('카드사가 이름에만 적힌 파일을 이름 없이 다시 넣어도 카드사를 잊지 않는다', async t => {
  const x = place(t), body = F.xls([[['카드 매출 승인내역'], ['거래일자', '승인번호', '승인금액'], ['2026-08-03', '40000001', '110000']], [['가', '나', '다'], ['2026-08-04', '만든 표', '1000'], ['2026-08-05', '만든 표', '2000']]]), seen = async name => { await x.act('drop', {paths: [x.put(name, body)]}); await agree(x); return (await rowsOf(x)).map(e => [e.name, e.g]); };
  const first = await seen('신한카드 매출.xls'); assert.match(first[0][0], /신한카드/); assert.deepEqual(await seen('매출.xls'), first);
});
test('카드사 이름으로 넣었다가 빼신 파일은 이름에 카드사가 없어도 저절로 되살아나지 않는다', async t => {
  const x = place(t), body = Buffer.from(F.csv(F.cardSales([['2026-10-02', '11:00', '만든카드', '1', 110000], ['2026-10-03', '11:00', '만든카드', '2', 220000]]))), other = Buffer.from(F.csv(F.cardSales([['2026-10-04', '11:00', '만든카드', '3', 330000]])));
  await mine(x); await x.act('drop', {paths: [x.put('신한카드 매출내역.csv', body), x.put('카드 매출내역.csv', other), x.put('한 줄.csv', F.csv(F.cardSales([['2026-10-05', '11:00', '만든카드', '4', 1000]])))]}); const T = Date.now(); x.at = new Date(T); await x.act('watch', {on: true});
  const has = async day => (await rowsOf(x)).some(r => r.date === day), drop = async day => x.act('dropFile', {id: (await rowsOf(x)).find(r => r.date === day).raws[0].fid});
  // 다음 파일을 빼실 때 앞에 빼신 파일이 아주 지워진다
  await drop('2026-10-02'); await drop('2026-10-05'); await x.tax.tick(); x.at = new Date(T + 120000);
  arrive(x, T, '매출내역.csv', body, 60000); await x.tax.tick(); assert.deepEqual([await has('2026-10-02'), await has('2026-10-04')], [false, true]);
  await x.act('drop', {paths: [x.put('매출내역.csv', body)]}); assert.equal(await has('2026-10-02'), true, '손수 넣으시면 다시 들어간다');
});
test('한 파일에서 어긋난 시트만 여쭙고, 합계가 맞는 시트의 매출은 바로 공제에 넣는다', async t => {
  const H = ['거래일자', '승인번호', '매출금액'], x = place(t, {at: new Date(2026, 11, 19, 9)}), rows = [['2026-10-03', '40000001', '11000'], ['2026-10-03', '40000002', '22000'], ['2026-10-04', '40000003', '33000']];
  const r = await x.act('drop', {paths: [x.put('매출.xls', F.xls([[['카드 매출내역'], H, ...rows, ['합계', '', '66000']], [['카드 매출내역'], H, ['2026-11-03', '40000009', '55000'], ['합계', '', '99000']]]))]}), v = r.snap.now.vat;
  assert.deepEqual([r.snap.doubts.map(d => d.months.map(m => [m.month, m.g])), v.outG, v.slipG], [[[['2026-11', 55000]]], 121000, 66000]);
});
test('보수를 적으실 때 고르신 일의 종류대로 떼고, 보내신 뒤에도 그대로 남는다', async t => {
  const x = place(t, {at: new Date(2027, 1, 3, 9)}), a = await x.act('payNew', {name: '정가상', work: '보험 모집 수당', pay: 1000000, keep: true}), b = await x.act('payNew', {name: '이가상', work: '보험설계사 시험문제 검수', pay: 1000000, keep: false}), of = s => s.pays.map(p => [p.name, p.send, !!p.keep]);
  assert.deepEqual(of(b.snap).sort(), [['이가상', 978000, false], ['정가상', 967000, true]]); await x.act('paySent', {id: a.id, pay: 1000000}); await x.act('paySent', {id: b.id, pay: 1000000});
  assert.deepEqual((await x.tax.act({do: 'files'})).ok, true); x.at = new Date(2027, 2, 3, 9); assert.deepEqual((await holds(x)).map(v => v.g), [55000]);
});
test('의료보건 일의 작은 보수는 떼지 않은 채 적히고, 낼 세금으로도 올라오지 않는다', async t => {
  const x = place(t, {at: new Date(2026, 11, 3, 9)}), a = await x.act('payNew', {name: '정가상', work: '방문 간호', pay: 30000, keep: 'care'}); assert.deepEqual(a.snap.pays.map(p => [p.send, p.keep]), [[30000, 'care']]);
  const sent = await x.act('paySent', {id: a.id, pay: 30000}); assert.equal(sent.none, true); assert.equal((await x.tax.act({do: 'payNew', name: '이가상', work: '', pay: 1000, keep: 'other'})).ok, false);
  x.at = new Date(2027, 0, 8, 9); assert.deepEqual((await holds(x)).map(v => v.g), [0], '낼 세금은 없고 신고만 한다');
});
/* 검수에서 재현된 것 (2026-12-24). 이름에만 카드사가 적힌 파일 */
const SAME = [['2026-10-02', '11:00', '', '40000001', 110000], ['2026-10-03', '11:00', '', '40000002', 220000]], bare = rows => F.csv([['카드 매출 승인내역'], ['거래일자', '승인번호', '승인금액'], ...rows.map(([d, , , ap, g]) => [d, ap, String(g)])]), soldOf = async x => (await rowsOf(x)).filter(r => r.io === 'in').reduce((n, r) => n + r.g, 0);
const cardNames = async x => [...new Set((await rowsOf(x)).filter(e => e.io === 'in').map(e => /..카드/.exec(e.name)?.[0] || ''))].sort();

test('이름에 카드사가 없는 파일을 먼저 넣으셨어도, 저절로 읽은 다른 카드사의 같은 내용은 저마다 센다', async t => {
  const x = place(t), body = bare(SAME); await mine(x); await x.act('drop', {paths: [x.put('카드매출내역.csv', body)]}); await agree(x); const next = await watching(x);
  await next('우리카드_매출내역.csv', body); await agree(x); assert.deepEqual([await soldOf(x), await cardNames(x)], [330000, ['우리카드']]);
  await next('하나카드_매출내역.csv', body); await agree(x); assert.deepEqual([await soldOf(x), await cardNames(x)], [660000, ['우리카드', '하나카드']]);
  await next('다시 받은 우리카드_매출내역.csv', body); await agree(x); assert.equal(await soldOf(x), 660000);
});
test('카드사 이름으로 넣었다가 뺀 파일을 이름 없이 다시 넣으셔도 원본을 찾고 카드사를 지킨다', async t => {
  const x = place(t), body = bare([...SAME, ['합계', '', '', '', 990000]]); await mine(x); await x.act('drop', {paths: [x.put('우리카드_매출내역.csv', body)]}); const id = (await rowsOf(x)).find(r => r.io === 'in').raws[0].fid;
  await x.act('dropFile', {id}); await x.act('drop', {paths: [x.put('매출내역.csv', body)]}); assert.deepEqual([await soldOf(x), await cardNames(x)], [330000, ['우리카드']]);
  const again = await x.act('sure', {id: (await rowsOf(x)).find(r => r.io === 'in').raws[0].fid, ok: false}); assert.equal(again.ok, true, again.message);
});
test('한 카드사의 파일을 빼셨어도 내용이 같은 다른 카드사의 파일은 저절로 읽는다', async t => {
  const x = place(t), body = bare(SAME); await mine(x); await x.act('drop', {paths: [x.put('다른 매출.csv', bare([['2026-10-09', '', '', '49', 1000]])), x.put('매출내역.csv', body)]}); await x.act('drop', {paths: [x.put('우리카드 매출내역.csv', body)]}); await agree(x); const next = await watching(x);
  await x.act('dropFile', {id: (await rowsOf(x)).find(r => r.g === 110000).raws[0].fid}); assert.equal(await soldOf(x), 1000);
  await next('우리카드 매출내역 (1).csv', body); assert.equal(await soldOf(x), 1000, '빼신 카드사의 것은 되살리지 않는다'); await next('하나카드 매출내역.csv', body); await agree(x); assert.deepEqual([await soldOf(x), (await cardNames(x)).filter(Boolean)], [331000, ['하나카드']]);
});
test('파일을 많이 빼셔도 앞에 빼신 것을 잊지 않는다', async t => {
  const x = place(t), first = bare(SAME); await mine(x); await x.act('drop', {paths: [x.put('다른 매출.csv', bare([['2026-10-08', '', '', '48', 2000]])), x.put('첫 매출.csv', first)]}); await x.act('dropFile', {id: (await rowsOf(x)).find(r => r.g === 110000).raws[0].fid});
  B.withBook(rootOf(x), path.join(x.dir, 'ud'), db => { const p = B.prefsOf(db); p.dropped.push(...Array.from({length: 450}, (_, i) => ({id: 'x' + i, ink: 'x' + i, co: ''}))); B.savePrefs(db, p); });
  x.tax.close(); x.tax = x.keep(reopen(x)); await x.act('drop', {paths: [x.put('한 줄.csv', bare([['2026-10-09', '', '', '49', 1000]]))]}); await x.act('dropFile', {id: (await rowsOf(x)).find(r => r.g === 1000).raws[0].fid});
  const next = await watching(x); await next('카드매출내역 첫.csv', first); assert.equal(await soldOf(x), 2000); await next('카드매출내역 둘.csv', bare([['2026-10-11', '', '', '50', 3000]])); await agree(x); assert.equal(await soldOf(x), 5000, '빼신 적 없는 파일은 저절로 읽는다');
});
test('파일을 읽는 사이에는 앞의 장부를 보이고, 간편장부와 신고 묶음은 다 읽은 다음에 낸다', async t => {
  const x = place(t), of = (d, g) => F.csv(F.cardSales([[d, '11:00', '만든카드', d.slice(-2), g]])); await mine(x); await x.act('drop', {paths: [x.put('첫.csv', of('2026-10-01', 110000))]}); const seen = [];
  x.seen = () => { x.seen = null; seen.push(Promise.all([soldOf(x), x.act('export', {year: '2026'}).then(r => r.message), x.act('vatMail', {key: '2026H2', mark: 'x', to: '', text: ''}).then(r => r.message)])); };
  await x.act('drop', {paths: [x.put('둘.csv', of('2026-10-02', 220000)), x.put('셋.csv', of('2026-10-03', 330000))]}); const wait = '파일을 읽는 중입니다. 다 읽은 다음 눌러 주세요.';
  assert.deepEqual(await seen[0], [110000, wait, wait]); assert.equal(await soldOf(x), 660000);
});
test('여쭐 표가 둘 이상인 파일은 표마다 읽은 금액을 나눠 보인다', async t => {
  const s = (d, g, sum) => [['카드 매출내역'], ['거래일자', '승인번호', '매출금액'], [d, '4000000' + d.slice(-1), String(g)], ['합계', '', String(sum)]], x = place(t), r = await x.act('drop', {paths: [x.put('카드 매출.xls', F.xls([s('2026-10-02', 110000, 220000), s('2026-10-03', 220000, 110000)]))]});
  assert.deepEqual(r.snap.doubts.map(d => d.months.map(m => [m.tab, m.month, m.g])), [[[1, '2026-10', 110000], [2, '2026-10', 220000]]]);
  const y = place(t), one = await y.act('drop', {paths: [y.put('카드 매출.csv', F.csv(s('2026-10-02', 110000, 220000)))]}); assert.deepEqual(one.snap.doubts[0].months.map(m => [m.tab, m.g]), [[undefined, 110000]]);
});
/* 검수에서 재현된 것 (2026-12-24 낮) */
test('확인 전 파일 하나만 빼시거나 맞다고 하셔도, 보신 세금보다 늘지 않는다', async t => {
  const table = more => (title, ...rows) => F.csv([[title], ['매출일', '승인번호', '카드종류', '결제금액', '부가세', ...more], ...rows]), known = table([]), odd = table(['비고']), other = table(['담당']), x = place(t);
  // 홈택스의 달 합계와, 과세와 면세가 섞인 건별 매출. 삼성카드 한 건이 더 오면 합계가 건별에 다 들어간다
  await x.act('drop', {paths: [x.put('홈택스.csv', F.csv(F.cardMonths([['2026-08', 3, 110000]]))), x.put('건별.csv', known('가게 단말기 매출', ['2026-08-03', '40000001', '신한카드', '99000', '1000']))]}); await agree(x);
  // 앞의 것은 확인하시기 전에는 취소를 덜지 않고, 맞다고 하시거나 빼시면 0원이다
  await x.act('drop', {paths: [x.put('취소.csv', odd('칠월 단말기 매출', ['2026-07-03', '50000001', '국민카드', '110000', '10000', ''], ['2026-07-04', '50000001', '국민카드', '-110000', '-10000', '취소'])), x.put('삼성.csv', other('삼성 단말기 매출', ['2026-08-04', '40000002', '삼성카드', '11000', '', '가상']))]});
  const s = await x.tax.snapshot(), seen = s.now.vat.due, after = {}; assert.equal(s.doubts.length, 2);
  for (const d of s.doubts) for (const ok of [true, false]) { const r = ok ? await x.act('sure', {id: d.id, ok}) : await x.act('dropFile', {id: d.id}); after[d.name + (ok ? ' 맞음' : ' 뺌')] = r.snap.now.vat.due; await x.act('undo', {token: r.undo}); }
  assert.ok(Object.values(after).every(n => n <= seen), JSON.stringify([seen, after])); assert.ok(Object.values(after).includes(seen), '꼭 필요한 만큼만 크게 보인다' + JSON.stringify([seen, after]));
});
test('아는 시트와 모르는 시트가 함께 든 파일은, 통째로 빼실 때의 세금까지 견주어 보인다', async t => {
  const x = place(t), ap = n => String(30000000 + n); await x.act('drop', {paths: [x.put('승인.csv', F.csv(F.cardSales([['2026-08-03', '11:00:00', '신한카드', ap(1), 110000], ['2026-08-04', '11:00:00', '신한카드', ap(2), 110000]])))]});
  const known = F.cardSales([['2026-08-05', '12:00:00', '신한카드', ap(1), -110000]]), odd = [['가게 단말기 매출'], ['매출일', '승인번호', '카드종류', '결제금액'], ['2026-09-04', '40000001', '신한카드', '11000']];
  const a = await x.act('drop', {paths: [x.put('묶음.xls', F.xls([known, odd]))]}), [d] = a.snap.doubts, seen = a.snap.now.vat; assert.ok(d, JSON.stringify(a.read).slice(0, 300));
  await x.act('sure', {id: d.id, ok: false}); const out = (await x.act('forget', {id: d.id})).snap.now.vat; assert.ok(out.due <= seen.due, `${out.due} <= ${seen.due}`); assert.equal(out.outG, 220000);
});
test('이름이 같은 두 파일에 같은 매출이 있으면 파일이 둘이라고 말한다', async t => {
  const x = place(t), fs1 = require('node:fs'), path1 = require('node:path'), body = [F.csv(F.cardSales([['2026-08-03', '11:00:00', '신한카드', '30000001', 11000], ['2026-08-04', '11:00:00', '신한카드', '30000002', 22000]])), F.csv(F.cardMonths([['2026-08', 3, 110000]]))], paths = body.map((b, i) => { const dir = path1.join(path1.dirname(x.put('틀' + i + '.csv', 'a')), 'd' + i); fs1.mkdirSync(dir, {recursive: true}); const f = path1.join(dir, '매출.csv'); fs1.writeFileSync(f, b); return f; });
  await x.act('drop', {paths}); const s = await agree(x), q = s.now.asks.find(y => y.ask === 'twice'); if (q) assert.match(q.why, /「매출\.csv」라는 이름의 파일 2개에/);
  const {whichFiles} = require('../src/solio-tax-view.cjs'), b = {data: {files: [{id: 1, name: '매출.xlsx'}, {id: 2, name: '매출.xlsx'}, {id: 3, name: '승인.xlsx'}]}};
  assert.match(whichFiles(b, [1, 2]), /^「매출\.xlsx」라는 이름의 파일 2개에/); assert.match(whichFiles(b, [1, 1]), /여러 표에/); assert.match(whichFiles(b, [1, 3]), /「매출\.xlsx」 파일과 「승인\.xlsx」 파일에/); assert.match(whichFiles(b, [1, 2, 3]), /등 3개에/);
});
test('날짜와 승인번호와 금액이 같은 두 카드의 거래는, 어떤 차례로 넣어도 두 거래로 한 번씩만 센다', async t => {
  const file = (...cards) => F.csv(F.cardSales(cards.map(c => ['2026-08-03', '11:00:00', c, '30012345', 11000]))), [B1, A, Z] = ['비씨카드', '우리카드', '하나카드'], of = async (...l) => { const x = place(t); for (const [i, cards] of l.entries()) await x.act('drop', {paths: [x.put(i + '.csv', file(...cards))]}); return (await rowsOf(x)).filter(r => r.io === 'in').map(r => r.g); };
  for (const l of [[[Z], [A, Z]], [[A, Z], [Z]], [[Z, A], [A, Z]], [[A], [Z], [A, Z]], [[A], [B1], [Z]], [[B1], [A], [Z]], [[Z], [A], [B1]]]) assert.deepEqual(await of(...l), [11000, 11000], l.map(c => c.join('+')).join(' → '));
  assert.deepEqual(await of([B1], [A]), [11000]); assert.deepEqual(await of([A], [B1]), [11000]);
});
test('번호가 같은 다른 카드의 파일이 저절로 들어오거나 빠져도, 정하신 것은 그 거래에 남는다', async t => {
  const file = c => F.csv(F.cardSales([['2026-08-03', '11:00:00', c, '30012345', 11000]])), cats = async x => Object.fromEntries((await rowsOf(x)).filter(r => r.io === 'in').map(r => [r.raws[0].file.slice(0, 2), r.cat || '']));
  const x = place(t); await x.act('drop', {paths: [x.put('우리카드 매출내역.csv', file('우리카드'))]}); const plain = (await rowsOf(x))[0].cat || ''; await x.act('cat', {id: (await rowsOf(x))[0].id, cat: '가족사진'}); const come = await watching(x);
  assert.equal((await come('하나카드 매출내역.csv', file('하나카드'))).ok, true); assert.deepEqual(await cats(x), {우리: '가족사진', 하나: plain});
  const find = async w => (await rowsOf(x)).find(r => r.raws[0].file.startsWith(w)); await x.act('cat', {id: (await find('하나')).id, cat: '제품사진'}); const off = await x.act('dropFile', {id: (await find('우리')).raws[0].fid}); assert.deepEqual(await cats(x), {하나: '제품사진'});
  await x.act('undo', {token: off.undo}); assert.deepEqual(await cats(x), {우리: '가족사진', 하나: '제품사진'});
  await x.act('dropFile', {id: (await find('우리')).raws[0].fid}); await x.act('dropFile', {id: (await find('하나')).raws[0].fid}); await x.act('drop', {paths: [x.put('하나카드 매출내역.csv', file('하나카드'))]}); assert.deepEqual(await cats(x), {하나: '제품사진'}, '뺐다가 다시 넣어도 그대로다');
});
