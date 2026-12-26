'use strict';
// 솔리오 장부가 받는 파일 읽기: 옛 엑셀, 새 엑셀, 확장자만 엑셀인 웹 표, CSV와 종류 알아보기. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const {readSheets} = require('../src/solio-tax-sheet.cjs');
const {readTable, money, when, signature} = require('../src/solio-tax-read.cjs');
const {workbook} = require('../src/solio-tax-pack.cjs');
const D = require('../src/solio-tax-domain.cjs');
const F = require('./helpers/solio-tax-files.cjs');

const ii = F.invoices('ii', [['2026-07-05', '20260705-41000000-aaaa0001', '222-33-44444', '만든빌딩', 500000, 50000, '7월 임대료'], ['2026-08-11', '20260811-41000000-aaaa0002', '555-66-77777', '앨범공방', 220000, 22000, '앨범 제작'], ['2026-08-20', '20260820-41000000-aaaa0003', '555-66-77777', '앨범공방', -100000, -10000, '앨범 제작']]);
const read = (rows, opt) => readTable([rows], opt);
/* got: 읽은 금액들, 넣지 않은 줄 수, 확인받을 표인가(모르는 꼴이나 어긋남). counted: 그 줄로 세운 장부의 매출과 여쭐 것이 있는가 */
const got = r => [r.rows.map(x => x.g), r.skipped, r.doubts.map(d => (d.off ? '어긋남' : '모르는 꼴')).join()];
const outOf = l => l.filter(e => e.io === 'in').reduce((n, e) => n + e.g, 0), counted = r => { const l = D.build({raws: r.rows}); return [outOf(l), l.some(e => e.ask)]; };
/* asked: 여쭙기 전에 센 매출과, 여쭌 것마다 같은 매출이라고 답하신 뒤의 매출 */
const asked = r => { let choices = new Map(), l = D.build({raws: r.rows}); const before = outOf(l); for (let n = 0; n < 9; n++) { const e = l.find(x => x.open && x.ask === 'twice'); if (!e) break; choices = new Map([...choices, ...l.filter(x => x.open && x.group === e.group).map(x => [x.id, {ans: {v: 'same', ask: 'twice', to: x.twin}}])]); l = D.build({raws: r.rows, choices}); } return [before, outOf(l)]; };

test('옛 엑셀(.xls)의 글과 숫자, 날짜, 쪼개진 글 표를 그대로 읽는다', () => {
  for (const split of [0, 200, 333]) {
    const [rows] = readSheets(F.xls([ii], {split}));
    assert.deepEqual(rows[0].slice(0, 2), ['사업자 등록번호', F.ME]);
    assert.equal(rows.at(-1)[14], '-110,000');
    assert.equal(rows.length, ii.filter(r => r.length).length); assert.deepEqual(rows, readSheets(F.xls([ii]))[0], '글을 쪼개 담아도 모든 칸이 같다'); assert.equal(rows.at(-1)[6], '앨범공방'); assert.equal(rows.at(-1)[28], '앨범 제작');
  }
  const [rows] = readSheets(F.xls([[['날짜', '금액', '율'], [{date: 46204}, 1234567, .5], [{date: 46204.5}, -3000, 2]]]));
  assert.deepEqual(rows, [['날짜', '금액', '율'], ['2026-07-01', '1234567', '0.5'], ['2026-07-01 12:00:00', '-3000', '2']]);
});
test('비밀번호가 걸린 엑셀, 표가 아닌 것, 너무 큰 것은 까닭을 붙여 거절한다', () => {
  assert.throws(() => readSheets(F.xls([ii], {locked: true})), {code: 'LOCKED'});
  assert.throws(() => readSheets(Buffer.from([0, 1, 2, 0, 0, 5])), {code: 'FORMAT'});
  assert.throws(() => readSheets(Buffer.alloc(0)), {code: 'FORMAT'});
  assert.throws(() => readSheets(Buffer.alloc(21 * 1024 * 1024)), {code: 'LIMIT'});
  // 잘린 파일은 앱을 멈추지 않고 거절된다
  for (const cut of ['날짜,내용,금액\r\n2026-07-01,"가게,1000\r\n2026-07-02,집,2000\r\n', '<table><tr><td>날짜</td><td>금액</td></tr><tr><td>2026-07-01</td><td>10']) assert.throws(() => readSheets(Buffer.from(cut)), {code: 'FORMAT'});
  const whole = F.xls([ii]);
  // 앞의 거래가 멀쩡해도 끝 표시 앞에서 끊긴 엑셀은 일부만 읽지 않는다
  const torn = F.xls([ii]), last = torn.lastIndexOf(Buffer.from([0x0A, 0, 0, 0])); torn.writeUInt16LE(0x7FFF, last + 2);
  assert.throws(() => readSheets(torn), {code: 'FORMAT'});
  for (const n of [600, 1500, whole.length - 700]) assert.throws(() => readSheets(whole.subarray(0, n)), e => ['FORMAT', 'LIMIT'].includes(e.code));
});
test('기간이 적힌 칸은 하루가 아니고, 오후의 시각과 합계 줄을 가려 읽는다', () => {
  for (const v of ['2026-05-01 ~ 2026-05-31', '2026.05.01-2026.05.31', '20260501~20260531']) assert.equal(when(v), null, v);
  assert.deepEqual(when('2026-05-12 오후 2:30'), {day: '2026-05-12', time: '14:30'}); assert.deepEqual(when('2026 - 07 - 01'), {day: '2026-07-01', time: ''}); assert.equal(when('2026-05-01 (금) 14:20').time, '14:20');
  const card = rows => read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ...rows]);
  assert.equal(card([['2026-05-02', '신한', '1', '10000'], ['2026-05-31', '합계', '', '10000']]).rows.length, 1);
  const month = rows => read([['신용카드 매출자료 조회'], ['승인년월', '카드구분', '건수', '매출액계'], ...rows]);
  assert.deepEqual(month([['2026-05', '신용', '10', '5500000'], ['2026-05', '체크', '5', '2200000'], ['2026-05', '합계', '15', '7700000']]).rows.map(r => r.g), [5500000, 2200000]);
  assert.deepEqual(month([['2026-05', '합계', '15', '7700000']]).rows.map(r => r.g), [7700000], '합계 줄뿐이면 그것이 그 달의 매출이다');
  // 날짜가 빈 줄도 금액이 있으면 몇 줄을 넣지 않았는지 알린다
  assert.equal(card([['2026-05-02', '신한', '1', '10000'], ['', '신한', '2', '20000']]).skipped, 1);
});
test('한 칸짜리 통장의 취소 줄은 잔액과 구분에 맞춰 반대쪽으로 적는다', () => {
  const b = rows => read([['계좌번호', '111-222-333444'], ['거래일시', '구분', '내용', '금액', '잔액'], ...rows]).rows.map(r => r.dir + r.g);
  assert.deepEqual(b([['2026-08-01 10:00', '입금', '가', '100,000', '1,100,000'], ['2026-08-02 10:00', '입금', '가', '-50,000', '1,050,000'], ['2026-08-03 10:00', '출금', '나', '30,000', '1,020,000'], ['2026-08-04 10:00', '출금취소', '나', '30,000', '1,050,000'], ['2026-08-05 10:00', '입금취소', '다', '10,000', '1,040,000']]), ['in100000', 'out50000', 'out30000', 'in30000', 'out10000']);
  assert.deepEqual(b([['2026-08-01 10:00', '출금', '가', '-10,000', ''], ['2026-08-02 10:00', '입금', '나', '20,000', '']]), ['out10000', 'in20000'], '나간 돈을 늘 음수로 적는 통장');
  // 양수로 적는 통장에 음수 취소가 한 줄 섞였다고 첫 줄을 매출로 짐작하지 않는다
  assert.deepEqual(b([['2026-08-01 10:00', '체크카드', '첫가게', '20,000', '1,000,000'], ['2026-08-02 10:00', '체크카드', '둘가게', '-5,000', '1,005,000'], ['2026-08-03 10:00', '자동이체', '셋', '30,000', '975,000']]), ['in5000', 'out30000']);
});
test('매출과 매입이 한 표에 섞여 있어도 같은 날 같은 금액을 헷갈리지 않고, 세액 칸이 없는 표는 손수 고르면 읽는다', () => {
  const bill = d => [['전자세금계산서 목록'], ['작성일자', '승인번호', '공급자사업자등록번호', '상호명', '공급받는자사업자등록번호', '상호명', '합계금액', '공급가액', '세액'], [d, '', F.ME, '우리', '222-33-44444', '거래처', '110,000', '100,000', '10,000'], [d, '', '222-33-44444', '거래처', F.ME, '우리', '110,000', '100,000', '10,000']], my = F.ME.replace(/\D/g, '');
  assert.deepEqual(read(bill('2026-08'), {my}).rows.map(r => r.kind), ['io', 'ii']);
  const both = read(bill('2026-08-01'), {my}).rows, only = read(bill('2026-08-01').filter((_, i) => i !== 2), {my}).rows;
  assert.equal(both[1].id, only[0].id, '나중에 매입 파일만 넣어도 같은 거래다'); assert.match(both[0].id, /^io:.{8,}/); assert.match(both[1].id, /^ii:.{8,}/); assert.notEqual(both[0].id, both[1].id);
  const mine = kind => read([['날짜', '누구', '얼마', '비고'], ['2026-08-01', '가', '11000', '']], {pick: {kind, at: {date: 0, total: 2}}}).rows[0].vat;
  assert.equal(mine('io'), 1000); assert.equal(mine('ii'), 0);
});
test('엑셀이 저장한 통합 문서에서 아래로 합친 칸은 그 아래 줄에도 같은 값이 선다', () => {
  const C = (v, a = '') => `<Cell${a}><Data ss:Type="String">${v}</Data></Cell>`, book = rows => readSheets(Buffer.from(`<?xml version="1.0"?><!-- ${'가'.repeat(5000)} --><Workbook xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="s1"/></Styles><Worksheet ss:Name="a"><Table>${rows.map(r => `<Row>${r}</Row>`).join('')}</Table></Worksheet></Workbook>`))[0];
  assert.deepEqual(book([C('날짜') + C('내용') + C('금액'), C('2026-07-01', ' ss:MergeDown="1"') + C('가') + C('1000'), C('나', ' ss:Index="2"') + C('2000'), C('2026-07-02') + C('다') + C('3000')]), [['날짜', '내용', '금액'], ['2026-07-01', '가', '1000'], ['2026-07-01', '나', '2000'], ['2026-07-02', '다', '3000']]);
  assert.deepEqual(book([C('날짜', ' ss:MergeDown="1"') + C('금액', ' ss:MergeAcross="1"'), C('출금') + C('입금')]), [['날짜', '금액', ''], ['날짜', '출금', '입금']], '자리를 적지 않은 줄도 밀리지 않는다');
});
const html = s => readSheets(Buffer.from(s)), td = (...v) => '<tr>' + v.map(x => `<td>${x}</td>`).join('') + '</tr>';
test('날짜는 자정 직전의 반올림으로 다음 날이 되지 않고, 시각만 적힌 칸은 시각으로 읽는다', () => {
  const [rows] = readSheets(F.xls([[['날짜', '시각'], [{date: 46203.99999537}, {date: .5}], [{date: 46204}, {date: .60418}]]]));
  assert.deepEqual(rows.slice(1), [['2026-06-30 23:59:59', '12:00:00'], ['2026-07-01', '14:30:01']]);
});
test('한도를 넘거나 글 번호가 어긋난 엑셀은 앞부분만 읽지 않고 거절한다', () => {
  const sheet = i => [['날짜', '금액'], ['2026-07-01', String(1000 + i)]], many = n => F.xls(Array.from({length: n}, (_, i) => sheet(i)));
  assert.equal(readSheets(many(17)).length, 17); assert.throws(() => readSheets(many(61)), {code: 'LIMIT'});
  const wide = Array(257).fill('x'); assert.throws(() => readSheets(F.xls([[wide]])), {code: 'LIMIT'}); assert.throws(() => html(`<table>${td(...wide)}</table>`), {code: 'LIMIT'});
  const xls = F.xls([sheet(0)]), cell = xls.lastIndexOf(Buffer.from([0xFD, 0, 10, 0])); assert.ok(cell >= 512, '머리가 아니라 칸을 고친다'); xls.writeUInt32LE(999, cell + 10); assert.throws(() => readSheets(xls), {code: 'FORMAT'});
});
test('웹 표는 안쪽 표와 주석, 길게 합친 칸이 있어도 바깥 거래를 빠뜨리거나 더하지 않고, 줄 사이에서 끊긴 것도 거절한다', () => {
  assert.throws(() => html(`<table>${td('날짜', '금액')}${td('2026-07-01', '100')}`), {code: 'FORMAT'}); assert.throws(() => html(`<table>${td('날짜', '금액')}</table><!-- 끊김`), {code: 'FORMAT'});
  const [outer, inner] = html(`<table>${td('날짜', '금액', '메모')}${td('2026-07-01', '100', '<table><tr><td>자세히</td></tr></table>')}${td('2026-07-02', '200', '')}</table>`);
  assert.deepEqual(outer, [['날짜', '금액', '메모'], ['2026-07-01', '100', ''], ['2026-07-02', '200', '']], '안쪽 표의 글은 바깥 칸에 섞지 않는다'); assert.deepEqual(inner, [['자세히']]);
  assert.deepEqual(html(`<table>${td('날짜', '금액')}${td('2026-07-01', '앞 <table><tr><td>속</td></tr></table>100')}</table>`)[0][1], ['2026-07-01', '앞 100']);
  assert.deepEqual(html(`<table>${td('날짜', '금액')}<!-- ${td('2026-07-01', '110000')} --><script>var a='<tr><td>1</td></tr>'</script>${td('2026-07-02', '200')}</table>`), [[['날짜', '금액'], ['2026-07-02', '200']]]);
  const long = html(`<table><tr><td rowspan="300">2026-07-01</td><td>0</td></tr>${Array.from({length: 299}, (_, i) => td(i + 1)).join('')}${td('2026-07-02', '끝')}</table>`)[0];
  assert.deepEqual(long[299], ['2026-07-01', '299']); assert.deepEqual(long[300], ['2026-07-02', '끝']);
  assert.deepEqual(html(`<table><tr><td rowspan="2">2026-06-30</td><td>100</td></tr><tr></tr>${td('2026-07-01', '200')}</table>`)[0].at(-1), ['2026-07-01', '200']);
});
test('2003 엑셀 XML은 끝까지 온 것만 읽고, 건너뛴 칸의 자리를 지킨다', () => {
  const cell = (v, at = '') => `<Cell${at}><Data ss:Type="String">${v}</Data></Cell>`, row = (...c) => `<Row>${c.join('')}</Row>`, sheet = (...r) => `<Worksheet ss:Name="a"><Table>${r.join('')}</Table></Worksheet>`, book = (...s) => `<?xml version="1.0"?><Workbook xmlns:ss="urn">${s.join('')}</Workbook>`;
  const one = sheet(row(cell('거래일자'), cell('출금'), cell('입금')), row(cell('2026-07-01'), cell('110000', " ss:Index='3'")), row(cell('2026-07-02', ' ss:MergeAcross="1"'), cell('5000')));
  assert.deepEqual(html(book(one)), [[['거래일자', '출금', '입금'], ['2026-07-01', '', '110000'], ['2026-07-02', '', '5000']]]);
  const two = book(one, one); assert.equal(html(two).length, 2);
  // 글 묶음 안의 꺾쇠는 글이고, 모양을 적은 Style은 웹 문서의 꾸밈이 아니다
  assert.deepEqual(html(`<?xml version="1.0"?><Workbook xmlns:ss="urn"><Styles><Style ss:ID="a"/></Styles>${sheet(row(cell('거래일자'), cell('입금')), row(cell('<![CDATA[2026-07-01]]>'), cell('<![CDATA[A & B <가게> 5,000]]>')))}</Workbook>`)[0][1], ['2026-07-01', 'A & B <가게> 5,000']);
  for (const n of [two.lastIndexOf('<Cell'), two.lastIndexOf('</Table>'), two.lastIndexOf('</Workbook>')]) assert.throws(() => html(two.slice(0, n)), {code: 'FORMAT'});
  assert.throws(() => html(book(sheet(row(cell('a'), cell('b', ' ss:Index="300"'))))), {code: 'LIMIT'});
});
test('글 파일은 금액 속 쉼표에 속지 않고, 줄바꿈이 어떤 꼴이어도 줄마다 나눈다', () => {
  assert.deepEqual(html('거래일자\t거래금액\t거래후잔액\n2026-07-01\t1,000,000\t9,000,000\n2026-07-02\t2,000,000\t11,000,000')[0], [['거래일자', '거래금액', '거래후잔액'], ['2026-07-01', '1,000,000', '9,000,000'], ['2026-07-02', '2,000,000', '11,000,000']]);
  assert.deepEqual(html('거래일자,내용,금액\n2026-07-01,"a;b;c;d","1,000"\n2026-07-02,"x;y;z;w","2,000"')[0][1], ['2026-07-01', 'a;b;c;d', '1,000']);
  for (const nl of ['\r', '\n', '\r\n']) assert.deepEqual(html(['거래일자,금액', '2026-07-01,110000', '2026-07-02,220000', ''].join(nl))[0], [['거래일자', '금액'], ['2026-07-01', '110000'], ['2026-07-02', '220000']]);
});
test('새 엑셀, 웹 표, CSV(UTF-8과 EUC-KR)도 같은 글자 표가 된다', () => {
  const want = [['거래일자', '내용', '금액'], ['2026-07-01', '가게 & 집', '1000']];
  assert.deepEqual(readSheets(workbook([{name: 'a', head: 1, widths: [10, 10, 10], rows: [want[0], ['2026-07-01', '가게 & 집', 1000]]}])), [want]);
  assert.deepEqual(readSheets(Buffer.from('<html><table><tr><th>거래일자</th><th>내용</th><th>금액</th></tr><tr><td>2026-07-01<td>가게 &amp; 집</td><td>1000</td></tr></table></html>')), [want]);
  assert.deepEqual(readSheets(Buffer.from('\uFEFF거래일자,내용,금액\r\n2026-07-01,"가게 & 집",1000\r\n')), [want]);
  const euc = Buffer.from([0xB3, 0xAF, 0xC2, 0xA5, 0x2C, 0xB1, 0xDD, 0xBE, 0xD7, 0x0A, 0x31, 0x2C, 0x32]);
  assert.deepEqual(readSheets(euc), [[['날짜', '금액'], ['1', '2']]]);
  // 두 줄로 합친 칸은 아랫줄에도 같은 값이 선다
  assert.deepEqual(readSheets(Buffer.from('<table><tr><td rowspan="2">7월</td><td>1</td></tr><tr><td>2</td></tr></table>')), [[['7월', '1'], ['7월', '2']]]);
});
test('금액과 날짜는 은행마다 다른 꼴을 받는다', () => {
  assert.deepEqual(['1,234원', '(500)', '△3,000', '-70', '', '원', '1.234'].map(money), [1234, -500, -3000, -70, null, null, 1]);
  assert.deepEqual(['2026-07-01', '2026.7.1 13:05:22', '20260701', '26/07/01', '2026년 7월 1일', '2026-13-01', '20260230', '합계'].map(v => when(v)?.day), ['2026-07-01', '2026-07-01', '2026-07-01', '2026-07-01', '2026-07-01', undefined, undefined, undefined]);
  assert.deepEqual(when('202607'), {month: '2026-07'});
});

test('세금계산서는 매출과 매입을 사업자번호로 가르고, 상대 상호와 면세를 안다', () => {
  const r = read(ii, {name: '이름으로는 모르는 파일'});
  assert.equal(r.kind, 'ii'); assert.equal(r.owner.no, '1234567890'); assert.equal(r.owner.boss, '김가상');
  assert.deepEqual(r.rows.map(x => [x.date, x.name, x.g, x.vat, x.item]), [['2026-07-05', '만든빌딩', 550000, 50000, '7월 임대료'], ['2026-08-11', '앨범공방', 242000, 22000, '앨범 제작'], ['2026-08-20', '앨범공방', -110000, -10000, '앨범 제작']]); assert.ok(r.rows.every(x => x.boss === '이가상' && !('mail' in x)), '공급자의 대표자는 그 이름으로 보낸 대금을 알아보는 데 쓴다');
  const io = read(F.invoices('io', [['2026-07-16', '20260716-41000000-bbbb0001', '777-88-99999', '만든회사', 960000, 96000, '프로필 촬영']]));
  assert.equal(io.kind, 'io'); assert.equal(io.rows[0].name, '만든회사');
  const free = read(F.invoices('ii', [['2026-07-16', '20260716-41000000-cccc0001', '777-88-99999', '만든꽃집', 30000, 0, '꽃']], {free: true}));
  assert.equal(free.kind, 'ii'); assert.equal(free.rows[0].free, true); assert.equal(free.rows[0].vat, 0);
  assert.equal(read(ii, {my: '9998877776'}).code, 'OTHER');
});
test('끊어 드린 세금계산서에는 상대의 대표자와 메일, 영수로 끊은 것인지까지 남는다', () => {
  const rows = F.invoices('io', [['2026-07-16', 'b-1', '777-88-99999', '만든회사', 960000, 96000], ['2026-07-17', 'b-2', '777-88-99999', '만든회사', 100000, 10000], ['2026-07-18', 'b-3', '222-33-44444', '새론상사', 200000, 20000]]), said = r => r.rows.map(x => [x.boss || '', x.mail || '', !!x.paid]);
  Object.assign(rows.at(-3), {21: '영수', 23: ' tax@mandeun.example '}); Object.assign(rows.at(-2), {21: '청구'}); rows.at(-1)[12] = '';
  assert.deepEqual(said(read(rows)), [['이가상', 'tax@mandeun.example', true], ['이가상', '', false], ['', '', false]]);
  // 받은 계산서의 상대는 파는 이다. 우리 대표자와 메일을 그곳의 것으로 남기지 않고, 그곳의 대표자만 남긴다
  const got = structuredClone(ii); Object.assign(got.at(-1), {21: '영수', 23: 'me@example.com'}); assert.deepEqual(said(read(got)), [['이가상', '', false], ['이가상', '', false], ['이가상', '', false]]);
  // 이름 앞에 누구의 것인지 적은 표와, 이름이 번호보다 앞에 서는 표도 상대의 대표자다
  const full = [['매출 전자세금계산서 목록'], ['작성일자', '승인번호', '공급자 사업자등록번호', '공급자 상호', '공급자 대표자명', '공급받는자 사업자등록번호', '공급받는자 상호', '공급받는자 성명', '합계금액', '공급가액', '세액'], ['2026-07-16', 'c-1', F.ME, '만든 사진관', '김가상', '777-88-99999', '만든회사', '박가상', '110,000', '100,000', '10,000']]; assert.deepEqual(said(read(full, {my: '1234567890'})), [['박가상', '', false]]);
});
test('사업용 카드, 현금영수증, 카드 매출, 통장을 머리줄로 가른다', () => {
  const biz = read(F.bizCards([['2026-07-03', '네이버광고', '111-11-11111', 100000, 10000], ['2026-07-18', '만든주유소', '222-22-22222', 58182, 5818, '불공제'], ['2026-07-19', '만든꽃집', '333-33-33333', 20000, 0, '불공제', '면세사업자']]));
  assert.equal(biz.kind, 'biz'); assert.deepEqual(biz.rows.map(r => [r.g, r.vat, r.deduct, r.type]), [[110000, 10000, 'yes', undefined], [64000, 5818, 'no', undefined], [20000, 0, 'no', 'free']]);
  const cash = read(F.cashes([['2026-07-09 14:20:11', 250000, 'A1'], ['2026-07-10 10:00:00', 250000, 'A2', '취소거래']]));
  assert.equal(cash.kind, 'cash'); assert.deepEqual(cash.rows.map(r => [r.g, r.vat]), [[250000, 22727], [-250000, -22727]]);
  const month = read(F.cardMonths([['2026-07', 21, 3500000], ['2026-08', 18, 2900000]]));
  assert.equal(month.kind, 'card'); assert.deepEqual(month.rows.map(r => [r.month, r.g, r.count]), [['2026-07', 3500000, 21], ['2026-08', 2900000, 18]]);
  const card = read(F.cardSales([['2026-07-02', '11:00', '만든카드', '30000001', 120000], ['2026-07-03', '11:00', '만든카드', '30000002', -120000]]));
  assert.equal(card.kind, 'card'); assert.deepEqual(card.rows.map(r => r.g), [120000, -120000]);
  const bank = read(F.bank([['2026-07-05 09:00:00', '만든빌딩', 550000, 0, 1000000], ['2026-07-06 09:00:00', '박가상', 0, 250000, 1250000]]));
  assert.equal(bank.kind, 'bank'); assert.deepEqual(bank.rows.map(r => [r.dir, r.g, r.name, r.acct]), [['out', 550000, '만든빌딩', '111222333444'], ['in', 250000, '박가상', '111222333444']]);
  // 금액 한 칸과 입출금 구분으로 적는 은행
  const one = read([['거래일자', '구분', '거래금액', '거래후잔액', '거래내용'], ['2026.07.05', '출금', '550,000', '1,000,000', '만든빌딩'], ['2026.07.06', '입금', '250,000', '1,250,000', '박가상']]);
  assert.equal(one.kind, 'bank'); assert.deepEqual(one.rows.map(r => [r.dir, r.g]), [['out', 550000], ['in', 250000]]);
});
test('겹치는 기간을 다시 받아도 같은 줄은 같은 열쇠다. 같은 날 같은 금액 두 건은 따로다', () => {
  const rows = [['2026-07-03', '만든문구', '111-11-11111', 10000, 1000], ['2026-07-03', '만든문구', '111-11-11111', 10000, 1000], ['2026-07-04', '만든문구', '111-11-11111', 10000, 1000]];
  const a = read(F.bizCards(rows)).rows.map(r => r.id), b = read(F.bizCards(rows.slice(0, 2))).rows.map(r => r.id);
  assert.equal(new Set(a).size, 3); assert.deepEqual(a.slice(0, 2), b);
  // 조회 시작일이 달라 줄의 자리가 밀려도 같은 거래는 같은 열쇠다
  const c = read(F.bizCards([['2026-06-30', '만든서점', '111-11-11112', 5000, 500], ...rows])).rows.map(r => r.id);
  assert.deepEqual(c.slice(1), a); assert.ok(!a.includes(c[0]));
});
test('모르는 표는 머리줄과 앞의 세 줄을 내고, 사람이 고른 칸으로 읽는다. 같은 모양은 다음부터 묻지 않는다', () => {
  const rows = [['언제', '어디', '얼마', '메모장'], ['2026-07-03', '만든문구', '11,000', ''], ['2026-07-04', '만든꽃집', '22,000', ''], ['2026-07-05', '만든철물', '33,000', ''], ['2026-07-06', '만든천막', '44,000', ''], ['2026-07-07', '만든조명', '55,000', '']];
  const no = read(rows);
  assert.equal(no.code, 'UNKNOWN'); assert.deepEqual(no.head, rows[0]); assert.deepEqual(no.sample, rows.slice(1, 4));
  const pick = {kind: 'biz', at: {date: 0, shop: 1, total: 2}}, yes = read(rows, {pick});
  assert.equal(yes.ok, true); assert.deepEqual(yes.rows.map(r => [r.name, r.g]), [['만든문구', 11000], ['만든꽃집', 22000], ['만든철물', 33000], ['만든천막', 44000], ['만든조명', 55000]]);
  assert.equal(read(rows, {maps: {[no.sig]: pick}}).ok, true);
  assert.equal(read([['아무', '글'], ['하나', '둘']]).code, 'EMPTY');
  assert.equal(read([F.bizCards([])[0], ['조회된 내역이 없습니다', '', '', '', '']]).code, 'NONE');
});
test('취소여부 칸의 Y와 N을 알아듣는다', () => {
  const rows = [['거래일자', '카드사', '승인번호', '승인금액', '취소여부'], ['2026-12-02', '만든카드', '1', '110,000', 'N'], ['2026-12-02', '만든카드', '1', '110,000', 'Y'], ['2026-12-03', '만든카드', '2', '50,000', '취소아님']];
  assert.deepEqual(read(rows, {name: '카드 매출'}).rows.map(r => r.g), [110000, -110000, 50000]);
});
test('금액이 한 칸인 통장은 구분, 부호, 잔액으로 들어온 돈과 나간 돈을 가르고, 모르면 짐작하지 않는다', () => {
  const head = ['거래일자', '거래내용', '거래금액', '거래후잔액'], side = r => r.rows.map(x => [x.name, x.dir]);
  const up = read([head, ['2026-07-01', '첫줄', '1,000', '10,000'], ['2026-07-02', '손님', '5,000', '15,000'], ['2026-07-03', '월세', '7,000', '8,000'], ['2026-07-04', '손님', '2,000', '10,000']]);
  assert.deepEqual(side(up), [['손님', 'in'], ['월세', 'out'], ['손님', 'in']]); assert.equal(up.skipped, 1, '잔액으로 알 수 없는 첫 줄은 넣지 않고 알린다');
  const down = read([head, ['2026-07-04', '손님', '2,000', '10,000'], ['2026-07-03', '월세', '7,000', '8,000'], ['2026-07-02', '손님', '5,000', '15,000'], ['2026-07-01', '첫줄', '1,000', '10,000']]);
  assert.deepEqual(side(down), [['손님', 'in'], ['월세', 'out'], ['손님', 'in']]);
  assert.deepEqual(side(read([head, ['2026-07-04', '손님', '2,000', ''], ['2026-07-03', '월세', '-7,000', '']])), [['손님', 'in'], ['월세', 'out']]);
  // 사람이 칸을 골라 준 표도 구분 칸을 함께 본다
  const odd = [['거래일자', '입출금구분', '얼마'], ['2026-07-03', '출금', '110,000'], ['2026-07-04', '입금', '20,000']], pick = {kind: 'bank', at: {date: 0, total: 2}};
  assert.deepEqual(read(odd, {pick}).rows.map(r => [r.dir, r.g]), [['out', 110000], ['in', 20000]]);
  assert.equal(read([['언제', '어디', '얼마'], ['2026-07-03', '만든상사', '110,000'], ['2026-07-04', '박손님', '20,000']], {pick}).code, 'SIDE');
});
test('시트가 여럿이면 알아본 시트를 모두 읽고, 종류가 섞여 있으면 저마다 가른다', () => {
  const jan = F.bizCards([['2026-01-03', '만든문구', '111-11-11111', 10000, 1000]]), feb = F.bizCards([['2026-02-03', '만든문구', '111-11-11111', 20000, 2000]]);
  const r = readTable([jan, feb, [['안내'], ['이 시트에는 글만 있습니다']]]);
  assert.deepEqual(r.rows.map(x => [x.date, x.g]), [['2026-01-03', 11000], ['2026-02-03', 22000]]); assert.deepEqual([r.from, r.to], ['2026-01-03', '2026-02-03']);
  assert.equal(readTable([jan, jan]).rows.length, 1, '같은 시트가 두 번 들어 있어도 늘지 않는다');
  const both = readTable([F.invoices('io', [['2026-07-16', 'b-1', '777-88-99999', '만든회사', 960000, 96000]]), ii]);
  assert.deepEqual(both.parts, [{kind: 'io', n: 1}, {kind: 'ii', n: 3}]);
  assert.equal(readTable([jan, F.invoices('ii', [['2026-07-05', 'z-1', '222-33-44444', '만든빌딩', 500000, 50000]], {me: '999-88-77777'})], {my: '1234567890'}).code, 'OTHER');
});
test('머리줄을 몰라 사람이 골라 준 표도 다른 사업자의 것이면 넣지 않는다', () => {
  const rows = [['사업자등록번호', '999-88-77777'], [], ['언제', '어디', '얼마'], ['2026-07-03', '만든문구', '11,000']];
  assert.equal(read(rows, {my: '1234567890', pick: {kind: 'biz', at: {date: 0, shop: 1, total: 2}}}).code, 'OTHER');
});
test('기억해 둔 세금계산서 모양이라도 매출인지 매입인지는 그때마다 사업자번호로 가른다', () => {
  const r = read(ii), maps = {[r.sig]: {kind: 'io', at: {date: 0, total: 14}}};
  assert.equal(read(ii, {maps}).kind, 'ii');
  // 번호도 제목도 없어 가를 수 없으면 기억한 쪽으로 밀어 넣지 않고 다시 묻는다
  const bare = ii.slice(5, 7); bare[1] = [...bare[1]]; bare[1][4] = ''; bare[1][9] = '';
  assert.equal(read(bare, {maps: {[read(bare).sig]: {kind: 'io', at: {date: 0, total: 14}}}}).code, 'UNKNOWN');
});
test('내 번호가 어느 쪽에도 없는 계산서는 넣지 않고, 한 목록에 판 것과 산 것이 섞여도 줄마다 가른다', () => {
  const mine = F.ME.replaceAll('-', ''), bare = t => t.slice(5), name = '매출전자세금계산서';
  const other = bare(F.invoices('io', [['2026-07-05', 'a-1', '222-33-44444', '가나상사', 100000, 10000], ['2026-07-06', 'a-2', '222-33-44445', '다라상사', 100000, 10000]], {me: '999-88-77777'}));
  assert.equal(readTable([other], {name, my: mine}).code, 'OTHER');
  const sold = F.invoices('io', [['2026-07-05', 'a-1', '222-33-44444', '가나상사', 100000, 10000]]), bought = F.invoices('ii', [['2026-07-06', 'a-2', '222-33-44445', '다라상사', 50000, 5000]]);
  const mix = readTable([[...bare(sold), bare(bought)[1], other[1]]], {name, my: mine});
  assert.deepEqual(mix.rows.map(r => [r.kind, r.name]), [['io', '가나상사'], ['ii', '다라상사']]); assert.equal(mix.skipped, 1);
});
test('CSV는 닫은 따옴표 뒤에 글이 붙으면 거절하고, 천 단위 쉼표와 칸 나누는 쉼표를 헷갈리지 않는다', () => {
  const csv = s => readSheets(Buffer.from(s))[0];
  assert.throws(() => csv('날짜,내용,금액\r\n2026-07-01,"가게" 바로,1000\r\n'), {code: 'FORMAT'}); assert.deepEqual(csv('날짜,내용,금액\r\n2026-07-01,"가게 ""별관"" 점" ,1000\r\n')[1], ['2026-07-01', '가게 "별관" 점', '1000']);
  assert.deepEqual(csv('날짜;금액;잔액\r\n2026-07-01;1,000,000;2,000,000\r\n2026-07-02;3,000,000;5,000,000\r\n')[1], ['2026-07-01', '1,000,000', '2,000,000']);
  assert.deepEqual(csv('거래일,내용,입금\r\n2026-07-01,가,100\r\n2026-07-02,<table>,200\r\n').length, 3, '메모에 태그가 적혀 있어도 글 파일이다');
  assert.throws(() => csv('날짜,' + Array(300).fill('x').join(',') + '\r\n'), {code: 'LIMIT'});
  assert.throws(() => readSheets(Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from('날짜,금액\r\n2026-07-01,1', 'utf16le'), Buffer.from([0x00, 0xD8]), Buffer.from('\r\n', 'utf16le')])), {code: 'FORMAT'});
});
test('끝 표시가 없는 시트는 다음 시트의 줄을 제 것으로 읽지 않고, 합친 칸은 줄 묶음을 넘지 않는다', () => {
  const x = F.xls([[['날짜', '금액'], ['2026-07-01', '1']], [['날짜', '금액'], ['2026-07-02', '2']]]), ends = []; for (let at = 512; x.readUInt16LE(at) || x.readUInt16LE(at + 2); at += 4 + x.readUInt16LE(at + 2)) if (x.readUInt16LE(at) === 0x000A) ends.push(at);
  assert.equal(ends.length, 3, '책의 머리와 시트 둘의 끝'); x.writeUInt16LE(0x00EF, ends[1]);
  assert.throws(() => readSheets(x), {code: 'FORMAT'});
  assert.deepEqual(html('<table><thead><tr><th rowspan="3">날짜</th><th>금액</th></tr></thead><tbody><tr><td>2026-07-01</td><td>100</td></tr><tr><td>2026-07-02</td><td>200</td></tr></tbody></table>')[0].slice(1), [['2026-07-01', '100'], ['2026-07-02', '200']]);
});
test('합계와 공급가액, 세액이 맞지 않는 줄은 넣지 않고, 공급가액만 있는 매출은 세액을 더해 받은 돈으로 센다', () => {
  const bad = F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든빌딩', 500000, 50000], ['2026-07-06', 'a-2', '222-33-44444', '만든빌딩', 300000, 30000]]); bad.at(-1)[14] = '300,000';
  const r = read(bad); assert.deepEqual(r.rows.map(x => [x.date, x.g, x.vat]), [['2026-07-05', 550000, 50000]]); assert.equal(r.skipped, 1);
  const c = read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '공급가액'], ['2026-12-02', '만든카드', '7', '100000']]); assert.equal(c.rows[0].g, 110000); assert.equal(c.rows[0].vat, 10000);
  const odd = read(F.bizCards([['2026-07-01', '만든서점', '111-11-11112', 1000, 900000]])); assert.equal(odd.code, 'UNKNOWN', '세액이 밀린 줄뿐이면 칸을 여쭙는다'); assert.equal(odd.sample.length, 1); assert.equal(read(F.bizCards([['2026-07-01', '만든통신', '111-11-11112', 10000, 1100]])).rows.length, 1, '할인한 요금의 세액은 열에 하나를 조금 넘는다');
});
test('공제와 취소는 똑똑히 적힌 것만 믿는다', () => {
  const ded = de => read(F.bizCards([['2026-07-01', '만든서점', '111-11-11112', 5000, 500, de]])).rows[0].deduct;
  for (const v of ['공제', '공제대상', '매입세액공제', '당연공제', '공제 가능']) assert.equal(ded(v), 'yes', v); for (const v of ['불공제', '공제불가', '공제 제외', '미공제', '공제 안됨']) assert.equal(ded(v), 'no', v); for (const v of ['선택불공제', '공제여부 확인', '']) assert.equal(ded(v), '', v);
  const state = v => read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '거래구분'], ['2026-12-02', '만든카드', '7', '100000', v]]).rows[0].g;
  for (const v of ['미취소', '취소없음', '취소 아님', '승인']) assert.equal(state(v), 100000, v); for (const v of ['취소', '승인취소', '부분취소']) assert.equal(state(v), -100000, v);
});
test('더하기와 빼기가 붙은 금액, 예금주만 적힌 통장, 달로만 적힌 날짜를 알아듣는다', () => {
  const one = read([['거래일자', '거래내용', '거래금액', '거래후잔액'], ['2026-07-01', '가상상사', '+50,000', ''], ['2026-07-02', '이가상', '+20,000', '']]); assert.equal(one.ok, true); assert.deepEqual(one.rows.map(r => [r.dir, r.g]), [['in', 50000], ['in', 20000]]);
  assert.equal(read(F.bank([['2026-07-01 09:00', '가', 0, 100, 100]])).owner.boss, '김가상');
  // 달로만 적힌 줄이 든 시트를 읽지 못해도 거래가 빠졌다고 여쭙는다
  const part = readTable([F.cardSales([['2026-07-02', '11:00', '만든카드', '1', 110000]]), [['언제쯤', '어디서', '얼마쯤'], ['2026-07', '만든상가', '330,000'], ['2026-08', '만든상가', '220,000']]]); assert.equal(part.part, true); assert.ok(part.ask);
  assert.equal(read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '과세구분'], ['2026-12-02', '만든카드', '7', '100000', '면세']]).rows[0].vat, 0);
});
test('카드 매출의 취소 줄은 수수료도 돌려받고, 파일 이름보다 표 제목을 믿는다', () => {
  const fee = read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '거래구분', '가맹점수수료'], ['2026-12-02', '만든카드', '7', '100000', '승인', '2000'], ['2026-12-03', '만든카드', '7', '100000', '취소', '2000']]).rows.map(r => r.fee); assert.deepEqual(fee, [2000, -2000]);
  assert.equal(read(F.cashes([['2026-07-01 10:00', 11000, '1']]), {name: '사업용 카드 매입내역'}).rows[0].kind, 'cash');
});
test('카드로 같은 날 같은 가게에서 두 번 쓴 돈은 카드번호나 시각이 다르면 저마다 남는다', () => {
  const a = F.bizCards([['2026-07-01', '만든카페', '111-11-11112', 5000, 500]]), b = F.bizCards([['2026-07-01', '만든카페', '111-11-11112', 5000, 500]]); b[1][2] = '9999-****-****-1111';
  assert.notEqual(read(a).rows[0].id, read(b).rows[0].id); assert.equal(read(a).rows[0].id, read(a, {name: '다른 이름'}).rows[0].id);
  const at = time => read([['사업용 신용카드 매입내역'], ['승인일자', '승인시간', '카드번호', '가맹점명', '합계금액', '공급가액', '세액'], ['2026-07-01', time, '1234-****-****-5678', '만든카페', '5500', '5000', '500']]).rows[0].id; assert.notEqual(at('09:10'), at('18:20')); assert.equal(at('09:10'), at('09:10'));
});
test('같은 파일에 품목을 나눠 적은 시트가 있어도 계산서를 두 번 세지 않는다', () => {
  const items = [['전자세금계산서 품목 목록'], ['승인번호', '품목순번', '공급자등록번호', '공급받는자등록번호', '일자', '품목명', '공급가액', '세액'], ['20260705-41000000-aaaa0001', '1', '222-33-44444', F.ME, '2026-07-05', '임대료', '300000', '30000'], ['20260705-41000000-aaaa0001', '2', '222-33-44444', F.ME, '2026-07-05', '관리비', '200000', '20000']];
  const r = readTable([ii, items]); assert.equal(r.ok, true); assert.deepEqual(r.rows.map(x => x.g), read(ii).rows.map(x => x.g));
});
test('세액 칸이 없는 세금계산서는 합계와 공급가액의 차이로 세고, 그것도 모르면 면세로 보지 않는다', () => {
  const t = F.invoices('io', [['2026-07-05', 'a-1', '222-33-44444', '가나상사', 100000, 10000]]), cut = (...at) => t.map((r, i) => (i < 5 ? r : r.filter((_, c) => !at.includes(c))));
  const diff = readTable([cut(16)]).rows[0]; assert.equal(diff.vat, 10000); assert.equal(diff.free, undefined);
  const some = cut(16).map(r => [...r]); some.at(-1)[14] = '109,000'; assert.equal(readTable([some]).rows[0].vat, 9000, '합계의 11분의 1이 아니라 공급가액과의 차이다');
  const none = readTable([cut(15, 16)]); assert.equal(none.code, 'UNKNOWN', '세액을 알 수 없는 줄만 있으면 넣지 않고 칸을 여쭙는다'); assert.deepEqual(none.sample.length, 1); const half = cut(15, 16).map(r => [...r]), both = readTable([cut(16), half.map((r, i) => (i > 4 ? r : [...r, '']))]); assert.deepEqual([both.rows.length, both.skipped], [1, 1]);
  assert.equal(readTable([F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든서점', 100000, 0]], {free: true})]).rows[0].free, true);
});
test('손으로 골라 준 모양이라도 이번 파일에 적힌 종류와 어긋나면 다시 여쭙는다', () => {
  const rows = [['승인일자', '상호', '승인금액'], ['2026-07-02', '만든가게', '110000'], ['2026-07-03', '만든상점', '55000']], sig = signature(rows[0]);
  const maps = {[sig]: {kind: 'card', at: {date: 0, total: 2}}};
  assert.equal(readTable([rows], {name: '카드매출', maps}).kind, 'card'); assert.equal(readTable([rows], {name: '사업용카드 사용내역', maps}).code, 'UNKNOWN');
});
test('잔액이 어느 쪽으로도 맞는 통장은 날짜가 흐르는 쪽을 따른다', () => {
  const t = [['거래내역조회'], ['거래일자', '적요', '거래금액', '잔액'], ['2026-12-02', '박가상', '10000', '120000'], ['2026-12-01', '최가상', '10000', '110000']];
  const r = readTable([t]); assert.deepEqual(r.rows.map(x => x.dir), ['in'], '맨 아래 줄은 견줄 잔액이 없어 짐작하지 않는다'); assert.equal(r.skipped, 1);
});
test('승인번호가 같으면 시각이 더 적힌 파일도 같은 거래고, 승인과 취소는 다른 거래다', () => {
  const head = ['거래일자', '카드사', '승인번호', '승인금액', '거래구분'], a = [['카드 매출 승인내역'], head, ['2026-07-02', '신한카드', '00123', '11000', '승인'], ['2026-07-02', '신한카드', '00123', '-11000', '취소']];
  const b = [['카드 매출 승인내역'], ['거래일자', '거래시간', ...head.slice(1)], ['2026-07-02', '11:00', '신한카드', '123', '11000', '승인'], ['2026-07-02', '11:10', '신한카드', '123', '-11000', '취소']];
  const ids = t => readTable([t]).rows.map(r => r.id), gs = t => readTable([t]).rows.map(r => r.g); assert.deepEqual(ids(a), ids(b)); assert.equal(new Set(ids(a)).size, 2);
  assert.deepEqual(ids([a[0], head, a[3]]), [ids(a)[1]], '취소만 따로 받아도 같은 취소다'); assert.deepEqual(ids([a[0], head, a[3], a[2]]), [...ids(a)].reverse());
  // 취소를 양수로 적고 구분에만 「취소」라고 하는 표도, 구분 칸 없이 음수로만 적는 표도 같은 줄이다
  const plus = [a[0], head, a[2], ['2026-07-02', '신한카드', '00123', '11000', '취소']], minus = [a[0], head.slice(0, 4), a[2].slice(0, 4), a[3].slice(0, 4)]; assert.deepEqual(ids(plus), ids(a)); assert.deepEqual(ids(minus), ids(a)); for (const t of [a, b, plus, minus]) assert.deepEqual(gs(t), [11000, -11000]);
});
test('계좌번호가 없는 두 계좌의 같은 줄은 저마다 남고, 같은 시트가 두 번 든 것은 한 번만 읽는다', () => {
  const sheet = extra => [['거래일자', '내용', '입금액', '출금액'], ['2026-07-02', '박가상', '50000', '0'], ...(extra ? [extra] : [])];
  assert.equal(readTable([sheet(['2026-07-03', '최가상', '10000', '0']), sheet()]).rows.filter(r => r.name === '박가상').length, 2);
  assert.equal(readTable([sheet(), sheet()]).rows.length, 1);
});
test('못 알아본 시트가 함께 있으면 알아본 것만 읽고, 나머지 시트의 칸을 여쭐 수 있게 남긴다', () => {
  const card = F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 110000]]), odd = [['거래일자', '적요', '거래금액'], ['2026-07-03', '박가상', '50000'], ['2026-07-04', '최가상', '60000']];
  const r = readTable([card, odd]); assert.equal(r.ok, true); assert.equal(r.rows.length, 1); assert.equal(r.part, true); assert.equal(r.skipped, 2); assert.deepEqual(r.ask.head, odd[0]);
  const all = readTable([card, odd], {pick: {kind: 'bank', at: {date: 0, desc: 1, inn: 2}, sig: r.ask.sig}}); assert.equal(all.rows.length, 3); assert.equal(all.part, false); assert.equal(all.ask, null); assert.deepEqual(all.kinds, ['card', 'bank']);
});
test('가맹점이 하나뿐인 승인내역은 우리 가게 이름일 때만 매출로 보고, 모르면 판 것인지 산 것인지 여쭙는다', () => {
  const t = [['승인내역 조회'], ['거래일자', '거래시간', '카드사', '승인번호', '승인금액', '가맹점명'], ['2026-07-02', '11:00', '신한카드', '1001', '110000', '만든사진관'], ['2026-07-03', '11:00', '국민카드', '1002', '220000', '만든사진관']];
  const no = read(t); assert.equal(no.code, 'UNKNOWN'); assert.equal(no.either, true); assert.deepEqual([no.at.date, no.at.total, no.at.shop], [0, 4, 5]);
  assert.deepEqual(read(t, {shop: '(주)만든사진관'}).rows.map(r => r.kind), ['card', 'card']); assert.equal(read(t, {shop: '다른가게'}).either, true);
  // 앞에서 정하신 모양이어도 가맹점까지 같을 때만 그대로 읽는다
  const at = {date: 0, card: 2, approve: 3, total: 4}; for (const x of [{kind: 'biz', at: {...at, shop: 5}}, {kind: 'card', at}, {kind: 'card', at, one: '다른가게'}]) assert.equal(read(t, {maps: {[no.sig]: x}}).either, true);
  assert.equal(read(t, {pick: {kind: 'card', at, sig: no.sig}}).one, '만든사진관'); assert.deepEqual(read(t, {maps: {[no.sig]: {kind: 'card', at}}}).either, true); assert.deepEqual(read(t, {maps: {[no.sig + '|만든사진관']: {kind: 'card', at, one: '만든사진관'}}}).rows.map(r => r.kind), ['card', 'card']);
  assert.deepEqual(read(t, {pick: {kind: 'biz', at: {...at, shop: 5}, sig: no.sig}}).rows.map(r => r.kind), ['biz', 'biz']);
  // 이용내역처럼 산 자료라는 말이 있으면 여쭙지 않는다
  assert.equal(read([['카드 이용내역'], ['이용일자', '카드사', '승인번호', '이용금액', '가맹점명'], ['2026-07-02', '신한카드', '1001', '110000', '만든문구']]).rows?.[0].kind, 'biz');
});
test('못 알아본 시트와 다른 사람의 통장, 카드사가 다른 같은 번호를 조용히 넘기지 않는다', () => {
  const sale = F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 100000]]);
  assert.equal(readTable([sale, [['예금주 김가상'], ['계좌번호 123-456-789']]]).part, true); assert.equal(readTable([sale, [['김가상 개인 대여 내역']]]).part, true, '뒤에 표가 없는 글은 무엇인지 모른다'); assert.equal(readTable([[['카드 매출']], sale]).part, false);
  const a = F.bank([['2026-07-06 09:00', '만든빌딩', 550000, 0, 900000]]), b = F.bank([['2026-07-07 09:00', '만든상회', 5500, 0, 900000]], {no: '222-333-444555'}); b[1][4] = '이가상';
  assert.equal(readTable([a]).owner.boss, '김가상'); assert.equal(readTable([a, b]).owner.boss, '');
  const of = c => F.cardSales([['2026-05-03', '11:00', c, '12345678', 11000]]);
  assert.equal(readTable([of('신한카드'), of('삼성카드')]).rows.length, 2); assert.equal(new Set(readTable([of('신한카드'), of('삼성카드')]).rows.map(r => r.id)).size, 2); assert.equal(readTable([of('신한카드'), [...of('신한카드'), []]]).rows.length, 1);
});
test('달마다 합친 매출은 합계 줄을 더하지 않고, 시트마다 따로 읽어 시트 차례가 바뀌어도 같은 매출이다', () => {
  const t = (...rows) => [['신용카드 매출자료 조회'], ['매출년월', '매출구분', '매출건수', '매출액'], ...rows.map(r => r.map(String))];
  assert.deepEqual(got(read(t(['2026-05', '신용', 1, 11000], ['2026-05', '체크', 2, 22000], ['2026-05', '합계', 3, 33000]))), [[33000], 0, '모르는 꼴'], '두 줄뿐이면 합계가 맞아도 한 번 여쭙는다');
  const s = ([g, n], i) => [['카드 매출 단말기 ' + i], ['매출년월', '카드사', '매출건수', '매출액'], ['2026-05', '신한카드', String(n), String(g)]], all = (...l) => { const r = readTable(l.map(s), {file: 'f'}); assert.equal(r.rows.length, l.length); return counted(r); };
  // 단말기마다 한 시트면 한 번 여쭙는다. 정하시기 전에는 다 센다
  for (const l of [[[11000, 1], [22000, 2], [44000, 4]], [[44000, 4], [11000, 1], [22000, 2]]]) assert.deepEqual(all(...l), [77000, true]);
  // 나머지를 다 더한 요약 시트가 함께 있으면 어디에 있든 여쭙고, 같은 매출이라고 하시면 한 번만 센다
  for (const l of [[[33000, 3], [11000, 1], [22000, 2]], [[11000, 1], [33000, 3], [22000, 2]], [[11000, 1], [22000, 2], [33000, 3]]]) assert.deepEqual([all(...l), asked(readTable(l.map(s), {file: 'f'}))], [[66000, true], [66000, 33000]]);
  for (const l of [[[300000, 7], [500000, 4], [200000, 2]], [[500000, 4], [200000, 2], [300000, 7]]]) assert.deepEqual(all(...l), [1000000, true]);
});
test('달마다 합친 줄은 공제 여부와 세액 0원이 다르면 섞지 않는다', () => {
  const buy = read([['사업용 신용카드 사용내역'], ['사용년월', '가맹점명', '사용금액', '부가세', '공제여부'], ['2026-05', '만든문구', '11000', '1000', '공제'], ['2026-05', '만든문구', '22000', '2000', '불공제']]).rows;
  assert.deepEqual(buy.map(r => [r.deduct, r.vat]), [['yes', 1000], ['no', 2000]]);
  const sell = read([['신용카드 매출자료 조회'], ['매출년월', '카드사', '매출건수', '매출액', '부가세'], ['2026-05', '신한카드', '1', '11000', '1000'], ['2026-05', '신한카드', '1', '22000', '0']]).rows;
  assert.deepEqual(sell.map(r => [r.g, r.vat, r.zero]), [[11000, 1000, undefined], [22000, undefined, true]]);
});
test('공급가액만 적힌 매출을 물리면 세액까지 0원이 되고, 과세와 면세를 섞어 적은 매출은 적힌 세액을 따른다', () => {
  const r = read([['카드 매출'], ['매출일자', '카드사', '공급가액'], ['2026-07-02', '신한카드', '10005'], ['2026-07-03', '신한카드', '-10005']]).rows; assert.equal(r[0].g + r[1].g, 0); assert.equal(r[0].vat + r[1].vat, 0);
  const mix = v => read([['카드 매출'], ['매출일자', '카드사', '과세구분', '합계금액', '면세금액', '부가세'], ['2026-07-02', '신한카드', v, '121000', '11000', '10000']]).rows[0];
  assert.deepEqual([mix('과세/면세').vat, mix('과세/면세').free], [10000, undefined]); assert.deepEqual([mix('비과세').vat, mix('비과세').free], [10000, undefined], '세액이 적혀 있으면 과세분이 섞인 매출이다');
});
test('세금계산서라고 적힌 표에 세액이 없으면 면세로 보지 않고, 차이로 셈한 세액이 너무 크면 넣지 않는다', () => {
  const t = (title, rows) => [['사업자등록번호', F.ME], [title], ['작성일자', '승인번호', '공급자등록번호', '공급받는자등록번호', '상호', '합계금액', '공급가액'], ...rows], me = F.ME.replace(/\D/g, '');
  const r = read(t('매출 세금계산서 목록', [['2026-07-05', 'a-1', me, '2223344444', '가나상사', '110000', '110000'], ['2026-07-06', 'a-2', me, '2223344444', '가나상사', '110000', '100000']]));
  assert.equal(r.skipped, 1); assert.deepEqual(r.rows.map(x => x.vat), [10000]);
  assert.equal(read(t('매출 계산서 목록', [['2026-07-05', 'a-1', me, '2223344444', '가나상사', '110000', '110000']])).rows[0].free, true);
  const big = read(t('매입 세금계산서 목록', [['2026-07-05', 'a-1', '2223344444', me, '가나상사', '110000', '10000'], ['2026-07-06', 'a-2', '2223344444', me, '가나상사', '110000', '100000']]));
  assert.equal(big.skipped, 1); assert.equal(big.rows.length, 1);
});
test('합계 시트에서 읽지 못한 계산서는 품목 시트에서 읽는다', () => {
  const sum = [['매입 전자세금계산서 목록'], ['작성일자', '승인번호', '공급자등록번호', '공급받는자등록번호', '상호', '합계금액', '공급가액', '세액'], ['2026-07-05', 'A', '2223344444', F.ME, '가나상사', '12000', '10000', '1000'], ['2026-07-06', 'B', '2223344444', F.ME, '가나상사', '22000', '20000', '2000']];
  const item = [['매입 전자세금계산서 품목 목록'], ['승인번호', '공급자등록번호', '공급받는자등록번호', '일자', '품목명', '공급가액', '세액'], ['A', '2223344444', F.ME, '2026-07-05', '종이', '10000', '1000'], ['B', '2223344444', F.ME, '2026-07-06', '종이', '20000', '2000']];
  assert.deepEqual(readTable([sum, item], {my: F.ME.replace(/\D/g, '')}).rows.map(r => r.g).sort(), [11000, 22000]);
});
test('통장이 나간 돈을 어떻게 적든 잔액이 준 쪽이 나간 돈이다', () => {
  const one = [['거래내역조회'], ['거래일시', '적요', '거래금액', '잔액'], ['2026-07-01 09:00', '박가상 입금', '50000', '100000'], ['2026-07-02 09:00', '만든상회', '-11000', '89000'], ['2026-07-03 09:00', '출금취소', '11000', '100000']];
  one[1].push('입출금구분'); one[2].push('입금'); one[3].push('출금'); one[4].push('출금취소');
  assert.deepEqual(read(one).rows.map(r => [r.dir, r.g]), [['in', 50000], ['out', 11000], ['in', 11000]]);
  const two = (...rows) => read([['거래내역조회'], ['거래일시', '적요', '출금액', '입금액', '거래후잔액'], ...rows]).rows.map(r => [r.dir, r.g]);
  assert.deepEqual(two(['2026-07-01 09:00', '박가상', '0', '5000', '10000'], ['2026-07-02 09:00', '만든상회', '-5000', '0', '5000']), [['in', 5000], ['out', 5000]]);
  assert.deepEqual(two(['2026-07-01 09:00', '만든상회', '5000', '0', '5000'], ['2026-07-02 09:00', '만든상회', '-5000', '0', '10000']), [['out', 5000], ['in', 5000]], '잔액이 늘었으면 되돌아온 돈이다');
});
test('취소여부 칸이 승인구분과 따로 있어도 취소를 안다', () => {
  const r = read([['카드 매출 승인내역'], ['승인일자', '카드사', '승인번호', '승인구분', '취소여부', '승인금액'], ['2026-07-02', '신한카드', '1', '일시불', 'Y', '11000'], ['2026-07-03', '신한카드', '2', '할부', 'N', '22000']]).rows; assert.deepEqual(r.map(x => x.g), [-11000, 22000]);
});
test('이름이 같아도 사업자번호가 다른 가게와, 가맹점 칸이 없는 이용내역을 매출로 적지 않는다', () => {
  const t = [['승인내역 조회'], ['거래일자', '카드사', '승인번호', '승인금액', '가맹점명', '가맹점사업자번호'], ['2026-07-02', '신한카드', '1', '110000', '봄카페', '2222222222']];
  assert.equal(read(t, {my: '1111111111', shop: '봄카페'}).either, true); assert.equal(read(t, {my: '2222222222', shop: '봄카페'}).rows[0].kind, 'card');
  assert.equal(read([['이용일자', '이용카드번호', '이용금액', '공제여부'], ['2026-07-02', '1234', '110000', '공제']], {name: '내역'}).rows[0].kind, 'biz');
  assert.equal(read([['이용일자', '이용카드번호', '이용금액'], ['2026-07-02', '1234', '110000']], {name: '내역'}).either, true);
});
test('한 시트에 하신 답은 무슨 자료인지 적혀 있는 다른 시트로 번지지 않는다', () => {
  const head = ['거래일자', '카드사', '승인번호', '승인금액', '가맹점명'], a = [['승인내역'], head, ['2026-07-02', '신한카드', '1', '110000', '만든사진관']], b = [['카드 매출'], head, ['2026-07-03', '신한카드', '2', '220000', '만든사진관']];
  const ask = readTable([a, b]); assert.equal(ask.ok, true); assert.equal(ask.ask.either, true);
  const r = readTable([a, b], {pick: {kind: 'biz', at: {date: 0, shop: 4, total: 3}, sig: ask.ask.sig}}); assert.deepEqual(r.rows.map(x => [x.g, x.kind]), [[110000, 'biz'], [220000, 'card']]);
});
test('붙여 적은 두 날짜는 기간이고, 매출년월 칸의 날짜는 그 달이다', () => {
  assert.equal(when('20260630-20260701'), null); assert.equal(when('20260630 ~ 20260701'), null); assert.deepEqual(when('20260630 143005'), {day: '2026-06-30', time: '14:30'});
  const r = read([['신용카드 매출자료 조회'], ['매출년월', '건수', '매출액'], ['2026-05-01', '3', '33000']]).rows[0]; assert.equal(r.month, '2026-05');
});
test('따옴표 없이 적은 천 단위 쉼표는 도로 붙이고, 알 수 없으면 넣지 않고 알린다', () => {
  const csv = s => readTable(readSheets(Buffer.from(s)), {name: '카드 매출'});
  assert.deepEqual(csv('승인일자,카드사,승인금액\n2026-05-01,신한,11,000\n2026-05-02,신한,1,234,567\n2026-05-03,신한,900').rows.map(r => r.g), [11000, 1234567, 900]);
  const odd = csv('승인일자,카드사,승인금액,수수료\n2026-05-01,신한,11,000,100\n2026-05-02,신한,5000,50'); assert.deepEqual([odd.rows.length, odd.skipped], [1, 1]);
  // 표 위에 적힌 조회 기간 줄을 머리줄로 알지 않는다
  assert.equal(readTable(readSheets(Buffer.from('계좌번호,111-222\n조회기간,2026-05-01 ~ 2026-05-31\n거래일시,내용,출금액,입금액,거래후잔액\n2026-05-02 10:00,만든상회,"11,000",0,"89,000"'))).rows[0].g, 11000);
});
test('옛 엑셀의 아래로 합친 날짜와 참·거짓 칸을 읽고, 날짜가 빈 금액은 빠뜨렸다고 알린다', () => {
  const t = [['거래내역조회'], ['거래일자', '적요', '입금액', '출금액'], ['2026-07-02', '박가상', '1000', ''], ['', '최가상', '2000', '']];
  const got = merge => readTable(readSheets(F.xls([t], {merge})));
  const drawn = readTable(readSheets(F.xls([t], {merge: [[2, 3, 0]], chart: true}))); assert.deepEqual([drawn.rows.map(r => [r.date, r.g]), drawn.skipped], [[['2026-07-02', 1000], ['2026-07-02', 2000]], 0], '시트 안의 차트 뒤에 적힌 합친 칸도 읽고, 차트의 값은 거래가 아니다');
  assert.deepEqual(got([[2, 3, 0]]).rows.map(r => [r.date, r.g]), [['2026-07-02', 1000], ['2026-07-02', 2000]]); assert.deepEqual([got([]).rows.length, got([]).skipped], [1, 1]);
  const b = v => readTable(readSheets(F.xls([[['카드 매출 승인내역'], ['승인일자', '카드사', '승인번호', '취소여부', '승인금액'], ['2026-07-02', '신한카드', '1', v, '11000']]]))).rows[0].g;
  for (const [v, g] of [[true, -11000], [false, 11000], [{calc: true}, -11000], [{calc: false}, 11000]]) assert.equal(b(v), g);
});
test('웹 표의 이름과 2003 엑셀의 건너뛴 줄을 따른다', () => {
  const html = '<table><caption>현금영수증 매출</caption><tr><th>거래일자</th><th>가맹점명</th><th>합계금액</th></tr><tr><td>2026-07-02</td><td>만든사진관</td><td>11,000</td></tr></table>';
  assert.equal(readTable(readSheets(Buffer.from(html)), {name: '내역'}).rows[0].kind, 'cash');
  const c = (v, at = '') => `<Cell${at}><Data ss:Type="String">${v}</Data></Cell>`, xml = `<?xml version="1.0"?><Workbook xmlns:ss="x"><Worksheet ss:Name="a"><Table><Row>${c('거래일자')}${c('출금액')}${c('입금액')}</Row><Row>${c('2026-07-02', ' ss:MergeDown="1"')}${c('0')}${c('1000')}</Row><Row ss:Index="4">${c('2026-07-05')}${c('2000')}${c('0')}</Row></Table></Worksheet></Workbook>`;
  assert.deepEqual(readSheets(Buffer.from(xml))[0].at(-1), ['2026-07-05', '2000', '0']);
});
test('이름을 모르는 두 칸짜리 표도 날짜와 금액이 나란하면 칸을 여쭙는다', () => {
  const r = read([['결제시점', '수납원화'], ['2026-05-01', '11000']]); assert.equal(r.code, 'UNKNOWN'); assert.deepEqual(r.head, ['결제시점', '수납원화']);
  assert.equal(read([['안내', '문구'], ['여기를', '보세요']]).code, 'EMPTY');
});
test('칸 이름 뒤에 적힌 단위는 이름이 아니고, 통장과 면세 매출을 그대로 읽는다', () => {
  for (const u of ['(원)', '[원]', '(₩)', ' (단위: 원)', '(KRW)']) {
    const b = read([['거래일시', '적요', '출금' + u, '입금' + u, '잔액' + u], ['2026-07-01 09:00', '만든문구', '1,000', '0', '9,000'], ['2026-07-02 09:00', '박가상', '0', '5,000', '14,000']]);
    assert.equal(b.kind, 'bank', u); assert.deepEqual(b.rows.map(r => [r.dir, r.g, r.left]), [['out', 1000, 9000], ['in', 5000, 14000]], u);
  }
  const free = read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '공급가액(원)', '세액(원)', '합계(원)'], ['2026-07-02', '신한카드', '1', '10,000', '0', '10,000'], ['2026-07-03', '신한카드', '2', '10,000', '1,000', '11,000']]).rows;
  assert.deepEqual(free.map(r => [r.g, r.vat, r.zero]), [[10000, undefined, true], [11000, 1000, undefined]]);
});
test('카드사의 「매입」 자료는 우리가 판 전표다. 판 쪽이라는 근거가 없으면 쓴 돈으로 적지 않고 여쭙는다', () => {
  const row = ['2026-07-02', '2026-07-04', '신한카드', '1001', '110000'], head = ['거래일자', '매입일자', '카드사', '승인번호', '매입금액'], kind = (t, opt) => { const r = read(t, opt); return r.ok ? r.rows[0].kind : r.either ? 'either' : r.code; };
  assert.equal(kind([['기간별 매입내역'], [...head, '가맹점수수료'], [...row, '1000']]), 'card'); assert.equal(kind([['전표매입내역'], head, row]), 'either');
  const shop = (name, no, title = '전표매입내역') => [[title], [...head, '가맹점명', '가맹점사업자번호'], [...row, name, no]];
  assert.equal(kind(shop('만든사진관', '123-45-67890'), {my: '1234567890'}), 'card', '가맹점 번호가 내 번호다'); assert.equal(kind(shop('만든사진관', ''), {shop: '만든사진관'}), 'card');
  assert.equal(kind(shop('만든문구', ''), {shop: '만든사진관'}), 'either', '단말기에는 우리 가게가 다른 이름으로 적혀 있기도 하다'); assert.equal(kind(shop('만든문구', '222-33-44444'), {shop: '만든사진관', my: '1234567890'}), 'biz', '사업자번호가 남의 것이면 쓴 돈이다'); assert.equal(kind(shop('만든문구', '')), 'either');
  assert.equal(kind(shop('만든문구', '', '사업용 신용카드 매입내역')), 'biz'); assert.equal(kind([['사업용 신용카드 매입내역'], head, row]), 'biz'); assert.equal(kind([['현금영수증 매입내역'], ['거래일자', '가맹점명', '승인번호', '합계금액'], ['2026-07-02', '만든문구', '1', '11000']]), 'biz');
});
test('일시불과 할부를 적는 칸이 따로 있어도 상태 칸의 취소를 읽는다', () => {
  for (const name of ['상태', '거래상태', '승인상태', '취소구분', '처리상태']) {
    const r = read([['카드 매출 승인내역'], ['승인일자', '카드사', '승인번호', '매출구분', name, '승인금액'], ['2026-05-01', '신한카드', '12345678', '일시불', '정상', '55,000'], ['2026-05-01', '신한카드', '12345678', '일시불', '취소', '55,000']]).rows;
    assert.deepEqual(r.map(x => x.g), [55000, -55000], name);
  }
});
test('달로 적힌 날짜는 하루의 매출이 아니다', () => {
  const [rows] = readSheets(F.xls([[['카드 매출 월별'], ['거래일자', '카드사', '매출액'], [{month: 46143}, '신한카드', '3,500,000'], [{date: 46143}, '신한카드', '1'], [{month: 46150}, '신한카드', '1']]])); assert.deepEqual(rows.slice(2).map(r => r[0]), ['2026-05', '2026-05-01', '2026-05-08'], '날을 담은 칸은 그대로 둔다');
  const t = (head, ...days) => read([['카드 매출 월별'], head, ...days.map(d => [d, '신한카드', '3', '3500000'])]).rows.map(r => r.month || r.date);
  assert.deepEqual(t(['매출월', '카드사', '매출건수', '매출액'], '2026-05-01'), ['2026-05']); assert.deepEqual(t(['일자', '카드사', '매출건수', '매출액'], '2026-05-01', '2026-06-01'), ['2026-05', '2026-06'], '건수가 있고 여러 달의 1일뿐이다');
  assert.deepEqual(t(['일자', '카드사', '매출건수', '매출액'], '2026-05-01'), ['2026-05-01'], '하나뿐이면 달이라는 근거가 없다'); assert.deepEqual(t(['일자', '카드사', '매출건수', '매출액'], '2026-05-01', '2026-05-02'), ['2026-05-01', '2026-05-02']);
});
test('거래 표 위에 따로 있는 안내 표에서 계좌와 사업자를 알고, 안내 표 때문에 못 알아본 표가 있다고 하지 않는다', () => {
  const t = rows => `<table>${rows.map(r => td(...r)).join('')}</table>`, deal = [['거래일시', '적요', '출금액', '입금액', '거래후잔액'], ['2026-07-01 09:00', '만든문구', '1,000', '0', '9,000'], ['2026-07-02 09:00', '박가상', '0', '5,000', '14,000']];
  const of = (...tables) => readTable(html(`<html>${tables.map(t).join('')}</html>`));
  const a = of([['거래내역조회'], ['계좌번호', '110-123-456789', '예금주', '홍가상'], ['조회기간', '2026-07-01 ~ 2026-07-31']], deal); assert.deepEqual([a.rows[0].acct, a.owner.boss, a.part], ['110123456789', '홍가상', false]);
  const wide = of([['계좌번호', '예금주', '통화', '현재잔액'], ['220-123-456789', '홍가상', 'KRW', '14,000']], deal); assert.deepEqual([wide.rows[0].acct, wide.owner.boss, wide.part], ['220123456789', '홍가상', false]); assert.notEqual(wide.rows[0].id, a.rows[0].id, '같은 은행의 다른 계좌다');
  const one = of([['사업자등록번호: 123-45-67890 상호: 만든사진관 대표자명: 김가상']], [['현금영수증 매출내역']], [['매출일시', '총금액', '승인번호'], ['2026-07-02 10:00', '11,000', '1']]); assert.deepEqual(one.owner, {no: '1234567890', name: '만든사진관', boss: '김가상'}); assert.equal(one.rows[0].kind, 'cash');
  assert.equal(readTable(html(t([['사업자등록번호', '999-88-77777']]) + t(deal)), {my: '1234567890'}).code, 'OTHER');
  // 안내 칸이 아닌 글이 섞인 표와, 뒤에 거래 표가 없는 안내 표는 무엇인지 모른다
  assert.equal(of([['직원', '만든사람', '계좌번호', '110-123-456789']], deal).part, true); assert.equal(of(deal, [['예금주', '이가상'], ['계좌번호', '110-999-456789']]).part, true); assert.equal(of(deal, [['예금주', '이가상'], ['계좌번호', '110-999-456789']]).owner.boss, '');
});
test('비어 있는 안내 칸의 값으로 옆 칸의 이름을 집지 않는다', () => {
  const t = top => read([...top, ['거래일시', '적요', '출금액', '입금액', '거래후잔액'], ['2026-07-01 09:00', '만든문구', '1,000', '0', '9,000']]).owner;
  assert.deepEqual(t([['사업자등록번호', '123-45-67890', '상호', '', '대표자명', '홍가상']]), {no: '1234567890', name: '', boss: '홍가상'}); assert.equal(t([['계좌번호', '예금주', '통화', '현재잔액'], ['110-123-456789', '홍가상', 'KRW', '9,000']]).boss, '홍가상'); assert.deepEqual(t([['상호: 만든 사진관'], ['사업자번호 : 123-45-67890'], ['예금주: 홍가상']]), {no: '1234567890', name: '만든 사진관', boss: '홍가상'});
});
test('어느 페이인지 적힌 자료는 저마다 다른 매출이고, 제목이 두루뭉술하면 파일 이름에서 찾는다', () => {
  const via = (title, name) => read([[title], ['승인년월', '건수', '매출액계'], ['2026-05', '3', '330000']], {name}).rows[0].via;
  assert.deepEqual([via('네이버페이 간편결제 매출내역'), via('카카오페이 간편결제 매출내역'), via('간편결제 매출내역', '네이버페이 5월'), via('간편결제 매출내역'), via('신용카드·판매(결제)대행 매출자료', '네이버페이')], ['네이버페이', '카카오페이', '네이버페이', '대행', '모두']);
});
test('한 줄에 과세와 면세가 함께 적혀 있으면 면세분에는 세액을 세지 않는다', () => {
  const r = (head, ...v) => read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', ...head], ['2026-07-02', '신한카드', '1', ...v]]).rows[0], pick = x => [x.g, x.vat, x.free];
  assert.deepEqual(pick(r(['합계금액', '면세매출'], '16000000', '5000000')), [16000000, 1000000, undefined]); assert.deepEqual(pick(r(['공급가액', '면세매출'], '0', '400000')), [400000, 0, true]);
  assert.deepEqual(pick(r(['공급가액', '세액', '면세매출'], '100000', '10000', '5000')), [115000, 10000, undefined], '공급가액에 면세분이 없다'); assert.deepEqual(pick(r(['공급가액', '세액', '면세매출'], '105000', '10000', '5000')), [115000, 10000, undefined], '공급가액에 면세분이 들어 있다');
  const gone = read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '합계금액', '면세매출', '거래구분'], ['2026-07-02', '신한카드', '1', '16000', '5000', '취소']]).rows[0]; assert.deepEqual(pick(gone), [-16000, -1000, undefined]);
});
test('세금계산서를 못 끊는 간이과세자는 어떻게 적혀 있든 간이과세자다', () => {
  const ty = v => read(F.bizCards([['2026-07-01', '만든서점', '111-11-11112', 5000, 500, '', v]])).rows[0].type;
  for (const v of ['간이과세자', '간이과세자(영수증발급사업자)', '간이과세자(세금계산서발급불가)', '간이과세자(세금계산서 미발급)', '간이과세자(발급제외)']) assert.equal(ty(v), 'simple', v); for (const v of ['간이과세자(세금계산서발급사업자)', '간이과세자(세금계산서 발급 가능)', '일반과세자']) assert.equal(ty(v), undefined, v);
});
test('날마다 합계 한 줄씩 적은 매출 자료는 그날의 매출로 읽고, 합계로 맞춰 보지 못한 표는 여쭙는다', () => {
  const t = (...rows) => read([['일별 카드 매출'], ['거래일자', '카드사', '매출건수', '매출액'], ...rows.map(r => r.map(String))]), days = [['2026-05-01', '전체', 35, 1200000], ['2026-05-02', '전체', 42, 1500000], ['2026-05-03', '전체', 10, 300000]];
  const day = t(...days, ['합계', '', 87, 3000000]); assert.deepEqual(day.rows.map(r => [r.date, r.g, r.sum, r.month]), days.map(([d, , , g]) => [d, g, true, undefined])); assert.deepEqual(got(day).slice(1), [0, ''], '맨 아래의 합계와 맞으면 묻지 않는다');
  assert.equal(got(t(...days, ['합계', '', 87, 3100000]))[2], '어긋남'); assert.equal(got(t(...days))[2], '어긋남', '맞춰 볼 합계가 없다');
  assert.equal(t(['2026-05-01', '전체', 36, 1300000]).rows[0].id, day.rows[0].id, '금액이 바로잡혀도 같은 날의 합계다');
  assert.deepEqual(got(t(['2026-05-03', '신한카드', 1, 10000], ['2026-05-03', '일계', 1, 10000])), [[10000], 0, '모르는 꼴']);
});
test('「취소입금」은 들어온 돈이고, 세액의 부호가 금액과 다른 줄은 넣지 않는다', () => {
  const b = rows => read([['계좌번호', '111-222-333444'], ['거래일시', '구분', '내용', '금액', '잔액'], ...rows]).rows.map(r => r.dir + r.g);
  assert.deepEqual(b([['2026-08-01 10:00', '취소입금', '가', '10,000', ''], ['2026-08-02 10:00', '입금취소', '나', '5,000', '']]), ['in10000', 'out5000']); assert.deepEqual(b([['2026-08-01 10:00', '입금', '가', '5,000', '105,000'], ['2026-08-02 10:00', '기타', '나', '10,000', '95,000']]), ['in5000', 'out10000'], '두 줄뿐이어도 잔액이 한쪽으로만 맞으면 그것이 사실이다');
  const s = read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '부가세'], ['2026-07-02', '신한카드', '1', '11,000', '-1,000'], ['2026-07-02', '신한카드', '2', '11,000', '1,000']]); assert.deepEqual([s.rows.length, s.skipped], [1, 1]);
  const bill = cells => read([['매입 전자세금계산서 목록'], ['작성일자', '승인번호', '공급자등록번호', '공급받는자등록번호', '상호', '공급가액', '세액'], ...cells.map((c, i) => ['2026-07-05', 'a-' + i, '2223344444', F.ME, '가나상사', ...c])]); const r = bill([['100000', '10000'], ['100000', '500000'], ['100000', '-10000']]); assert.deepEqual([r.rows.length, r.skipped], [1, 2]);
});
test('열여섯 자리 번호는 자릿수를 잃지 않고, 표가 없는 웹 문서는 글 파일로 읽지 않는다', () => {
  const [rows] = readSheets(F.xls([[['카드번호', '금액'], [4000000000000001, 11000]]])); assert.equal(rows[1][0], '4000000000000001');
  for (const s of ['<!DOCTYPE html><html><head><meta content="width=device-width, initial-scale=1, user-scalable=no"></head>\n<body>2026, 7, 1 로그인이 풀렸습니다</body></html>', '<html><body>안내, 문구\n2026-07-01, 11000</body></html>', '<?xml version="1.0"?><error>1, 2</error>']) assert.throws(() => html(s), {code: 'FORMAT'}, s);
});
test('같은 달 같은 금액이어도 신용카드와 결제대행 자료는 다른 줄이고, 면세라는 말 없이 세액만 0원이면 그 사실을 남긴다', () => {
  const month = title => read([[title], ['승인년월', '건수', '매출액계'], ['2026-07', '3', '330000']]).rows[0], a = month('신용카드 매출자료'), b = month('판매(결제)대행 매출자료'), c = month('네이버페이 매출 내역');
  assert.deepEqual([a.via, b.via, c.via], [undefined, '대행', '네이버페이']); assert.equal(new Set([a, b, c].map(r => r.id)).size, 3);
  const zero = read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '부가세'], ['2026-07-02', '만든카드', '7', '110000', '0'], ['2026-07-03', '만든카드', '8', '110000', '10000']]).rows;
  assert.deepEqual(zero.map(r => [r.g, r.vat, r.zero, r.free]), [[110000, undefined, true, undefined], [110000, 10000, undefined, undefined]]);
});
/* ── 12-20 넷째 검수에서 고친 것 ── */
const cards = (head, ...rows) => read([['카드 매출 승인내역'], head, ...rows]), passbook = (head, ...rows) => read([['계좌번호', '111-222-333444'], head, ...rows]), dirs = r => r.rows?.map(x => x.dir + x.g);
test('금액은 부호와 괄호와 쉼표가 제자리에 있을 때만 읽고, 천원 단위와 세율 칸을 가려 읽는다', () => {
  assert.deepEqual(['10000+2000', '11,000)', '(11,000', '1,10', '10000 2000', '+-5'].map(v => money(v)), [null, null, null, null, null, null]); assert.deepEqual(['(11,000)', '+1,000원', '₩-70', '\\900', '1,234.5', '△300', '-0'].map(v => money(v)), [-11000, 1000, -70, 900, 1235, -300, 0]);
  const k = cards(['매출일자', '카드사', '매출액(천원)', '부가세율(%)'], ['2026-05-01', '신한', '110', '10']).rows[0]; assert.deepEqual([k.g, k.vat], [110000, undefined]);
  assert.equal(read([['카드 매출 (단위: 천원)'], ['매출일자', '카드사', '매출액', '매출건수'], ['2026-05-01', '신한', '110', '3']]).rows[0].g, 110000); assert.equal(read([['카드 매출'], ['매출일자', '카드사', '매출액(단위: 원)'], ['2026-05-01', '신한', '110']]).rows[0].g, 110);
});
test('끝에 빈 칸이 있는 쉼표 파일도 갈라진 금액을 알아보고, 늘 쉼표가 하나 더 있는 파일은 그대로 읽는다', () => {
  const csv = s => readTable(readSheets(Buffer.from(s, 'utf8'))), head = '승인일자,카드사,매출금액,승인번호\n', a = csv(head + '2026-05-02,신한카드,11,000,\n2026-05-03,신한카드,5000,77'); assert.deepEqual(a.rows.map(r => [r.g, r.ap]), [[11000, ''], [5000, '77']]);
  assert.deepEqual(csv(head + '2026-05-02,신한카드,11000,123,\n2026-05-03,신한카드,900,456,').rows.map(r => [r.g, r.ap]), [[11000, '123'], [900, '456']]);
});
test('마침표로 끝나는 날짜가 이어진 기간은 하루가 아니다', () => {
  for (const v of ['2026.06.30. ~ 2026.07.01.', '2026-06-30(화) ~ 07-01', '2026.06.30. - 07.01', '2026-06-30부터', '2026.06.30 2026.07.01']) assert.equal(when(v), null, v);
  assert.deepEqual(when('2026.06.30.'), {day: '2026-06-30', time: ''}); assert.deepEqual(when('2026-06-30 14:30'), {day: '2026-06-30', time: '14:30'}); assert.deepEqual(when('2026년 6월 30일 9시 5분'), {day: '2026-06-30', time: '09:05'}); assert.deepEqual(when('2026-06-30(화) 14:30:05'), {day: '2026-06-30', time: '14:30'});
});
test('음수로 적은 출금은 줄마다 잔액과 취소라는 말을 보고 가르고, 구분 칸의 입금취소는 칸이 나뉘어 있어도 되돌린 돈이다', () => {
  const two = ['거래일자', '출금액', '입금액', '적요', '잔액'];
  assert.deepEqual(dirs(passbook(['거래일자', '출금액', '입금액', '적요'], ['2026-05-01', '-55000', '', '문구점'])), ['out55000']);
  assert.deepEqual(dirs(passbook(two, ['2026-05-01', '', '10000', '가', '10000'], ['2026-05-02', '-1000', '', '나', '9000'], ['2026-05-03', '-2000', '', '다', '7000'], ['2026-05-04', '-500', '', '출금취소', '7500'])), ['in10000', 'out1000', 'out2000', 'in500']);
  const flow = ['거래일자', '입출금구분', '입금액', '출금액', '적요'], r = passbook(flow, ['2026-05-01', '입금취소', '55000', '0', '김가상'], ['2026-05-02', '출금취소', '0', '3000', '나상점'], ['2026-05-03', '출금취소', '4000', '0', '다상점'], ['2026-05-04', '입금취소', '-7000', '0', '라상점']); assert.deepEqual(dirs(r), ['out55000', 'in3000', 'in4000', 'out7000']); assert.match(r.rows[0].memo, /입금취소/);
  assert.deepEqual(dirs(passbook(flow, ['2026-05-01', '이체취소', '5000', '0', '마상점'], ['2026-05-02', '이체취소', '0', '6000', '바상점'])), ['in5000', 'out6000'], '어느 쪽인지 적지 않은 취소는 적힌 칸을 따른다');
});
test('조회에서 빠진 거래 때문에 잔액이 우연히 맞아도 적힌 입금을 뒤집지 않고, 들어오고 나간 돈이 함께 있는 줄은 거래로 적지 않는다', () => {
  assert.deepEqual(dirs(passbook(['거래일자', '구분', '적요', '금액', '잔액'], ['2026-05-01', '입금', '가', '10000', '10000'], ['2026-05-03', '입금', '나', '20000', '20000'])), ['in10000', 'in20000']);
  const m = passbook(['거래월', '입금액', '출금액', '적요'], ['2026-05', '100000', '30000', '가']); assert.notEqual(m.ok, true); const d = passbook(['거래일자', '입금액', '출금액', '적요'], ['2026-05-01', '100000', '30000', '가'], ['2026-05-02', '5000', '', '나']); assert.deepEqual([dirs(d), d.skipped], [['in5000'], 1]);
});
test('계좌 안내가 되풀이되는 웹 문서는 저마다 바로 뒤의 표에 붙고, 같은 내용이어도 계좌가 다르면 다른 거래다', () => {
  const who = no => [['계좌번호', no]], t = (d, g) => [['거래일시', '적요', '입금액', '출금액'], [d + ' 10:00', '만든상회', String(g), '']], x = readTable([who('111-222-333444'), t('2026-05-01', 1000), who('222-333-444555'), t('2026-05-02', 2000), who('111-222-333444'), t('2026-05-03', 3000)]);
  assert.deepEqual(x.rows.map(r => r.acct.slice(0, 3)), ['111', '222', '111']); assert.equal(readTable([who('111-222-333444'), t('2026-05-01', 1000), who('222-333-444555'), t('2026-05-01', 1000)]).rows.length, 2);
  // 안내 칸에 이름 없는 글이 섞여 있으면 못 알아본 표다
  assert.equal(readTable([[['사업자등록번호', '상호'], [F.ME, '가상점', '김가상 개인거래 55000']], F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 100000]])], {my: F.ME.replace(/\D/g, '')}).part, true);
});
test('이름의 일부만 같은 가맹점은 여쭙고, 가맹점이 다른 두 시트는 따로 여쭙는다', () => {
  const t = shop => [['승인내역 조회'], ['승인일자', '가맹점명', '승인번호', '승인금액'], ['2026-07-02', shop, '1001', '110000'], ['2026-07-03', shop, '1002', '220000']];
  assert.equal(read(t('솔리오문구'), {shop: '솔리오'}).either, true); assert.equal(read(t('주식회사 솔리오'), {shop: '솔리오'}).kind, 'card');
  const ask = readTable([t('가상점'), t('나상점')]), at = {date: 0, approve: 2, total: 3}, one = readTable([t('가상점'), t('나상점')], {pick: {kind: 'card', at, sig: ask.sig, one: ask.one}}); assert.equal(one.rows.length, 2); assert.equal(one.one, '가상점'); assert.equal(one.ask.one, '나상점');
  const both = readTable([t('가상점'), t('나상점')], {maps: {[ask.sig + '|가상점']: {kind: 'card', at, one: '가상점'}}, pick: {kind: 'biz', at: {...at, shop: 1}, sig: ask.sig, one: '나상점'}}); assert.deepEqual(both.rows.map(r => r.kind), ['card', 'card', 'biz', 'biz']);
});
test('매출전표를 받은 내역은 산 자료이고, 번호가 가려진 계산서 목록은 제목을 따른다', () => {
  const t = [['사업용 신용카드 매출전표 수취내역'], ['사용일자', '가맹점명', '승인번호', '승인금액', '공제여부'], ['2026-07-02', '만든문구', '1001', '110000', '공제'], ['2026-07-03', '만든문구', '1002', '220000', '공제']]; assert.deepEqual(read(t).rows.map(r => r.kind), ['biz', 'biz']);
  const b = title => read([[title], ['작성일자', '승인번호', '공급자등록번호', '공급받는자등록번호', '상호', '공급가액', '세액', '합계금액'], ...[1, 2, 3].map(i => ['2026-07-0' + i, 'a-' + i, '2223344444', '***-**-*****', '가나상사', '100000', '10000', '110000'])]);
  assert.equal(b('매입 세금계산서').rows[0].kind, 'ii'); assert.equal(b('세금계산서 목록').code, 'UNKNOWN');
});
test('세액 칸이 없는 것은 면세의 근거가 아니고, 세액이 적혔으면 면세금액이 공급가액과 같아도 과세다', () => {
  const t = [['매출'], ['작성일자', '승인번호', '공급자등록번호', '공급받는자등록번호', '상호', '공급가액', '합계금액'], ['2026-07-05', 'a-1', F.ME, '2223344444', '가나상사', '110000', '110000']]; assert.equal(read(t, {my: F.ME.replace(/\D/g, '')}).code, 'UNKNOWN');
  const r = cards(['승인일자', '카드사', '공급가액', '부가세', '면세금액'], ['2026-07-02', '신한카드', '10000', '1000', '10000']).rows[0]; assert.deepEqual([r.g, r.vat, r.free], [21000, 1000, undefined]);
  const m = read([['카드 매출'], ['승인년월', '카드사', '매출액', '면세금액', '세액'], ['2026-07', '신한카드', '22000', '11000', '1000'], ['2026-07', '신한카드', '11000', '0', '']]).rows; assert.deepEqual(m.map(r => [r.g, r.vat]), [[33000, 2000]]);
});
test('계산서 전체의 금액을 품목 줄마다 되풀이해 적은 표는 한 번만 센다', () => {
  const row = (v, item, rest) => `<tr>${v}<td>${item}</td>${rest}</tr>`, two = v => `<td rowspan="2">${v}</td>`, doc = readTable(readSheets(Buffer.from(`<table><tr>${['작성일자', '승인번호', '공급자등록번호', '공급받는자등록번호', '상호', '품목명', '공급가액', '세액', '합계금액'].map(v => `<th>${v}</th>`).join('')}</tr>${row(['2026-07-05', 'a-1', '2223344444', F.ME, '가나상사'].map(two).join(''), '종이', ['100000', '10000', '110000'].map(two).join(''))}<tr><td>연필</td></tr></table>`)), {my: F.ME.replace(/\D/g, '')});
  assert.deepEqual([doc.rows.length, doc.rows[0].g, doc.skipped], [1, 110000, 0], '금액까지 합친 칸이면 같은 돈임을 안다');
});
test('취소요청과 취소실패는 되돌린 것이 아니고, 승인이 거절된 줄은 거래가 아니다', () => {
  const r = cards(['승인일자', '카드사', '승인번호', '승인금액', '승인상태'], ...['취소실패', '취소거절', '취소요청', '취소', '취소완료', '승인거절', '승인'].map((v, i) => ['2026-07-02', '신한카드', String(i), '55000', v])); assert.deepEqual([r.rows.map(x => Math.sign(x.g)), r.skipped], [[1, 1, 1, -1, -1, 1], 1]);
});
test('날마다의 합계는 금액이 우연히 맞아도 총계로 보지 않고, 건별이 있는 표의 합계는 맞춰 보는 데만 쓴다', () => {
  const t = (...rows) => got(read([['일별 카드 매출'], ['거래일자', '카드사', '매출액'], ...rows]));
  assert.deepEqual(t(['2026-05-01', '합계', '11000'], ['2026-05-02', '합계', '22000'], ['2026-05-03', '합계', '33000']), [[11000, 22000, 33000], 0, '어긋남']);
  assert.deepEqual(t(['2026-05-01', '신한카드', '11000'], ['2026-05-02', '합계', '22000']), [[11000], 1, '어긋남'], '무엇의 합계인지 모르면 넣지 않은 줄로 알리고 여쭙는다');
  assert.deepEqual(t(['2026-05-01', '신한카드', '11000'], ['2026-05-02', '삼성카드', '22000'], ['2026-05-31', '합계', '33000']).slice(0, 2), [[11000, 22000], 0]); assert.deepEqual(t(['2026-05-01', '신한카드', '11000'], ['2026-05-02', '신한카드', '-1000'], ['2026-05-31', '합계', '11000']).slice(0, 2), [[11000, -1000], 0]);
});
test('같은 달 같은 가게에서 다른 카드로 쓴 돈과, 같은 분의 다른 초에 오간 돈은 다른 거래다', () => {
  const t = c => [['사업용 카드 사용내역'], ['사용년월', '가맹점명', '카드사', '이용금액'], ['2026-07', '만든문구', c, '55000']]; assert.equal(readTable([t('신한카드'), t('삼성카드')]).rows.length, 2);
  const b = s => passbook(['거래일시', '적요', '입금액', '출금액'], ['2026-05-01 10:30:' + s, '만든상회', '5000', '']).rows[0]; assert.notEqual(b('01').id, b('59').id); assert.equal(b('01').time, '10:30');
});
test('칸이 마흔을 넘는 표도 모든 칸을 고를 수 있고, 금액만 있는 줄은 총계가 아니면 알린다', () => {
  const wide = read([[...Array.from({length: 40}, (_, i) => '설명' + i), '언제', '얼마'], [...Array(40).fill('글'), '2026-07-02', '11000']]); assert.equal(wide.code, 'UNKNOWN'); assert.deepEqual([wide.head.length, wide.sample[0][41]], [42, '11000']);
  const n = last => cards(['승인일자', '카드사', '승인금액'], ['2026-07-02', '신한카드', '11000'], ['2026-07-03', '신한카드', '22000'], ['', '', last]).skipped; assert.deepEqual([n('55000'), n('33000')], [1, 0]);
});
test('따옴표 안의 꺾쇠와 2003 엑셀의 꺾쇠 글을 잃지 않는다', () => {
  const r = readTable(readSheets(Buffer.from('<table><caption>카드 매출</caption><tr><th>승인일자</th><th>카드사</th><th>승인금액</th></tr><tr><td>2026-07-02</td><td>신한카드</td><td title="매출액 > 0">11000</td></tr><tr><td width=5">2026-07-03</td><td>신한카드</td><td>22000</td></tr></table>'))); assert.deepEqual(r.rows.map(x => x.g), [11000, 22000]);
  const cell = v => `<Cell><Data ss:Type="String">${v}</Data></Cell>`, xml = v => readSheets(Buffer.from(`<?xml version="1.0"?><Workbook><Worksheet ss:Name="a"><Table><Row>${cell('승인상태')}</Row><Row>${cell(v)}</Row></Table></Worksheet></Workbook>`))[0][1][0]; assert.deepEqual([xml('<![CDATA[<취소>]]>'), xml('&lt;취소&gt;')], ['<취소>', '<취소>']);
});
test('쉼표로 갈라진 백만 단위 금액도 끝 칸이 비어 있을 때 도로 붙인다', () => {
  const r = readTable(readSheets(Buffer.from('승인일자,카드사,승인번호,매출금액,취소여부\n2026-05-01,신한카드,12345678,110,000,\n2026-05-02,신한카드,12345679,1,100,000,\n2026-05-03,신한카드,12345680,5000,취소', 'utf8'))); assert.deepEqual([r.rows.map(x => x.g), r.skipped], [[110000, 1100000, -5000], 0]);
});
test('맨 아래의 합계 줄은 가맹점으로 세지 않고, 판 것이라는 말이 없는 승인내역은 여쭙는다', () => {
  const t = (title, ...last) => [[title], ['승인일자', '카드번호', '가맹점명', '승인번호', '승인금액'], ['2026-07-02', '1', '만든사진관', '1', '11000'], ['2026-07-03', '1', '만든사진관', '2', '22000'], ...last], sum = ['2026-07-31', '', '합계', '', '33000'];
  const own = read(t('승인내역조회', sum), {shop: '만든사진관'}); assert.deepEqual([own.kind, own.rows.map(r => r.g)], ['card', [11000, 22000]]); const other = read(t('승인내역조회', sum), {shop: '다른가게'}); assert.deepEqual([other.code, other.either, other.one], ['UNKNOWN', true, '만든사진관']);
  const bare = [['승인일자', '카드번호', '적요', '승인번호', '승인금액'], ['2026-07-02', '1', '만든문구', '1', '11000']], q = read(bare, {name: '법인카드승인내역.xlsx'}); assert.deepEqual([q.code, q.either], ['UNKNOWN', true]);
  const maps = kind => ({maps: {[q.sig]: {kind, at: q.at}}}); assert.equal(read(bare, maps('card')).kind, 'card', '판 것이라고 정하신 모양은 다음부터 그대로 읽는다'); assert.equal(read(bare, maps('biz')).code, 'UNKNOWN', '산 것이라는 답은 다음 파일에 저절로 쓰지 않는다');
  for (const head of ['매출금액', '총매출액']) assert.equal(read([['승인일자', '카드사', '승인번호', head], ['2026-07-02', '신한카드', '1', '11000']]).kind, 'card');
});
test('부가세 별도 금액은 공급가액이고 부가세 포함 금액은 합계이며, 부가세구분은 세액이 아니다', () => {
  const one = (head, ...v) => { const r = cards(['승인일자', '카드사', '승인번호', ...head], ['2026-07-02', '신한카드', '1', ...v]).rows[0]; return [r.g, r.vat]; };
  assert.deepEqual(one(['부가세포함금액'], '110000'), [110000, undefined]); assert.deepEqual(one(['매출액(부가세 별도)'], '100000'), [110000, 10000]); assert.deepEqual(one(['매출액(부가세 포함)'], '110000'), [110000, undefined]);
  for (const [h, v] of [['부가세율', '10'], ['부가세구분', '1'], ['수수료율', '1.5']]) { const r = cards(['승인일자', '카드사', '승인번호', '승인금액', h], ['2026-07-02', '신한카드', '1', '110000', v]).rows[0]; assert.deepEqual([r.g, r.vat, r.fee], [110000, undefined, undefined], h); }
});
test('상호가 번호 앞에 서거나 누구의 상호인지 적힌 계산서에서도 거래처는 상대의 이름이다', () => {
  const me = F.ME.replace(/\D/g, ''), head = (...h) => [['매입 전자세금계산서 목록'], ['작성일자', '승인번호', ...h, '합계금액', '공급가액', '세액'], ['2026-07-05', 'a-1', '가나상사', '2223344444', '만든사진관', F.ME, '110000', '100000', '10000']], name = h => read(head(...h), {my: me}).rows[0].name;
  assert.equal(name(['공급자상호', '공급자사업자번호', '공급받는자상호', '공급받는자사업자번호']), '가나상사'); assert.equal(name(['상호', '공급자사업자번호', '상호', '공급받는자사업자번호']), '가나상사');
});
test('결제한 금액과 취소한 금액이 한 줄에 있으면 처음 결제한 줄이 따로 있을 때만 취소한 만큼을 물린 것으로 읽는다', () => {
  const head = ['승인일자', '카드사', '승인번호', '승인금액', '취소금액', '승인상태'], got = (...rows) => { const r = cards(head, ...rows.map(v => ['2026-07-02', '신한카드', ...v])); return [r.rows?.map(x => x.g) || [], r.skipped ?? 0]; };
  assert.deepEqual(got(['1', '110000', '22000', '부분취소'], ['2', '50000', '', '승인']), [[50000], 1], '남은 금액인지 물린 금액인지 몰라 알린다');
  assert.deepEqual(got(['1', '110000', '110000', '취소'], ['2', '50000', '0', '승인']), [[50000], 1]);
  assert.deepEqual(got(['1', '110000', '', '승인'], ['1', '110000', '22000', '부분취소']), [[110000, -22000], 0]);
  assert.deepEqual(got(['1', '110000', '0', '승인'], ['3', '0', '22000', '취소']), [[110000, -22000], 0]);
  assert.deepEqual(cards(['승인일자', '카드사', '승인번호', '승인금액', '승인상태'], ['2026-07-02', '신한카드', '1', '22000', '부분취소']).rows.map(x => x.g), [-22000], '취소 전표에는 물린 금액만 적힌다');
});
test('잔액이 늘고 준 쪽이 적힌 입금과 어긋나면 뒤집지 않고 못 읽은 줄로 알린다', () => {
  const r = passbook(['거래일자', '거래구분', '적요', '거래금액', '거래후잔액'], ...[['10000', '100000'], ['20000', '120000'], ['30000', '150000'], ['40000', '110000']].map(([g, left], i) => [`2026-06-0${i + 1}`, '입금', '가' + i, g, left]));
  assert.deepEqual([dirs(r), r.skipped], [['in10000', 'in20000', 'in30000'], 1]);
});
test('금액 뒤에 붙은 빼기를 읽고, 읽지 못한 금액은 적요가 없어도 알린다', () => {
  assert.deepEqual(['5500-', '5,500-', '-5,500-', '(5500)', '5500-1'].map(money), [-5500, -5500, null, -5500, null]);
  const t = pay => passbook(['거래일자', '입금액', '출금액'], ['2026-06-01', '11000', '0'], ['2026-06-02', '0', pay]);
  assert.deepEqual([t('5500x').rows.length, t('5500x').skipped], [1, 1]); assert.deepEqual(dirs(t('5500-')), ['in11000', 'out5500'], '출금을 빼기로 적은 통장');
});
test('내 번호가 적힌 가맹점은 이름이 둘이어도 우리 가게이고, 뒤에 다른 가맹점이 나오면 하나뿐인 표가 아니다', () => {
  const head = ['매입일자', '가맹점명', '가맹점사업자등록번호', '승인번호', '매입금액'], t = (...nos) => read([['가맹점 매입내역'], head, ...nos.map((no, i) => [`2026-06-0${i + 1}`, i % 2 ? '만든사진관 온라인' : '만든사진관', no, String(i + 1), '11000'])], {my: '1234567890'});
  assert.deepEqual(t('123-45-67890', '123-45-67890').kinds, ['card']); assert.deepEqual(t('123-45-67890', '222-22-22222').kinds, ['biz']);
  const many = last => [['승인내역'], ['승인일자', '가맹점명', '승인번호', '승인금액'], ...Array.from({length: 61}, (_, i) => ['2026-06-01', i < 60 ? '가가게' : last, String(i + 1), '1000'])];
  assert.equal(read(many('가가게')).either, true); assert.deepEqual(read(many('나가게')).kinds, ['biz']);
});
test('합계 칸이 없는 현금영수증도 현금영수증 매출이다', () => {
  const r = read([['현금영수증 매출내역'], ['거래일자', '승인번호', '공급가액', '부가세', '발급수단'], ['2026-06-01', '11', '10000', '1000', '휴대전화']]); assert.deepEqual([r.kind, r.rows[0].g, r.rows[0].vat], ['cash', 11000, 1000]);
});
test('건별과 합계가 섞인 표는 건별만 세고, 합계와 맞지 않으면 말없이 넘어가지 않는다', () => {
  const t = (...rows) => got(read([['카드 매출내역'], ['매출일자', '카드사', '매출금액', '매출건수'], ...rows])), row1 = ['2026-05-12', '신한카드', '11000', '1'];
  for (const [name, rows, want] of [
    ['건수가 다르다', [row1, ['2026-05-13', '합계', '11000', '2']], [[11000], 1, '어긋남']], ['한 건의 총계인지 그날의 매출인지 모른다', [['2026-05-03', '신한카드', '11000', ''], ['2026-05-04', '합계', '11000', '']], [[11000], 1, '어긋남']],
    ['달 합계가 더 많다', [['2026-05', '합계', '110000', '10'], row1], [[11000], 1, '어긋남']], ['그날의 낱낱이 일부다', [row1, ['2026-05-12', '합계', '33000', '3'], ['2026-05-13', '합계', '22000', '2']], [[11000], 2, '어긋남']],
    ['무엇의 합계인지 모른다', [row1, ['2026-05-13', '신한카드', '11000', '1'], ['2026-05-14', '신한카드', '11000', '1'], ['2026-05-14', '합계', '44000', '4']], [[11000, 11000, 11000], 1, '어긋남']],
    ['다 맞는다', [row1, ['2026-05-13', '신한카드', '11000', '1'], ['2026-05-14', '신한카드', '11000', '1'], ['2026-05-31', '합계', '33000', '3']], [[11000, 11000, 11000], 0, '']],
  ]) assert.deepEqual(t(...rows), want, name);
});
test('두 시트의 달 합계는 시트마다 읽고, 건수가 적거나 다르면 같은 매출인지 여쭙는다', () => {
  const sheet = (n, vat, title = '카드 매출내역') => [[title], ['매출년월', '카드사', '매출건수', '매출금액', '부가세'], ['2026-05', '신한카드', n, '110000', vat]], two = (...s) => { const r = readTable(s, {file: 'f'}); return [r.rows.map(x => [x.g, x.vat]), counted(r)]; };
  assert.deepEqual(two(sheet('1', '5000'), sheet('2', '10000')), [[[110000, 5000], [110000, 10000]], [220000, true]]); assert.deepEqual(two(sheet('3', '10000'), sheet('3', '10000', '달별 카드 매출내역'))[1], [220000, true]);
  const t = '<table>' + td('매출년월', '매출건수', '매출금액') + td('2026-05', '1', '11000') + '</table>', title = v => `<table>${td(v)}</table>`;
  const r = readTable(html(title('카드 매출내역') + t + title('현금영수증 매출내역') + t)); assert.deepEqual(r.rows.map(x => [x.kind, x.g]), [['card', 11000], ['cash', 11000]]);
  assert.equal(readTable(html(title('카드 매출내역') + t + title('카드 매출내역') + t)).rows.length, 1);
});
test('가린 계좌번호의 앞부분만으로 같은 계좌라고 보지 않고, 안내 표의 사업자번호가 서로 다르면 넣지 않는다', () => {
  const t = '<table>' + td('거래일시', '적요', '출금액', '입금액') + td('2026-07-01 09:00', '박가상', '0', '5000') + '</table>', info = (...v) => `<table>${td(...v)}</table>`;
  const r = readTable(html(info('계좌번호', '123-456-789***01') + t + info('계좌번호', '123-456-789***02') + t)); assert.deepEqual(r.rows.map(x => x.acct), ['123456789***01', '123456789***02']);
  const sales = '<table>' + td('승인일자', '카드사', '승인번호', '매출금액') + td('2026-07-01', '신한카드', '1', '5000') + '</table>';
  assert.equal(readTable(html(info('사업자등록번호', '123-45-67890') + info('사업자등록번호', '222-33-44444') + sales)).code, 'OTHER'); assert.equal(readTable(html(info('사업자등록번호', '123-45-67890') + info('상호', '만든사진관') + sales)).owner.no, '1234567890');
});
test('승인번호나 시각이 있는 건별 자료는 여러 달의 1일에만 있어도 달 합계가 아니다', () => {
  const r = cards(['승인일자', '승인시간', '승인번호', '카드사', '승인건수', '승인금액'], ['2026-05-01', '10:00', '1', '신한카드', '1', '1000'], ['2026-05-01', '11:00', '2', '신한카드', '1', '2000'], ['2026-06-01', '10:00', '3', '신한카드', '1', '3000']);
  assert.deepEqual(r.rows.map(x => [x.ap, x.g, !!x.month]), [['1', 1000, false], ['2', 2000, false], ['3', 3000, false]]);
});
test('아래로 합친 금액은 품목이 여럿이어도 한 번만 세고, 승인번호가 따로면 다른 거래다', () => {
  const two = (...v) => v.map(x => `<td rowspan="2">${x}</td>`).join(''), one = (...v) => v.map(x => `<td>${x}</td>`).join(''), doc = rows => readTable(html('<table><tr><td>사업용 카드 사용내역</td></tr>' + rows.map(r => `<tr>${r}</tr>`).join('') + '</table>')), head = one('사용일자', '승인번호', '가맹점명', '승인금액', '부가세', '품목명');
  const r = doc([head, two('2026-07-01', '11', '만든상회', '11000', '1000') + one('종이'), one('연필')]); assert.deepEqual([r.rows.map(x => [x.g, x.vat]), r.skipped], [[[11000, 1000]], 0]);
  const apart = doc([one('사용일자', '승인번호', '가맹점명', '승인금액', '부가세'), one('2026-07-01', '11') + two('만든상회', '11000', '1000'), one('2026-07-01', '12')]); assert.equal(apart.rows.length, 2);
  const lost = doc([one('사용일자', '가맹점명', '승인금액', '부가세', '카드번호'), one('2026-07-01') + two('만든상회', '11000', '1000') + one('1111'), one('2026-07-02', '1111')]); assert.deepEqual([lost.rows.length, lost.skipped], [1, 1]);
});
test('줄바꿈 없이 끊긴 마지막 줄은 거래로 적지 않고, 합친 칸을 펼친 글이 너무 크면 거절한다', () => {
  const csv = end => readTable(readSheets(Buffer.from('승인일자,매출금액,승인번호,카드사\n2026-06-28,11000,1,신한카드\n2026-06-29,11000,2,신한카드\n' + end))); assert.deepEqual([csv('2026-06-30,11').rows.length, csv('2026-06-30,11').skipped], [2, 1]); assert.equal(csv('2026-06-30,11000,3,신한카드').rows.length, 3);
  const cell = (v, more = '') => `<Cell${more}><Data ss:Type="String">${v}</Data></Cell>`, big = `<?xml version="1.0"?><Workbook xmlns="urn:x" xmlns:ss="urn:y"><Worksheet ss:Name="a"><Table><Row>${cell('가'.repeat(2000), ' ss:MergeDown="21000"')}${cell('a')}</Row>${`<Row>${cell('1')}</Row>`.repeat(21000)}</Table></Worksheet></Workbook>`;
  assert.throws(() => readSheets(Buffer.from(big)), {code: 'LIMIT'});
});
test('비고나 적요에 「합계」라고 적힌 거래는 빼지 않고, 합계인지 모르는 줄은 말없이 빼지 않는다', () => {
  const io = read([['매출 전자세금계산서 목록'], ['작성일자', '승인번호', '공급자등록번호', '상호', '공급받는자등록번호', '상호', '공급가액', '세액', '비고'], ['2026-07-05', '20260705-41000000-aaaa0001', F.ME, '만든사진관', '222-33-44444', '가나상사', '100000', '10000', ''], ['2026-07-31', '20260731-41000000-aaaa0002', F.ME, '만든사진관', '222-33-44444', '가나상사', '300000', '30000', '월계']], {my: '1234567890'});
  assert.deepEqual([io.rows.map(r => r.g), io.skipped], [[110000, 330000], 0]);
  const b = (head, ...rows) => { const r = read([['계좌번호', '111-222-333444'], head, ...rows]); return [r.rows.map(x => x.dir + x.g), r.skipped]; }, two = ['거래일시', '적요', '출금액', '입금액', '거래후잔액'];
  assert.deepEqual(b(two, ['2026-07-01 10:00', '만든상회', '', '5,000', '105,000'], ['2026-07-02 10:00', '합계', '', '30,000', '135,000']), [['in5000', 'in30000'], 0], '잔액이 그만큼 늘었으면 들어온 돈이다');
  assert.deepEqual(b(['거래일시', '구분', '적요', '거래금액', '거래후잔액'], ['2026-07-01 10:00', '입금', '만든상회', '5,000', '105,000'], ['2026-07-02 10:00', '입금', '계', '30,000', '135,000']), [['in5000', 'in30000'], 0]);
  assert.deepEqual(b(two, ['2026-07-01 10:00', '만든상회', '', '5,000', ''], ['2026-07-02 10:00', '가나상사', '', '7,000', ''], ['2026-07-31 10:00', '합계', '', '12,000', '']), [['in5000', 'in7000'], 1], '시각까지 적힌 줄이 두 건과 금액만 같으면 알린다');
  assert.deepEqual(b(two, ['2026-07-01 10:00', '만든상회', '', '5,000', ''], ['2026-07-02 10:00', '가나상사', '', '7,000', ''], ['2026-07-03 10:00', '다라상사', '', '1,000', ''], ['2026-07-31 10:00', '합계', '', '13,000', '']), [['in5000', 'in7000', 'in1000'], 0], '나머지를 다 더한 줄은 합계다');
  assert.deepEqual(b(['거래일자', '적요', '출금액', '입금액', '거래후잔액'], ['2026-07-01', '만든상회', '', '5,000', ''], ['2026-07-02', '가나상사', '', '7,000', ''], ['2026-07-31', '합계', '', '12,000', '']), [['in5000', 'in7000'], 0]);
  assert.deepEqual(b(two, ['2026-07-01 10:00', '만든상회', '', '5,000', ''], ['2026-07-02 10:00', '합계', '', '30,000', '']), [['in5000'], 1], '무엇의 합계인지 모르면 알린다');
});
test('줄 끝에 쉼표를 더 적는 파일에서도 갈라진 금액을 도로 붙이고, 어느 쪽인지 모르면 넣지 않고 알린다', () => {
  const t = (...rows) => { const r = readTable(readSheets(Buffer.from(['거래일자,승인금액,카드사,비고', ...rows].join('\n'))), {name: '카드 매출'}); return r.ok ? [r.rows.map(x => [x.g, x.card]), r.skipped] : r.code; };
  assert.deepEqual(t('2026-05-01,900,신한카드,,', '2026-05-02,55,000,신한카드,,', '2026-05-03,11,000,,,', '2026-05-04,1,234,000,삼성카드,비고,'), [[[900, '신한카드'], [55000, '신한카드'], [11000, ''], [1234000, '삼성카드']], 0]);
  assert.deepEqual(t('2026-05-01,900,신한카드,', '2026-05-02,800,신한카드,,', '2026-05-03,11,000,,'), [[[900, '신한카드'], [800, '신한카드']], 1], '쉼표를 더 적은 줄과 아닌 줄이 섞이면 알 수 없다');
});
test('시트가 매장별로 나뉜 파일은 매장 이름이 없으면 한 번 여쭙고, 정하시기 전에는 둘 다 센다', () => {
  const t = (...rows) => [['월별 카드 매출'], ['매출년월', '매출액', '카드사'], ...rows.map(r => [...r, ''])], g = (...s) => { const r = readTable(s, {file: 'f'}); return [r.rows.map(x => [x.month, x.g]), counted(r)]; };
  assert.deepEqual(g(t(['2026-05', '500000'], ['2026-06', '300000']), t(['2026-05', '500000'], ['2026-06', '200000'])), [[['2026-05', 500000], ['2026-06', 300000], ['2026-05', 500000], ['2026-06', 200000]], [1500000, true]]);
});
test('승인번호 칸의 「-」와 「없음」, 0뿐인 것은 번호가 아니다', () => {
  for (const no of ['-', '없음', '00000000']) {
    const sheet = (d, g) => [['매출 세금계산서 목록'], ['작성일자', '승인번호', '공급자등록번호', '공급받는자등록번호', '상호', '공급가액', '세액', '합계금액'], [d, no, F.ME, '2223344444', '가나상사', String(g), String(g / 10), String(g * 1.1)]], r = readTable([sheet('2026-01-15', 1000000), sheet('2026-02-20', 3000000)], {my: '1234567890'}); assert.deepEqual([r.rows.map(x => x.g), r.skipped], [[1100000, 3300000], 0], no);
    const c = read([['카드 매출 승인내역'], ['거래일자', '거래시간', '카드사', '승인번호', '승인금액'], ['2026-07-02', '10:00', '신한카드', no, '11000'], ['2026-07-02', '15:00', '신한카드', no, '11000']]); assert.equal(new Set(c.rows.map(x => x.id)).size, 2, no);
  }
});
test('면세분이 과세 공급가액보다 크면 공급가액에 들어 있을 수 없으니 더한다', () => {
  const t = (...c) => { const r = read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '공급가액', '부가세', '면세금액'], ['2026-07-02', '신한카드', '1', ...c]]).rows[0]; return [r.g, r.vat]; };
  assert.deepEqual([t('10000', '1000', '20000'), t('30000', '1000', '20000'), t('-10000', '-1000', '-20000')], [[31000, 1000], [31000, 1000], [-31000, -1000]]);
});
test('은행과 카드사의 요약 표에 잔액과 합계, 가맹점번호가 함께 있어도 사업자번호와 계좌를 읽는다', () => {
  const deal = [['거래일시', '적요', '출금액', '입금액', '거래후잔액'], ['2026-07-01 10:00', '만든상회', '', '5,000', '105,000']], r = readTable([[['사업자등록번호', F.ME, '계좌번호', '111-222-333444'], ['출금가능잔액', '105,000', '관리점', '서울점'], ['입금합계', '5,000', '총출금액', '0'], ['입금건수', '1', '가맹점번호', '00123456']], deal]);
  assert.deepEqual([r.owner.no, r.part], ['1234567890', false]); assert.notEqual(r.rows[0].id, readTable([deal]).rows[0].id, '계좌까지 알아야 다른 통장과 가른다');
});
test('날마다의 합계 아래에 같은 날짜로 적힌 총계는 더하지 않는다', () => {
  const t = (title, ...rows) => read([[title], [/월별/.test(title) ? '매출년월' : '거래일자', '카드사', '매출액'], ...rows]).rows.map(r => r.g);
  assert.deepEqual(t('일별 카드 매출', ['2026-05-01', '일계', '11000'], ['2026-05-02', '일계', '22000'], ['2026-05-02', '총계', '33000']), [11000, 22000]);
  assert.deepEqual(t('일별 카드 매출', ['2026-05-01', '일계', '11000'], ['2026-05-01', '합계', '11000']), [11000]);
  assert.deepEqual(t('월별 카드 매출', ['2026-05', '월계', '11000'], ['2026-06', '월계', '22000'], ['2026-06', '총계', '33000']), [11000, 22000]);
});
test('「현금영수증 발급내역」에 가게가 여럿이면 판 것인지 산 것인지 여쭙는다', () => {
  const t = title => read([[title], ['거래일자', '가맹점명', '승인번호', '합계금액'], ['2026-07-02', '만든사진관 본점', '1001', '11000'], ['2026-07-03', '만든사진관 별관', '1002', '22000']]); assert.equal(t('현금영수증 발급내역').either, true); assert.equal(t('현금영수증 지출증빙 발급내역').rows[0].kind, 'biz'); assert.equal(t('현금영수증 사용내역').rows[0].kind, 'biz');
});
test('두 매장의 같은 달 매출은 금액이 같아도 모두 센다', () => {
  const t = (no, more = []) => [['월별 카드 매출'], ['가맹점번호', '매출년월', '카드사', '매출액'], [no, '2026-05', '신한카드', '500000'], ...more], g = (...s) => { const r = readTable(s); assert.equal(r.ok, true, JSON.stringify(r)); return r.rows.reduce((n, x) => n + x.g, 0); };
  assert.equal(g(t('1001'), t('1002')), 1000000); assert.equal(g(t('1001'), t('1001')), 500000, '같은 매장이면 같은 자료다');
  const one = read([['월별 카드 매출'], ['가맹점번호', '매출년월', '카드사', '매출액'], ['1001', '2026-05', '신한카드', '500000'], ['1002', '2026-05', '신한카드', '500000']]); assert.equal(one.rows.reduce((n, x) => n + x.g, 0), 1000000);
});
test('승인과 취소, 뺀 금액이 함께 적힌 달 합계는 뺀 금액을 매출로 센다', () => {
  const t = (net, vat) => read([['월별 카드 매출'], ['매출년월', '카드사', '승인금액', '취소금액', '매출금액', '부가세'], ['2026-05', '신한카드', '1,100,000', '110,000', net, vat]]).rows.map(r => [r.g, r.vat]); assert.deepEqual(t('990,000', '90,000'), [[990000, 90000]]); assert.deepEqual(t('990,000', '100,000'), [[990000, 90000]], '세액이 취소 전 금액의 것이면 함께 줄인다');
});
test('승인되지 않은 결제는 어느 칸에 적혀 있어도 넣지 않고 알린다', () => {
  const t = (head, ...v) => { const r = read([['카드 매출 승인내역'], ['거래일자', '거래시간', '카드사', '승인번호', '승인금액', head], ...v.map((x, i) => ['2026-07-02', `1${i}:00`, '신한카드', String(100 + i), '11000', x])]); return [r.rows.length, r.skipped]; };
  assert.deepEqual(t('응답결과', '정상', '승인거절'), [1, 1]); assert.deepEqual(t('매입상태', '매입완료', '승인불가'), [1, 1]); assert.deepEqual(t('매입상태', '매입완료', '매입거절'), [2, 0], '매입만 거절된 것은 승인은 난 결제다');
});
test('한 줄뿐인 파일의 금액이 쉼표에서 갈라진 것인지 모르면 붙이지 않고 알린다', () => {
  const t = (...rows) => { const r = readTable(readSheets(Buffer.from(['거래일자,승인금액,카드사,비고', ...rows].join('\n'))), {name: '카드 매출'}); return r.ok ? [r.rows.map(x => x.g), r.skipped] : r.code; };
  assert.deepEqual(t('2026-05-01,55,000,신한카드,'), [[55000], 0], '000은 저 혼자 설 수 없는 조각이다'); assert.equal(t('2026-05-01,55,120,,'), 'UNKNOWN', '어느 칸이 금액인지 여쭌다');
});
test('안내 줄이 위에 있어도 끊긴 마지막 줄을 알아본다', () => {
  const t = last => { const r = readTable(readSheets(Buffer.from(['카드 매출 승인내역', '조회기간 2026-05', '거래일자,승인번호,승인금액,카드사', '2026-05-01,1,11000,신한카드', last].join('\n'))), {name: '카드 매출'}); return [r.rows.map(x => x.g), r.skipped]; };
  assert.deepEqual(t('2026-05-02,2,22'), [[11000], 1]); assert.deepEqual(t('2026-05-02,2,22000,신한카드'), [[11000, 22000], 0]);
});
/* ── 12-22 다시 지은 판의 검수에서 고친 것 ── */
const SOLD = ['거래일자', '카드사', '승인번호', '승인금액', '취소금액', '매출금액'], sales = (head, ...rows) => { const r = read([['카드 매출내역'], head, ...rows]); return r.ok ? [r.rows.map(x => x.g), r.skipped] : r.code; };
test('취소금액과 남은 금액이 함께 적힌 줄은 「부분취소」라고 적혀 있어도 남은 매출이다', () => {
  assert.deepEqual(sales([...SOLD, '승인상태'], ['2026-05-02', '신한카드', '12345678', '110000', '22000', '88000', '부분취소']), [[88000], 0]);
  assert.deepEqual(sales([...SOLD, '승인상태'], ['2026-05-02', '신한카드', '12345678', '110000', '0', '110000', '승인'], ['2026-05-03', '신한카드', '12345678', '110000', '22000', '88000', '부분취소']), [[110000, -22000], 0], '처음 승인이 따로 있으면 물린 만큼만 뺀다');
});
test('승인번호가 같아도 카드사가 다르거나 물린 돈보다 적으면 그 매출의 취소가 아니다', () => {
  assert.deepEqual(sales(SOLD, ['2026-05-02', '신한카드', '12345678', '22000', '0', '22000'], ['2026-05-03', '국민카드', '12345678', '55000', '11000', '44000']), [[22000, 44000], 0]);
  assert.deepEqual(sales(SOLD, ['2026-05-02', '신한카드', '12345678', '5000', '0', '5000'], ['2026-05-03', '신한카드', '12345678', '55000', '11000', '44000']), [[5000, 44000], 0]);
});
test('달 합계의 승인금액 옆에 취소금액이 있으면 한 번만 뺀다', () => {
  assert.deepEqual(sales(['승인년월', '카드사', '승인금액', '취소금액'], ['2026-05', '신한카드', '110000', '22000']), [[88000], 0]);
  assert.deepEqual(sales(['승인년월', '카드사', '승인금액', '취소금액', '매출금액'], ['2026-05', '신한카드', '110000', '22000', '88000']), [[88000], 0]);
});
test('취소하려다 못 한 줄은 빼지도 더하지도 않고 알린다', () => {
  const head = ['거래일자', '카드사', '승인번호', '승인금액', '승인구분', '처리상태'], first = ['2026-05-02', '신한카드', '12345678', '55000', '승인', '정상'], next = (...v) => ['2026-05-03', '신한카드', '12345678', '55000', ...v];
  assert.deepEqual(sales(head, first, next('취소', '취소실패')), [[55000], 1]); assert.deepEqual(sales(head, first, next('취소', '정상')), [[55000, -55000], 0]);
});
test('시트 이름에만 매장이 적힌 똑같은 표는 매장마다 세고, 그대로 베낀 시트는 한 번만 센다', () => {
  const t = [['매출년월', '카드사', '매출건수', '매출액'], ['2026-05', '신한카드', '1', '11000']], n = names => { const r = readTable(readSheets(F.xls([t, t], {names}))); return r.rows.map(x => x.g); };
  assert.deepEqual(n(['강남점', '서초점']), [11000, 11000]); assert.deepEqual(n(['강남점', '강남점 (2)']), [11000]); assert.deepEqual(n([]), [11000]); assert.deepEqual(n(['전체', '강남점']), [11000], '한쪽이 매장 이름이 아니면 다른 매장이라고 보지 않는다');
});
test('가린 자리가 X인 계좌번호도 계좌번호로 알아본다', () => {
  const t = no => read([['거래내역조회'], ['계좌번호 ' + no], ['거래일시', '적요', '내용', '출금액', '입금액', '거래후잔액'], ['2026-05-02 10:00:00', '입금', '김가상', '', '11000', '11000']]).rows[0].acct;
  assert.equal(t('123-456-78XX01'), '12345678XX01'); assert.notEqual(t('123-456-78XX01'), t('123-456-78XX02'));
});
test('2003 엑셀 표의 꺾쇠가 든 이름을 지우지 않는다', () => {
  const x = v => `<Row>${v.map(c => `<Cell><Data ss:Type="String">${c}</Data></Cell>`).join('')}</Row>`, [rows] = readSheets(Buffer.from(`<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="a"><Table>${x(['거래일자', '거래내용'])}${x(['2026-05-02', '&lt;김가상&gt;'])}${x(['2026-05-03', '<B>이가상</B>'])}</Table></Worksheet></Workbook>`));
  assert.deepEqual(rows.slice(1).map(r => r[1]), ['<김가상>', '이가상']);
});
test('거래가 한 줄뿐인 파일도 그 줄이 끊겼는지 본다', () => {
  const t = last => readTable(readSheets(Buffer.from('거래일자,적요,입금액,출금액,잔액\r\n' + last))); assert.equal(t('2026-05-01,김가상,11').ok, false); assert.deepEqual(t('2026-05-01,김가상,11000,,11000').rows.map(r => r.g), [11000]);
});
test('상호와 종목에 든 「판매」와 「매입」을 무슨 자료인지 말하는 제목으로 읽지 않는다', () => {
  const spent = who => read([['카드 승인내역'], who, ['승인일자', '카드번호', '가맹점명', '승인번호', '승인금액'], ['2026-05-02', '1234-****', '만든문구', '12345678', '11000'], ['2026-05-03', '1234-****', '만든식당', '12345679', '22000']], {name: '법인카드이용내역.xls'}).kind;
  assert.equal(spent(['종목', '통신판매업']), 'biz'); assert.equal(spent(['상호: 만든판매 종목: 통신판매업']), 'biz'); assert.equal(spent(['종목', '한식']), 'biz');
  assert.equal(read([['카드 승인내역'], ['상호', '중고차매입', '대표자', '김가상'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-05-02', '신한카드', '12345678', '11000']], {name: '카드매출내역.xls'}).kind, 'card');
});
test('순매출액과 실매출액이 적힌 표는 취소와 할인을 뺀 금액을 매출로 센다', () => {
  const t = (head, ...rows) => { const r = read([['카드 매출'], head, ...rows]); return [r.rows.map(x => x.g), r.skipped]; };
  assert.deepEqual(t(['매출년월', '매출건수', '매출액', '취소금액', '실매출액'], ['2026-05', '100', '10000000', '2000000', '8000000']), [[8000000], 0]);
  assert.deepEqual(t(['거래일자', '카드사', '승인번호', '승인금액', '취소금액', '순매출액'], ['2026-05-02', '신한카드', '12345678', '110000', '22000', '88000']), [[88000], 0]);
  assert.deepEqual(t(['매출일자', '매출건수', '총매출액', '할인액', '실매출액'], ['2026-05-02', '10', '110000', '10000', '100000']), [[100000], 0]);
  assert.deepEqual(t(['매출년월', '승인건수', '승인금액', '승인취소금액', '순매출액'], ['2026-05', '100', '10000000', '2000000', '7272727']), [[8000000], 0], '순매출액이 부가세를 뺀 금액이면 승인금액에서 취소를 뺀다');
});
test('나머지를 다 더한 시트인지는 달마다 금액과 건수로 가린다', () => {
  const sheet = (title, ...rows) => Object.assign([['카드 매출 월별'], ['매출년월', '건수', '매출금액'], ...rows.map(r => r.map(String))], {title}), sums = (...sheets) => counted(readTable(sheets, {file: 'f'}));
  const a = [['2026-05', 10, 1000000], ['2026-06', 20, 2000000]], b = [['2026-05', 20, 2000000], ['2026-06', 21, 2100000]];
  for (const l of [[sheet('A', ...a), sheet('합계', ['2026-05', 30, 3000000], ['2026-06', 41, 4100000]), sheet('B', ...b)], [sheet('합계', ['2026-05', 30, 3000000], ['2026-06', 41, 4100000]), sheet('A', ...a), sheet('B', ...b)]]) assert.deepEqual([sums(...l), asked(readTable(l, {file: 'f'}))], [[14200000, true], [14200000, 7100000]]);
  assert.deepEqual(asked(readTable([sheet('합계', ['2026-05', 30, 3000000], ['2026-06', 20, 2000000], ['2026-07', 5, 500000]), sheet('A', ...a), sheet('B', b[0])], {file: 'f'})), [10500000, 5500000], '매장 하나만 판 달도 두 번 더하지 않는다');
  assert.deepEqual(read([['카드 매출'], ['매출년월', '건수', '매출금액'], ['2026-05', '10', '1000000'], ['2026-05', '', '500000']]).rows.map(r => [r.g, r.count]), [[1500000, undefined]], '한쪽만 건수를 적었으면 모두 몇 건인지 모른다');
});
test('못 알아본 시트가 여럿이면 거래가 든 시트를 여쭙고, 「계」로 끝나는 거래처를 합계 줄로 보지 않는다', () => {
  const cards = [['카드 매출내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-05-02', '신한카드', '12345678', '110000']], none = [['정산 양식'], ['거래일자', '적요', '금액']], money1 = [['받을 돈'], ['거래일자', '적요', '금액'], ['2026-05-02', '가', '1000'], ['2026-05-03', '나', '2000']];
  const r = readTable([cards, none, money1]); assert.deepEqual([r.ask.sample.length, r.skipped], [2, 2]); assert.equal(readTable([none, money1]).sample.length, 2);
  const t = (...rows) => read([['카드 매출내역'], ['거래일자', '고객명', '카드사', '승인금액'], ['2026-05-02', '가', '신한', '11000'], ...rows]).skipped;
  assert.equal(t(['5/1', '푸른세무회계', '', '110000'], ['', '대한기계', '', '50000']), 2); assert.equal(t(['', '합계', '', '171000'], ['', '합 계', '', '171000'], ['5월 계', '', '', '171000'], ['합', '계', '', '171000']), 0);
});
/* 2026-12-23에 새로 지킨 것. sheets: 시트 이름이 붙은 달 합계 */
const sheet1 = (title, ...rows) => Object.assign([['월별 카드매출'], ['매출년월', '카드사', '매출건수', '매출금액'], ...rows], {title}), total = r => (r.ok ? [r.rows.reduce((n, x) => n + x.g, 0), r.skipped] : r.code);
test('취소한 금액이 더 큰 달은 적힌 순매출과 맞을 때 음수로 받고, 아직 물리지 않은 취소는 빼지 않는다', () => {
  assert.deepEqual(read([['월별 카드매출'], ['승인년월', '카드사', '승인금액', '취소금액', '매출금액'], ['2026-06', '신한카드', '33000', '11000', '22000'], ['2026-07', '신한카드', '11000', '22000', '-11000'], ['2026-08', '신한카드', '11000', '11000', '0']]).rows.map(r => r.g).filter(Boolean), [22000, -11000]);
  for (const state of ['취소대기', '취소요청', '취소접수', '취소진행중']) assert.deepEqual(total(read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '거래구분', '처리상태'], ['2026-05-02', '신한카드', '12345671', '11000', '승인', '완료'], ['2026-05-03', '신한카드', '12345671', '11000', '취소', state]])), [11000, 1], state);
});
test('매장 이름이 적힌 시트는 묻지 않고 따로 세고, 매장을 모두 더한 전체 시트는 여쭈어 한 번만 센다', () => {
  const m = (g, n) => ['2026-05', '신한카드', String(n), String(g)], see = (...l) => counted(readTable(l, {file: 'f'})), shops = [sheet1('강남점', m(11000, 1)), sheet1('서초점', m(22000, 2))];
  assert.deepEqual(see(sheet1('본점', m(11000, 1)), sheet1('강남2점', m(11000, 1))), [22000, false]);
  for (const l of [[...shops, sheet1('전체', m(33000, 3))], [sheet1('월별', m(33000, 3)), ...shops]]) assert.deepEqual([see(...l), asked(readTable(l, {file: 'f'}))], [[66000, true], [66000, 33000]]);
  assert.deepEqual(see(...shops, sheet1('온라인', m(33000, 9))), [66000, true], '금액이 우연히 같아도 건수가 다르면 여쭙는다');
});
test('매장 칸의 「전체」는 매장이 함께 적혀 있을 때만 합계고, 건별이 없는 매장의 일계는 알리고 여쭙는다', () => {
  const t = (...rows) => total(read([['월별 카드매출'], ['매출년월', '매장명', '카드사', '매출건수', '매출금액'], ...rows]))[0], m = (store, g, card = '신한카드') => ['2026-05', store, card, '2', String(g)];
  assert.equal(t(m('강남점', 11000), m('서초점', 22000), m('전체', 33000)), 33000); assert.equal(t(m('전체', 11000), m('전체', 44000, '삼성카드')), 55000);
  assert.deepEqual(got(read([['카드 매출'], ['거래일자', '매장명', '카드사', '승인번호', '구분', '매출건수', '매출금액'], ['2026-05-15', '강남점', '신한카드', '12345671', '승인', '1', '11000'], ['2026-05-15', '서초점', '신한카드', '', '일계', '1', '11000'], ['2026-05-15', '강남점', '신한카드', '', '일계', '1', '11000']])), [[11000], 1, '어긋남']);
});
test('카드 칸에 신용이나 체크만 적혀 있으면 제목의 카드사로 읽는다', () => {
  const t = (title, sort) => [[title], ['매출년월', '카드구분', '매출건수', '매출금액'], ['2026-05', sort, '1', '11000']];
  assert.deepEqual(readTable([t('신한카드 매출내역', '신용'), t('삼성카드 매출내역', '체크카드')]).rows.map(r => [r.card, r.g]), [['신한카드', 11000], ['삼성카드', 11000]]); assert.equal(read(t('신한카드 매출내역', '현대카드')).rows[0].card, '현대카드');
});
test('사업용 카드로 산 것의 면세금액도 읽어, 빼 줄 세액을 부풀리지 않는다', () => {
  const t = (g, vat, free, more = {}) => { const r = readTable([[['사업용 신용카드 사용내역'], ['거래일자', '가맹점명', '가맹점사업자번호', '승인번호', '공급가액', '부가세', '면세금액', '공제여부'], ['2026-05-03', '만든상사', '111-22-33333', '12345671', g, vat, free, '공제']]], {name: '사업용카드 사용내역.xls'}).rows[0]; return [r.g, r.vat]; };
  assert.deepEqual([t('10000', '1000', '5000'), t('0', '0', '5000'), t('10000', '1000', '')], [[16000, 1000], [5000, 0], [11000, 1000]]);
  const all = readTable([[['사업용 신용카드 사용내역'], ['거래일자', '가맹점명', '승인번호', '이용금액', '면세금액'], ['2026-05-03', '만든상사', '12345671', '16000', '5000']]], {name: '사업용카드 사용내역.xls'}).rows[0]; assert.deepEqual([all.g, all.vat], [16000, 1000]);
});
test('웹 문서로 된 엑셀(XML)의 시트 이름도 읽는다', () => {
  const s = n => `<Worksheet ss:Name="${n}"><Table><Row><Cell><Data ss:Type="String">거래일자</Data></Cell><Cell><Data ss:Type="String">금액</Data></Cell></Row></Table></Worksheet>`;
  assert.deepEqual(html(`<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${s('강남점')}${s('서초 &amp; 점')}</Workbook>`).map(x => x.title), ['강남점', '서초 & 점']);
});
test('취소가 승인보다 많은 하루와 승인금액에서 취소금액을 뺀 달을 그대로 받는다', () => {
  const t = (title, head, ...rows) => total(read([[title], head, ...rows])), day = ['승인일자', '승인건수', '승인금액', '취소금액', '실매출액'], month = head => ['승인년월', '승인건수', head, '취소금액'];
  assert.deepEqual(t('일별 카드매출', day, ['2026-06-02', '1', '100000', '300000', '-200000']), [-200000, 0]); assert.deepEqual(t('일별 카드매출', day, ['2026-06-02', '0', '0', '300000', '-300000']), [-300000, 0]);
  assert.deepEqual([t('월별 카드매출', month('총매출액'), ['2026-06', '5', '500000', '300000']), t('월별 카드매출', month('승인금액'), ['2026-06', '5', '100000', '300000'])], [[200000, 0], [-200000, 0]]);
  // 승인번호나 시각이 있는 줄은 하루의 합계가 아니라 거래 한 건이다
  assert.deepEqual(t('카드 매출 승인내역', ['승인일자', '승인번호', '승인금액', '취소금액', '실매출액'], ['2026-06-01', '12345670', '50000', '0', '50000'], ['2026-06-02', '12345678', '100000', '300000', '-200000']), [50000, 1]);
});
test('현금영수증은 제목의 판매와 매입으로 가르고, 말이 섞였거나 거래처가 비어 있으면 여쭙는다', () => {
  const H = ['거래일자', '거래처', '승인번호', '공급가액', '부가세', '합계금액'], line = (day, shop) => ['2026-05-0' + day, shop, 'A' + day, '10000', '1000', '11000'], t = (title, ...shops) => { const r = read([[title], H, ...shops.map((s, i) => line(i + 1, s))]); return r.ok ? r.rows.map(x => x.kind).join() : r.either ? '여쭘' : r.code; };
  assert.deepEqual([t('현금영수증 판매내역', ''), t('현금영수증 판매내역', '가상갑', '가상을'), t('현금영수증 매출내역', '가상갑', '가상을')], ['cash', 'cash,cash', 'cash,cash']);
  assert.deepEqual([t('현금영수증 매입내역', '가상갑'), t('현금영수증 승인내역', '가상갑', '가상을')], ['biz', 'biz,biz']);
  assert.deepEqual([t('현금영수증 승인내역', ''), t('매출·매입 지출증빙 현금영수증', '가상갑', '가상을')], ['여쭘', '여쭘']);
});
test('월계와 누계, 총계를 한 달의 매출에 더하지 않고, 맞지 않는 것은 알리고 여쭙는다', () => {
  const m = (...rows) => total(read([['월별 카드매출'], ['매출년월', '구분', '매출건수', '매출금액'], ...rows])), d = (...rows) => got(read([['일별 카드매출'], ['매출일자', '구분', '매출건수', '매출금액'], ['2026-06-20', '일계', '10', '1000000'], ['2026-06-30', '일계', '5', '500000'], ...rows]));
  assert.deepEqual(m(['2026-05', '월계', '10', '1000000'], ['2026-05', '누계', '10', '1000000'], ['2026-06', '월계', '20', '2000000'], ['2026-06', '누계', '30', '3000000']), [3000000, 0]);
  for (const [name, rows, lost] of [['월계가 더 많다', [['2026-06-30', '월계', '20', '2000000'], ['2026-06-30', '누계', '30', '3000000']], 2], ['맞는 총계', [['2026-06-30', '총계', '15', '1500000']], 0], ['맞지 않는 총계', [['2026-06-30', '총계', '15', '1700000']], 1]]) assert.deepEqual(d(...rows), [[1000000, 500000], lost, '어긋남'], name);
});
test('한 칸에 적힌 사업자 정보는 앞에 붙은 표시와 띄어 적은 이름까지 읽는다', () => {
  const t = s => { const o = readTable([[[s], ['매출년월', '카드사', '매출건수', '매출금액'], ['2026-05', '신한카드', '1', '11000']]], {name: '월별 카드매출.csv'}).owner; return [o.no, o.name, o.boss]; };
  for (const s of ['[조회조건] 사업자번호: 123-45-67890', '■ 사업자등록번호: 123-45-67890', '※사업자번호：123-45-67890', '[조회조건]사업자번호: 123-45-67890']) assert.deepEqual(t(s), ['1234567890', '', ''], s);
  assert.deepEqual(t('상호: 솔리오 대표자 명: 홍길동 사업자등록번호: 123-45-67890'), ['1234567890', '솔리오', '홍길동']); assert.deepEqual(t('상호: 만든회사 비고: 09:00 대표자: 김가상'), ['', '만든회사', '김가상']);
});
/* 검수에서 재현된 것 (2026-12-23 밤) */
const daily = (...rows) => got(read([['일별 카드매출'], ['매출일자', '구분', '매출건수', '매출금액'], ...rows]));
test('다른 달을 더한 것과 금액이 같은 월계도, 그달에 낱낱이 없으면 그달의 매출로 센다', () => {
  assert.deepEqual(daily(['2026-01-05', '', '1', '11000'], ['2026-01-06', '', '1', '22000'], ['2026-01-07', '', '1', '33000'], ['2026-02', '월계', '3', '66000']), [[11000, 22000, 33000, 66000], 0, '어긋남']);
  assert.deepEqual(daily(['2026-01-05', '', '1', '11000'], ['2026-01-06', '', '1', '22000'], ['2026-01-07', '', '1', '33000'], ['2026-01-09', '일계', '3', '66000']), [[11000, 22000, 33000, 66000], 0, '어긋남']);
  // 제 달의 줄과 맞는 월계는 다시 세지 않는다
  assert.deepEqual(daily(['2026-01-05', '', '1', '11000'], ['2026-01-06', '', '1', '22000'], ['2026-01-07', '', '1', '33000'], ['2026-01', '월계', '3', '66000']), [[11000, 22000, 33000], 0, '']);
});
test('확인 전 파일의 달 합계에서 취소가 승인 금액을 미리 깎지 않는다', () => {
  const r = read([['점포 매출'], ['매출년월', '카드사', '거래구분', '매출금액'], ['2026-05', '신한카드', '승인', '110000'], ['2026-05', '신한카드', '취소', '110000']]);
  assert.deepEqual(got(r), [[110000, -110000], 0, '모르는 꼴']); const sum = rs => D.vatOf(D.build({raws: rs}), D.periodOf('2026-05-19', 'normal')).outG;
  assert.deepEqual([sum(r.rows.map(x => ({...x, doubt: true}))), sum(r.rows)], [110000, 0], '확인하신 뒤에 취소를 뺀다');
});
test('취소를 빼기 전의 금액과만 맞은 합계는 취소 줄까지 맞다고 보지 않는다', () => {
  const t = (...foot) => got(read([['단말기 매출'], ['매출일', '승인번호', '카드종류', '결제금액', '취소금액'], ['2026-08-04', '40000001', '신한카드', '110000', ''], ['2026-08-05', '40000002', '신한카드', '220000', ''], ['2026-08-06', '40000003', '신한카드', '-50000', ''], ['2026-08-07', '40000004', '신한카드', '30000', ''], ['합계', '', '', ...foot]]))[2];
  assert.deepEqual([t('360000', ''), t('310000', ''), t('360000', '50000'), t('360000', '20000')], ['모르는 꼴', '', '', '어긋남']);
});
test('0원이라고 적힌 합계도 읽은 금액과 견준다', () => {
  const t = (...rows) => got(cards(['거래일자', '카드사', '승인번호', '승인금액', '거래구분'], ...rows));
  assert.deepEqual(t(['2026-08-04', '신한카드', '40000001', '11000', '취소'], ['합계', '', '', '0', '']), [[-11000], 0, '어긋남']);
  assert.deepEqual(t(['2026-08-04', '신한카드', '40000001', '11000', '승인'], ['2026-08-04', '신한카드', '40000002', '11000', '취소'], ['합계', '', '', '0', '']), [[11000, -11000], 0, '']);
  assert.equal(daily(['2026-06-10', '', '5', '500000'], ['2026-06-10', '일계', '0', '0'], ['2026-06-20', '', '5', '500000'])[2], '어긋남');
  // 판 것이 없는 날의 0원 합계는 견줄 것이 없다
  assert.deepEqual(daily(['2026-06-10', '', '5', '500000'], ['2026-06-11', '일계', '0', '0'], ['2026-06-20', '', '5', '500000']), [[500000, 500000], 0, '모르는 꼴']);
});
test('구분 칸이 둘인 통장은 입금과 출금이 적힌 칸을 본다', () => {
  const head = ['거래일시', '구분', '거래금액', '거래 후 잔액', '거래구분', '내용', '메모'];
  assert.deepEqual(dirs(passbook(head, ['2026-07-01 09:00', '입금', '50000', '50000', '타행이체', '박가상', ''])), ['in50000']);
  assert.deepEqual(dirs(passbook(head, ['2026-07-01 09:00', '입금', '50000', '150000', '타행이체', '박가상', ''], ['2026-07-02 09:00', '출금', '20000', '130000', '체크카드결제', '만든상회', ''], ['2026-07-03 09:00', '입금', '10000', '140000', '카카오페이', '최가상', ''])), ['in50000', 'out20000', 'in10000']);
});
test('통장의 방향을 잔액으로 가릴 때 칸마다 적힌 단위를 맞춘다', () => {
  assert.deepEqual(dirs(passbook(['거래일시', '내용', '입금액(천원)', '출금액(천원)', '잔액(원)'], ['2026-07-01 09:00', '박가상', '100', '', '100000'], ['2026-07-02 09:00', '만든상회', '', '-20', '80000'], ['2026-07-03 09:00', '만든상회', '', '-5', '85000'])), ['in100000', 'out20000', 'in5000']);
  assert.deepEqual(dirs(passbook(['거래일시', '내용', '거래금액(원)', '잔액(천원)'], ['2026-07-01 09:00', '시작', '10000', '140'], ['2026-07-02 09:00', '만든문구', '30000', '110'], ['2026-07-03 09:00', '박가상', '50000', '160'])).slice(-2), ['out30000', 'in50000']);
});
test('일부만 면세인 매출은 모두 면세로 보지 않는다', () => {
  const t = (sort, free, vat) => { const [r] = read([['현금영수증 매출내역'], ['매출일시', '과세구분', '공급가액', '부가세', '면세금액', '총금액', '승인번호', '거래구분'], ['2026-08-04 10:00', sort, '', vat, free, '16000', '1', '승인거래']]).rows; return [!!r.free, D.vatOf(D.build({raws: [r]}), D.periodOf('2026-12-19', 'normal')).out]; };
  assert.deepEqual([t('면세포함', '5000', '1000'), t('면세', '5000', '1000'), t('면세', '5000', ''), t('일부면세', '', '')], [[false, 1000], [false, 1000], [false, 1000], [false, 1455]]);
  assert.deepEqual([t('면세', '16000', '0'), t('면세', '', '0'), t('면세', '', ''), t('비과세', '16000', '')], Array(4).fill([true, 0]));
});
test('매출과 매입이 한 표에 있는 현금영수증은 가맹점이 하나여도 여쭙고, 우리 가게 번호가 적혀 있으면 매출이다', () => {
  const t = (no, my) => { const r = readTable([[['현금영수증 매출·매입 내역'], ['거래일시', '가맹점명', '가맹점 사업자번호', '총금액', '승인번호', '거래구분'], ['2026-08-04 10:00', '만든문구', no, '11000', '1', '승인거래'], ['2026-08-05 10:00', '만든문구', no, '22000', '2', '승인거래']]], {my}); return r.ok ? r.rows.map(x => x.kind + x.g).join() : r.code; };
  assert.deepEqual([t('', '1234567890'), t('222-22-22222', '1234567890'), t(F.ME, '1234567890')], ['UNKNOWN', 'UNKNOWN', 'cash11000,cash22000']);
});
test('할인과 취소, 실매출액이 함께 적힌 표는 실매출액이 받은 돈이고, 셈이 맞지 않는 줄은 넣지 않고 알린다', () => {
  const m = (...rows) => { const r = read([['카드 매출내역'], ['승인년월', '카드사', '총매출액', '할인액', '취소금액', '실매출액'], ...rows.map(x => x.map(String))]); return [r.rows?.map(x => x.g), r.skipped]; };
  assert.deepEqual(m(['2026-05', '신한카드', 110000, 11000, 22000, 77000]), [[77000], 0]); assert.deepEqual(m(['2026-05', '신한카드', 110000, 11000, 22000, 70000], ['2026-06', '신한카드', 110000, 0, 0, 110000]), [[110000], 1]);
  assert.deepEqual(m(['2026-05', '신한카드', 110000, 0, 22000, 88000], ['2026-06', '신한카드', 110000, 0, 0, 100000]), [[88000], 1]);
  const vat = read([['카드 매출내역'], ['승인년월', '카드사', '총매출액', '부가세', '취소금액', '실매출액'], ['2026-06', '신한카드', '110000', '10000', '0', '100000']]); assert.deepEqual(vat.rows.map(x => [x.g, x.vat]), [[110000, 10000]], '부가세를 뺀 실매출액이면 판 금액은 총매출액이다');
});
test('이어진 안내 표 둘의 계좌번호가 다르면 어느 계좌의 것이라고 정하지 않는다', () => {
  const info = (...v) => `<table>${td(...v)}</table>`, t = (...tops) => readTable(html(tops.join('') + '<table>' + td('거래일시', '적요', '출금액', '입금액') + td('2026-07-01 09:00', '박가상', '0', '5000') + '</table>'), {file: 'f'}).rows[0].acct, a = info('계좌번호', '111-122-223333'), b = info('계좌번호', '444-455-556666');
  assert.deepEqual([t(a, info('예금주명', '김가상')), t(b)], ['111122223333', '444455556666']); for (const l of [[a, b], [a, b, info('예금주명', '김가상')], [a, info('예금주명', '김가상'), b]]) assert.equal(/^\d+$/.test(t(...l)), false);
});
test('여는 태그 하나로 닫힌 빈 시트가 다음 시트를 삼키지 않는다', () => {
  const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="빈 > 시트"/><Worksheet ss:Name="매출"><Table><Row><Cell><Data ss:Type="String">가</Data></Cell></Row></Table></Worksheet></Workbook>`;
  assert.deepEqual(readSheets(Buffer.from(xml)).map(s => [s.title, s.map(r => [...r])]), [['매출', [['가']]]]);
});
/* 머리가 같은 두 시트. 하나는 판 것, 하나는 산 것이라고 스스로 적어 두었다 */
const PAIR = (() => { const s = (title, day, g) => Object.assign([[title], ['승인일자', '가맹점명', '카드사', '승인금액', '결제금액'], [`2026-08-0${day}`, '만든가게', '신한카드', String(g), String(g * 2)], [`2026-08-1${day}`, '만든가게', '신한카드', String(g), String(g * 2)]], {title}); return [s('카드 매출내역', 4, 11000), s('사업용 카드 사용내역', 5, 22000)]; })();
test('칸을 다시 고르신 답은 여쭌 시트에만 들고, 그 기억도 같은 종류의 시트에만 쓴다', () => {
  const see = r => r.rows.map(x => x.kind + x.g), base = readTable(PAIR); assert.deepEqual(see(base), ['card11000', 'card11000', 'biz22000', 'biz22000']);
  const buy = base.doubts.find(d => d.at.kind === 'biz'); assert.deepEqual([buy.tab, buy.months], [1, [{kind: 'biz', month: '2026-08', g: 44000}]]);
  const pick = {kind: 'biz', at: {date: 0, shop: 1, card: 2, total: 4}, sig: buy.sig, tab: buy.tab}, r = readTable(PAIR, {pick}); assert.deepEqual(see(r), ['card11000', 'card11000', 'biz44000', 'biz44000']); assert.equal(r.as, 'biz');
  const later = readTable(PAIR, {maps: {[pick.sig + '|@' + r.as]: {kind: pick.kind, at: pick.at}}}); assert.deepEqual(see(later), see(r), '다음에 받는 같은 파일도 그 시트만 새 칸으로 읽는다');
});
test('시트마다 여쭙는 금액은 장부에 든 줄만 더한 것이고, 두 시트에 겹친 거래는 믿을 수 있는 시트의 것이다', () => {
  const H = ['거래일자', '승인번호', '매출금액'], sheet = (rows, sum) => [['카드 매출내역'], H, ...rows, ['합계', '', String(sum)]], asked = r => r.doubts.map(d => [d.tab, d.off, d.months.map(m => m.g).join()]), sheets = r => r.rows.map(x => x.sheet ?? '');
  const day = n => [['2026-08-0' + n, '4000000' + n, '11000'], ['2026-08-0' + n, '4100000' + n, '12000'], ['2026-08-0' + n, '4200000' + n, '13000']], good = day(3), more = ['2026-08-05', '49999999', '22000'];
  const both = readTable([sheet([good[0]], 22000), sheet([good[0], more], 99000)]); assert.deepEqual([both.rows.map(x => x.g), asked(both)], [[11000, 22000], [[0, true, '11000'], [1, true, '22000']]], '함께 적힌 거래는 한 번만 여쭙는다');
  const all = readTable([sheet([good[0]], 22000), sheet([good[0]], 99000)]); assert.deepEqual([all.rows.length, asked(all)], [1, [[0, true, '11000']]]);
  for (const flip of [false, true]) { const list = [sheet(good, 36000), sheet([good[0], more], 99000)], r = readTable(flip ? list.reverse() : list); assert.deepEqual([r.rows.length, r.rows.filter(x => x.sheet !== undefined).map(x => x.g), asked(r).map(d => d[2])], [4, [22000], ['22000']], '합계가 맞는 시트에도 있는 거래는 여쭙지 않는다'); }
  assert.deepEqual(sheets(readTable([sheet(good, 36000)])), ['', '', '']);
});
test('맨 아래의 합계 줄에도 할인과 취소를 함께 적었으면 받은 돈으로 맞춰 본다', () => {
  const H = ['승인년월', '카드사', '총매출액', '할인액', '취소금액', '실매출액'], t = (...rows) => { const r = read([['카드 매출내역'], H, ...rows.map(x => x.map(String))]); return [r.rows.map(x => x.g), r.doubts.some(d => d.off)]; };
  assert.deepEqual(t(['2026-08', '신한카드', 110000, 11000, 22000, 77000], ['합계', '', 110000, 11000, 22000, 77000]), [[77000], false]);
  assert.deepEqual(t(['2026-07', '신한카드', 110000, 0, 0, 110000], ['2026-08', '신한카드', 110000, 11000, 22000, 77000], ['합계', '', 220000, 11000, 22000, 187000]), [[110000, 77000], false]);
  assert.deepEqual(t(['2026-08', '신한카드', 110000, 11000, 22000, 77000], ['합계', '', 330000, 11000, 22000, 297000])[1], true, '빠진 줄이 있으면 여쭙는다');
});
test('취소한 금액이 읽은 것과 다르게 적힌 합계는 맞는 것으로 보지 않는다', () => {
  const t = (...foot) => { const r = read([['카드 매출 승인내역'], ['거래일자', '승인번호', '승인금액', '취소금액'], ['2026-08-03', '40000001', '20000', ''], ['2026-08-04', '40000002', '30000', ''], ['2026-08-05', '40000003', '60000', ''], ['2026-08-06', '40000003', '-10000', ''], ['합계', '', ...foot]]); return [r.rows.reduce((n, x) => n + x.g, 0), r.doubts.some(d => d.off)]; };
  assert.deepEqual([t('100000', '10000'), t('110000', '10000'), t('100000', '5000'), t('100000', '')], [[100000, false], [100000, false], [100000, true], [100000, false]]);
});
/* 검수에서 재현된 것 (2026-12-24) */
test('뒤에 온 다른 결제를 앞에 물린 줄의 처음 결제로 보지 않는다', () => {
  const head = ['거래일자', '카드사', '승인번호', '승인금액', '취소금액', '실매출액'], of = (...rows) => got(read([['카드 매출내역'], head, ...rows]));
  const part = ['2026-06-30', '우리카드', '12345678', '110000', '11000', '99000'], later = ['2026-07-10', '우리카드', '12345678', '55000', '0', '55000'], first = ['2026-06-20', '우리카드', '12345678', '110000', '0', '110000'];
  assert.deepEqual(of(part, later)[0], [99000, 55000]); assert.deepEqual(of(later, part)[0].sort(), [55000, 99000].sort()); assert.deepEqual(of(first, part)[0], [110000, -11000], '앞에 처음 결제가 있으면 물린 만큼만 뺀다');
  const same = (a, b) => of(['2026-06-30 ' + a, ...part.slice(1)], ['2026-06-30 ' + b, ...first.slice(1)])[0]; assert.deepEqual([same('15:00', '10:00'), same('10:00', '15:00')], [[-11000, 110000], [99000, 110000]], '같은 날이면 시각을 본다');
});
test('매입사 옆에 발급사가 적혀 있으면 발급사로 가른다', () => {
  const sheet = (card, ap2) => [['카드 매출 승인내역'], ['거래일자', '매입사', '발급사', '승인번호', '승인금액'], ['2026-08-03', '비씨카드', card, '12345678', '11000'], ['2026-08-04', '비씨카드', card, ap2, '22000'], ['2026-08-05', '비씨카드', card, ap2 + '0', '33000']];
  const r = readTable([sheet('우리카드', '1'), sheet('하나카드', '2')]); assert.deepEqual(r.rows.map(x => x.g), [11000, 22000, 33000, 11000, 22000, 33000]); assert.deepEqual([...new Set(r.rows.map(x => x.card))], ['우리카드', '하나카드']);
  const odd = read([['카드 매출 승인내역'], ['거래일자', '매입사', '발급사', '승인번호', '승인금액'], ['2026-08-03', '신한카드', '', '1', '11000']]); assert.equal(odd.rows[0].card, '신한카드', '발급사 칸이 비었으면 매입사다');
});
test('승인번호와 날짜와 금액이 같아도 카드사가 다르면, 적힌 차례와 상관없이 같은 줄은 같은 열쇠를 갖는다', () => {
  const row1 = card => ['2026-08-03', card, '12345678', '11000'], one = (...cards) => [['카드 매출'], ['승인일자', '카드사', '승인번호', '승인금액'], ...cards.map(row1)], two = [['카드 매출'], ['거래일자', '카드사', '승인번호', '승인금액'], row1('하나카드')];
  const of = (...cards) => readTable([one(...cards), two]).rows.map(r => r.card).sort(); assert.deepEqual([of('우리카드', '하나카드'), of('하나카드', '우리카드')], [['우리카드', '하나카드'], ['우리카드', '하나카드']]);
  assert.equal(read(one('우리카드', '우리카드')).rows.length, 2, '한 파일에 같은 줄이 두 번이면 두 거래다');
});
test('날짜가 적힌 달 합계도 물린 금액이 읽은 것과 다르면 맞은 것으로 보지 않는다', () => {
  const of = (sum, back) => got(read([['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '취소금액', '거래구분'], ['2026-06-03', '신한카드', '1', '11000', '0', '승인'], ['2026-06-04', '신한카드', '2', '22000', '0', '승인'], ['2026-06-05', '신한카드', '1', '0', '11000', '취소'], ['2026-06-30', '', '', String(sum), String(back), '월계']]));
  assert.deepEqual([of(33000, 11000), of(55000, 22000)], [[[11000, 22000, -11000], 0, ''], [[11000, 22000, -11000], 1, '어긋남']]);
});
test('합계에 적힌 취소 금액보다 많이 물린 것으로 읽었으면 그 합계와 맞지 않는 것이다', () => {
  const of = (sum, back) => { const r = read([['카드 매출'], ['거래일자', '카드사', '구분', '매출금액', '취소금액'], ['2026-05-01', '신한', '승인', '50000', '0'], ['2026-05-02', '국민', '승인', '40000', '0'], ['2026-05-03', '삼성', '취소', '30000', '0'], ['2026-05-31', '합계', '', String(sum), String(back)]]); return [r.rows.reduce((n, x) => n + x.g, 0), got(r)[2]]; };
  assert.deepEqual([of(60000, 30000), of(90000, 30000), of(60000, 10000)], [[60000, ''], [60000, ''], [120000, '어긋남']], '맞지 않으면 그 합계까지 세어 두고 여쭙는다');
});
test('「사업자등록번호」 칸이 모두 내 번호여도, 그것만으로 산 것이나 판 것이라고 정하지 않는다', () => {
  const my = '1234567890', of = (name, no, ...shops) => { const r = read([['거래일자', '가맹점명', no, '카드사', '승인번호', '승인금액'], ...shops.map((s, i) => ['2026-05-0' + (i + 1), s, '123-45-67890', '신한카드', '100' + i, '110000'])], {name, my, shop: '만든가게'}); return r.ok ? r.rows[0].kind : r.either ? '여쭘' : r.code; };
  assert.deepEqual([of('전표매입내역', '사업자등록번호', '만든가게', '만든가게'), of('전표매입내역', '사업자등록번호', '다른이름', '다른이름'), of('법인카드 내역', '사업자등록번호', '가상문구', '나상회', '다상회'), of('카드 이용내역', '사업자등록번호', '가상문구', '나상회')], ['card', '여쭘', '여쭘', 'biz']);
  assert.deepEqual([of('전표매입내역', '가맹점사업자번호', '강남점', '온라인몰'), of('카드 매출내역', '사업자등록번호', '강남점', '온라인몰')], ['card', 'card'], '가맹점의 번호라고 적혔거나 매출이라고 적혔으면 판 것이다');
});
test('적힌 금액끼리 셈이 어긋나는 합계는 읽은 금액이 맞다는 근거가 되지 못한다', () => {
  const of = net => got(read([['카드 매출 집계'], ['매출일자', '카드사', '총매출액', '할인액', '취소금액', '실매출액'], ...['01', '02', '03'].map(d => ['2026-08-' + d, '신한카드', '11000', '0', '0', '11000']), ['합계', '', '33000', '0', '0', String(net)]])); assert.deepEqual([of(33000), of(32000)], [[[11000, 11000, 11000], 0, ''], [[11000, 11000, 11000], 0, '어긋남']]);
});
test('가맹점이 비어 있는 시트에 하신 답은 가맹점이 적힌 다른 시트로 번지지 않는다', () => {
  const head = ['매출일시', '공급가액', '부가세', '총금액', '승인번호', '발급수단', '거래구분', '가맹점명'], s = (shop, ap) => [['현금영수증 발급내역'], head, ['2026-08-03 10:00', '10000', '1000', '11000', ap, '', '승인', shop], ['2026-08-04 10:00', '20000', '2000', '22000', ap + '1', '', '승인', shop]];
  const ask = readTable([s('', 'a'), s('푸른문구', 'b')]), pick = {kind: 'cash', at: ask.at, sig: ask.sig, tab: ask.tab, ...(ask.one ? {one: ask.one} : {})}; assert.deepEqual([ask.code, ask.tab, ask.one], ['UNKNOWN', 0, undefined]);
  const r = readTable([s('', 'a'), s('푸른문구', 'b')], {pick}); assert.deepEqual([r.rows.map(x => x.g), r.ask?.tab, r.ask?.one], [[11000, 22000], 1, '푸른문구']);
});
/* 검수에서 재현된 것 (2026-12-24 낮) */
test('가맹점이 여럿인 시트에는 가맹점 하나만 적힌 시트에 하신 답이 번지지 않는다', () => {
  const head = ['거래일자', '가맹점명', '사업자등록번호', '카드사', '승인번호', '승인금액'], s = (ap, ...shops) => [head, ...shops.map((x, i) => ['2026-05-0' + (i + 1), x, '123-45-67890', '신한카드', ap + i, '110000'])], file = [s('1', '푸른문구', '푸른문구'), s('2', '푸른문구', '솔리오')], opt = {name: '전표매입내역', my: '1234567890', shop: '솔리오'};
  const ask = readTable(file, opt); assert.deepEqual([ask.code, ask.tab, ask.one], ['UNKNOWN', 0, '푸른문구']);
  const r = readTable(file, {...opt, pick: {kind: 'biz', at: ask.at, sig: ask.sig, tab: ask.tab, one: ask.one}}); assert.deepEqual([r.rows.length, r.ask?.tab], [2, 1], '둘째 시트는 따로 여쭌다');
  const maps = {[ask.sig + '|' + ask.one]: {kind: 'biz', at: ask.at, one: ask.one}}; assert.equal(readTable([file[1]], {...opt, maps}).code, 'UNKNOWN', '기억해 둔 답도 번지지 않는다');
});
test('처음 결제한 줄도 발급사를 보고 찾는다', () => {
  const head = ['거래일자', '카드사', '발급사', '승인번호', '승인금액', '취소금액', '실매출액'], of = (...rows) => got(read([['카드 매출내역'], head, ...rows]))[0];
  const back = ['2026-06-30', '비씨카드', '하나카드', '12345678', '110000', '11000', '99000'], first = (card, g) => ['2026-06-20', '비씨카드', card, '12345678', String(g), '0', String(g)];
  assert.deepEqual([of(first('우리카드', 110000), back), of(first('하나카드', 110000), back)], [[110000, 99000], [110000, -11000]]);
  assert.deepEqual(of(first('하나카드', 55000), back), [55000, 99000], '물린 줄에 적힌 승인금액보다 작은 결제는 그 처음 결제가 아니다');
});
test('취소금액이 0원이라고 적힌 합계는 물린 줄이 있는 표와 맞지 않는다', () => {
  const head = ['거래일자', '카드사', '승인번호', '승인금액', '취소금액', '거래구분'], rows = [['2026-06-03', '신한카드', '1', '11000', '0', '승인'], ['2026-06-04', '신한카드', '2', '22000', '0', '승인'], ['2026-06-05', '신한카드', '1', '0', '11000', '취소']], of = foot => got(read([['카드 매출 승인내역'], head, ...rows, foot]))[2];
  assert.deepEqual([['2026-06-30', '', '', '33000', '0', '월계'], ['합계', '', '', '33000', '0', ''], ['합계', '', '', '33000', '11000', ''], ['합계', '', '', '33000', '', ''], ['합계', '', '', '22000', '0', '']].map(of), ['어긋남', '어긋남', '', '', '']);
});
test('비씨라고만 적힌 줄이 먼저 와도, 우리카드와 하나카드의 거래는 따로 남는다', () => {
  const sheet = (card, n) => [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-08-03', card, '12345678', '11000'], ['2026-08-0' + n, card, '9000000' + n, String(n * 10000)], ['합계', '', '', String(11000 + n * 10000)]], cards = ['비씨카드', '우리카드', '하나카드'];
  for (const [a, b, c] of [[0, 1, 2], [1, 0, 2], [1, 2, 0], [2, 0, 1]]) { const r = readTable([sheet(cards[a], 4), sheet(cards[b], 5), sheet(cards[c], 6)]), same = r.rows.filter(x => x.g === 11000).map(x => x.card).sort(); assert.deepEqual(same, ['우리카드', '하나카드'], [a, b, c].join()); assert.equal(new Set(r.rows.map(x => x.id)).size, r.rows.length); }
});
test('날짜가 적힌 지출의 합계도 취소한 금액까지 맞춰 보고, 넣지 않은 줄로 세지 않는다', () => {
  const head = ['이용일', '승인번호', '가맹점', '승인금액', '취소금액'], rows = [['2026-06-03', '1', '만든문구', '11000', ''], ['2026-06-04', '2', '만든상회', '22000', ''], ['2026-06-05', '1', '만든문구', '-11000', '']], of = (...foot) => got(read([['사업용 카드 사용내역'], head, ...rows, foot]));
  assert.deepEqual(of('2026-06-30', '', '합계', '33000', '11000'), [[11000, 22000, -11000], 0, '']);
  assert.deepEqual(of('2026-06-30', '', '합계', '33000', '5000'), [[11000, 22000, -11000], 1, '어긋남']);
});
test('현금영수증도 「사업자등록번호」 칸이 모두 내 번호인 것만으로 판 것이라고 정하지 않는다', () => {
  const of = (name, no, ...shops) => { const r = read([['거래일자', '가맹점명', no, '발급수단', '승인번호', '거래금액'], ...shops.map((s, i) => ['2026-05-0' + (i + 1), s, '123-45-67890', '사업자번호', '100' + i, '110000'])], {name, my: '1234567890', shop: '만든가게'}); return r.ok ? r.rows[0].kind : r.either ? '여쭘' : r.code; };
  assert.deepEqual([of('현금영수증 내역', '사업자등록번호', '가상문구', '나상회'), of('현금영수증 내역', '사업자등록번호', '가상문구'), of('현금영수증 내역', '사업자등록번호', '만든가게'), of('현금영수증 매출내역', '사업자등록번호', '강남점', '온라인몰'), of('현금영수증 내역', '가맹점사업자번호', '강남점', '온라인몰')], ['여쭘', '여쭘', 'cash', 'cash', 'cash']);
});
test('매입사 칸이 비어 있거나 카드의 종류만 적혀 있으면 발급사를 쓴다', () => {
  const sheet = (buyer, card, n) => [['카드 매출 승인내역'], ['거래일자', '매입사', '발급사', '승인번호', '승인금액'], ['2026-08-03', buyer, card, '12345678', '11000'], ['2026-08-0' + n, buyer, card, String(n), '22000'], ['2026-08-0' + n, buyer, card, n + '0', '33000']];
  for (const buyer of ['', '신용카드']) { const r = readTable([sheet(buyer, '우리카드', 4), sheet(buyer, '하나카드', 5)]); assert.deepEqual([r.rows.length, [...new Set(r.rows.map(x => x.card))]], [6, ['우리카드', '하나카드']], buyer); }
});
test('같은 번호의 두 카드가 시트마다 다른 차례로 적혀 있어도 두 거래다', () => {
  const row1 = card => ['2026-08-03', card, '12345678', '11000'], sheet = (day, ...cards) => [['카드 매출'], [day, '카드사', '승인번호', '승인금액'], ...cards.map(row1)], a = '우리카드', b = '하나카드', of = (...sheets) => readTable(sheets).rows.map(r => r.card).sort();
  for (const [x, y] of [[[b], [a, b]], [[b], [b, a]], [[a, b], [b, a]], [[a, b], [b]], [[b, a], [a, b]]]) assert.deepEqual(of(sheet('승인일자', ...x), sheet('거래일자', ...y)), [a, b], x + ' / ' + y);
  assert.deepEqual(of(sheet('승인일자', a, a, b), sheet('거래일자', b, a, a)), [a, a, b], '한 시트에 두 번 적힌 것은 두 거래다');
});
