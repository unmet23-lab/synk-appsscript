'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {newZip} = require('../src/office-ooxml.cjs');
const {parsePriceSheet} = require('../src/estimate-shop-import.cjs');

const csv = text => parsePriceSheet({kind:'csv', text});
const scan = text => parsePriceSheet({kind:'ocr', text});
const xlsx = bytes => parsePriceSheet({kind:'xlsx', bytes});
const row = (line, flavor, size, base, extras = []) => ({line, flavor, size, base, extras});
const invalid = fn => assert.throws(fn, e => e instanceof Error && e.code === 'VALUE' && !e.message.includes('딸기'));
const header = '상품명,크기,가격,옵션명,옵션가격';

test('UTF-8 CSV는 바이트 뷰 범위, 원본 줄 번호와 가격의 쉼표를 보존한다', () => {
  const data = Buffer.from('!\ufeff' + header + '\r\n\r\n딸기 케이크,1호,"42,000원",토퍼,"3,000"\r\n초코,미니,12000,,\r\n!');
  const bytes = new Uint8Array(data.buffer, data.byteOffset + 1, data.byteLength - 2);
  assert.deepEqual(parsePriceSheet({kind:'csv', bytes}), {
    rows:[row(3, '딸기 케이크', '1호', 42000, [{name:'토퍼', price:3000}]), row(4, '초코', '미니', 12000)], skipped:0
  });
});

test('UTF-8이 아닌 BOM 없는 국내 엑셀 CSV를 CP949 한글과 원화 기호로 읽는다', () => {
  const read = hex => parsePriceSheet({kind:'csv', bytes:Buffer.from(hex,'hex')});
  // 메뉴명,가격 / 딸기,￦42000원
  assert.deepEqual(read('b8deb4bab8ed2cb0a1b0dd0d0ab5feb1e22ca3dc3432303030bff8'),
    {rows:[row(2,'딸기','',42000)],skipped:0});
  // 상품명,크기,가격,옵션명,옵션가격 / 딸기 케이크,1호,"42,000원",토퍼,3000
  const hex = 'bbf3c7b0b8ed2cc5a9b1e22cb0a1b0dd2cbfc9bcc7b8ed2cbfc9bcc7b0a1b0dd0d0a' +
    'b5feb1e220c4c9c0ccc5a92c31c8a32c2234322c303030bff8222cc5e4c6db2c33303030';
  assert.deepEqual(read(hex),{rows:[row(2,'딸기 케이크','1호',42000,[{name:'토퍼',price:3000}])],skipped:0});
  // KS X 1001 한글 밖의 CP949 첫 글자, 중간 글자, 마지막 글자
  assert.deepEqual(read('814194eec6522c3432303030').rows,[row(1,'갂뷁힣','',42000)]);
});

test('UTF-8 BOM을 무시하거나 잘린 CP949, 제어 문자, 사설 문자와 OCR 오인을 복구하지 않는다', () => {
  const line = 'b5feb1e22c3432303030bff8';
  for (const hex of ['efbbbf'+line, 'fffe'+line, line+'0a81', line+'0a80', line+'0ac653', line+'0ac9a1',
    line+'0a0001', 'b5feb1e22c34324f3030bff8', 'b5feb1e22c34322c393030bff8']) {
    invalid(() => parsePriceSheet({kind:'csv', bytes:Buffer.from(hex,'hex')}));
  }
  for (const mark of ['\u0081','\ufffd','\ue000','\u200b','\u202e','\ufeff']) invalid(() => csv('딸기'+mark+',42000'));
});

test('머리글로 탭 표의 열 순서를 맞추고 중복 메뉴는 임의로 합치지 않는다', () => {
  const text = '기본가\t사이즈\t메뉴명\t추가금\t옵션\n42,000원\t2호\t딸기\t0\t초 추가\n45000\t2호\t딸기\t1500\t토퍼';
  const expected = {rows:[
    row(2, '딸기', '2호', 42000, [{name:'초 추가', price:0}]),
    row(3, '딸기', '2호', 45000, [{name:'토퍼', price:1500}])
  ], skipped:0};
  assert.deepEqual(csv(text), expected);
  assert.deepEqual(parsePriceSheet({kind:'text', text}), expected);
});

test('2열 메뉴의 알 수 없는 크기는 비워 두고 기존 텍스트의 크기만 분리한다', () => {
  const expected = {rows:[row(2, '말차', '', 30000), row(3, '딸기 케이크', '1호', 42000)], skipped:0};
  assert.deepEqual(csv('메뉴명,가격\n말차,30000\n딸기 케이크 1호,"42,000원"'), expected);
  assert.deepEqual(scan('\n말차 30000원\n딸기 케이크 1호 42,000원'), expected);
  assert.deepEqual(parsePriceSheet({kind:'text', text:'딸기 케이크 1호 42,000원'}).rows, [row(1, '딸기 케이크', '1호', 42000)]);
});

test('헤더 없는 표도 정해진 열 수로만 읽는다', () => {
  assert.deepEqual(csv('말차,24000').rows, [row(1, '말차', '', 24000)]);
  assert.deepEqual(csv('말차,미니,24000').rows, [row(1, '말차', '미니', 24000)]);
  assert.deepEqual(csv('말차,2호,24000,과일 추가,5000').rows, [row(1, '말차', '2호', 24000, [{name:'과일 추가', price:5000}])]);
  for (const text of ['딸기,42,000','딸기,1호,42,000','메뉴명,가격\n딸기,42,000',
    '상품명,크기,가격\n딸기,1호,42,000','딸기,1호,42000,토퍼,3,000','딸기,1호,"42,000']) invalid(() => csv(text));
});

test('옵션의 이름 또는 금액 누락, 수식, 모호한 가격은 기본가까지 함께 제외한다', () => {
  const bad = ['딸기,1호,42000,,3000','딸기,1호,42000,토퍼,','딸기,1호,42000,토퍼,=3000',
    '딸기,1호,42000,토퍼,10000001','딸기,1호,100000001,,','딸기,1호,42000,토퍼,-10',
    '딸기,1호,"4,200,0원",,','딸기,1호,,토퍼,0','딸기,1호,=42000,,','=딸기,1호,42000,,'];
  const text = [header, ...bad,'생크림,미니,0,,','당근,3호,100000000,토퍼,10000000'].join('\n');
  assert.deepEqual(csv(text), {rows:[row(bad.length + 2, '생크림', '미니', 0),
    row(bad.length + 3, '당근', '3호', 100000000, [{name:'토퍼', price:10000000}])], skipped:bad.length});
});

test('천 원 단위 표, 원가나 할인액만 있는 표, 열 머리글 중복을 1원 단위 판매가로 해석하지 않는다', () => {
  for (const text of ['상품명,가격(천원)\n딸기,42','상품명,원가\n딸기,12000','메뉴명,할인액\n딸기,2000',
    '메뉴명,판매가,판매가\n딸기,42000,40000','상품명,크기,가격(만원)\n딸기,1호,4']) invalid(() => csv(text));
  invalid(() => scan('가격표 (단위 : 천원)\n딸기 1호 42'));
  invalid(() => csv('가격표 (단위 : 천원)\n메뉴명,가격\n딸기,42'));
});

test('여러 줄을 감싼 CSV 칸 안에서 새 메뉴를 만들지 않고 다음 원본 줄 번호를 유지한다', () => {
  const text = '상품명,가격\n"딸기\n초코,12000\n",25000\n말차,23000';
  assert.deepEqual(csv(text),{rows:[row(5,'말차','',23000)],skipped:1});
});

test('사진에서 부분 숫자만 추출하거나 여러 가격 중 하나를 고르지 않는다', () => {
  const bad = ['-42000','+42000','42.5','4.2만 원','42,00원','4e4','42,0O0원','42000~45000원',
    '42000원 39000원','42 000원','정가 42000 할인 39000원','42%','42000원부터','1,000.00원','42,000원 + 1,000원'];
  for (const price of bad) invalid(() => scan('딸기 1호 ' + price));
  assert.deepEqual(scan('딸기 1호 42000원\n초코 2호 32000~35000원\n\n말차 미니 18,000원'),
    {rows:[row(1, '딸기', '1호', 42000), row(4, '말차', '미니', 18000)], skipped:1});
});

test('빈 줄과 머리글은 제외하고, 읽지 못한 줄도 100개 한도에 센다', () => {
  const text = '메뉴명,가격\n\n' + '딸기,42000\n'.repeat(100);
  assert.equal(csv(text).rows.length, 100);
  invalid(() => csv(text + '딸기,42000'));
  invalid(() => csv(text + '딸기,가격미정'));
  invalid(() => scan('딸기 1호 42000원\n'.repeat(101)));
});

test('입력 형식, UTF-8, 허용 용량과 빈 결과를 검사하고 내부 오류를 반환하지 않는다', () => {
  const text = '딸기,42000';
  const bytes = Buffer.from(text);
  for (const input of [null, {}, {kind:'xls',bytes}, {kind:'csv',text,bytes}, {kind:'xlsx',text},
    {kind:'ocr',bytes}, {kind:'csv',bytes:[...bytes]}, {kind:'csv',bytes:Buffer.concat([bytes,Buffer.from([255])])},
    {kind:'csv',text:header}, {kind:'text',text:''}, {kind:'xlsx',bytes}, {kind:'csv',text:text + '\n' + ' '.repeat(256 * 1024)},
    {kind:'ocr',text:'딸기 42000원\n' + ' '.repeat(256 * 1024)}, {kind:'csv',bytes:Buffer.alloc(256 * 1024 + 1)},
    {kind:'xlsx',bytes:Buffer.alloc(4 * 1024 * 1024 + 1)}]) invalid(() => parsePriceSheet(input));
});

const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const inline = (ref, value) => `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
const n = (ref, value, attrs = '') => `<c r="${ref}" ${attrs}><v>${value}</v></c>`;
const item = (line, second) => `<row r="${line}">${inline('A'+line,'딸기')}${second}</row>`;

// 첫 장이 sheet1.xml이 아닌 경우에도 해당 장의 좌표만 사용해야 한다.
function workbook(rows, {target = '/xl/worksheets/sheet2.xml', mode = '', extra = [], prefix = '', tail = ''} = {}) {
  const sheet = body => `<worksheet xmlns="${ns}"><sheetData>${body}</sheetData>${tail}</worksheet>`;
  return newZip([
    ['xl/workbook.xml', `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>
      <sheet name="상품" sheetId="2" r:id="rId2"/><sheet name="이전" sheetId="1" r:id="rId1"/>
      </sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/>
      <Relationship Id="rId2" Type="${rel}/worksheet" Target="${target}" ${mode}/>
      <Relationship Id="rId3" Type="${rel}/sharedStrings" Target="sharedStrings.xml"/>
      <Relationship Id="rId4" Type="${rel}/styles" Target="styles.xml"/>
      </Relationships>`],
    ['xl/worksheets/sheet1.xml', sheet(item(1,n('B1',1)))],
    ['xl/worksheets/sheet2.xml', prefix + sheet(rows)],
    ['xl/sharedStrings.xml', `<sst xmlns="${ns}"><si><r><t>딸기</t></r><r><t xml:space="preserve"> 케이크</t></r></si></sst>`],
    ['xl/styles.xml', `<styleSheet xmlns="${ns}"><numFmts count="4">
      <numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="#,##0&quot;원&quot;"/>
      <numFmt numFmtId="166" formatCode="0&quot;000원&quot;"/><numFmt numFmtId="167" formatCode="#,##0,"/>
      </numFmts><cellXfs count="7"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="10"/>
      <xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="166"/><xf numFmtId="167"/></cellXfs></styleSheet>`],
    ...extra
  ]);
}

test('XLSX는 첫 시트 관계와 열 좌표로 읽고 한글 공유 문자열과 원화 서식을 처리한다', () => {
  const rows = '<row r="3">' + header.split(',').map((v,i) => inline('ABCDE'[i]+3,v)).join('') + '</row>' +
    '<row r="5">' + n('A5',0,'t="s"') + inline('B5','1&#xD638;') + n('C5',42000,'s="4"') + inline('D5','토퍼') + n('E5',1000) + '</row>' +
    item(7,inline('B7','미니') + n('C7',20000) + n('E7',3000)) +
    item(10,inline('B10','2호') + n('C10',52000));
  const expected = {rows:[row(5,'딸기 케이크','1호',42000,[{name:'토퍼',price:1000}]),row(10,'딸기','2호',52000)], skipped:1};
  for (const target of ['/xl/worksheets/sheet2.xml','worksheets/sheet2.xml']) {
    assert.deepEqual(xlsx(new Uint8Array(workbook(rows,{target}))),expected);
  }
});

test('단위와 천원이 다른 칸이면 CSV, 탭 표, XLSX 모두 42원 후보를 내보내지 않는다', () => {
  const table = '상품명,크기,가격\n딸기,1호,42';
  for (const unit of ['단위,천원','단 위 ：,, 천 원','단위,1,000원','단위,만원','단위,USD']) {
    const text = unit + '\n' + table;
    invalid(() => csv(text));
    invalid(() => parsePriceSheet({kind:'text', text:text.replaceAll(',', '\t')}));
  }
  const sheet = unit => '<row r="1">' + inline('A1','단위') + inline('B1',unit) + '</row>' +
    '<row r="2">' + inline('A2','상품명') + inline('B2','크기') + inline('C2','가격') + '</row>' +
    item(3,inline('B3','1호') + n('C3',42));
  invalid(() => xlsx(workbook(sheet('천원'))));
  const expected = [row(3,'딸기','1호',42)];
  assert.deepEqual(csv('단위,원\n' + table).rows,expected);
  assert.deepEqual(xlsx(workbook(sheet('원'))).rows,expected);
});

test('XLSX 수식의 캐시, 날짜, 백분율, 오류, 참/거짓 셀은 금액으로 쓰지 않는다', () => {
  const rows = item(1,'<c r="B1"><f>100+200</f><v>300</v></c>') +
    item(2,n('B2',45200,'s="1"')) + item(3,n('B3',1,'s="2"')) + item(4,n('B4',45200,'s="3"')) +
    item(5,n('B5',1,'t="b"')) + item(6,n('B6','#N/A','t="e"')) +
    item(7,'<c r="B7"><f t="shared" si="0"/><v>45000</v></c>') +
    item(8,n('B8',42000));
  assert.deepEqual(xlsx(workbook(rows)), {rows:[row(8,'딸기','',42000)], skipped:7});
});

test('XLSX 숨긴 행, 병합, 자릿수 변경 서식, 배열 수식의 나머지 셀도 후보에서 뺀다', () => {
  const rows = item(1,n('B1',20000)).replace('<row ', '<row hidden="1" ') +
    item(2,n('B2',40000)) + item(3,n('B3',42,'s="5"')) + item(4,n('B4',42000,'s="6"')) +
    item(5,'<c r="B5"><f t="array" ref="B5:B6">A1:A2</f><v>15000</v></c>') +
    item(6,n('B6',20000)) + item(7,n('B7',42000));
  const tail = '<mergeCells count="1"><mergeCell ref="B2:C2"/></mergeCells>';
  assert.deepEqual(xlsx(workbook(rows,{tail})),{rows:[row(7,'딸기','',42000)],skipped:6});
});

test('XLSX 첫 장이 잘못된 경우 다른 장으로 넘어가지 않는다', () => {
  const data = item(1,n('B1',42000));
  for (const options of [{mode:'TargetMode="External"'},{target:'../worksheets/sheet2.xml'},
    {target:'worksheets/missing.xml'},{prefix:'<!DOCTYPE worksheet>'},
    {extra:[['xl/worksheets/sheet2.xml','']]},
    {extra:[['xl/media/large.bin',Buffer.alloc(20 * 1024 * 1024)]]}]) invalid(() => xlsx(workbook(data, options)));
  for (const body of ['',item(1,n('B2',42000)),item(1,n('B1',42000)+n('B1',40000)),
    item(1,n('B1',42000,'s="99"')), data + '<row>',Array.from({length:101},(_,i)=>item(i+1,n('B'+(i+1),42000))).join('')]) {
    invalid(() => xlsx(workbook(body)));
  }
});

test('단위 오류가 없는 사진의 제목이나 인사 줄은 가격행에서 제외한다', () => {
  for (const label of ['케이크 메뉴','메뉴','가격 안내','맛 선택 가능']) {
    const text = label + '\n딸기 1호 42,000원';
    for (const kind of ['ocr','text']) assert.deepEqual(parsePriceSheet({kind, text}).rows, [row(2, '딸기', '1호', 42000)]);
  }
});

test('수량이 들어간 메뉴판 제목은 가격이 아니다. 문장 중간의 천 원 단위도 막는다', () => {
  const text='메뉴 2종\n딸기 1호 42,000원\n초코 1호 38,000원';
  assert.deepEqual(scan(text).rows,[row(2,'딸기','1호',42000),row(3,'초코','1호',38000)]);
  for (const scale of ['천원','천 원','만원','십만 원']) {
    invalid(()=>scan('가격은 모두 '+scale+' 기준\n딸기 1호 42'));
  }
});

test('가격 단위의 약식 표기와 개별 행의 소액 가격을 구별한다', () => {
  for (const label of ['가격(천)', '금액 (K)','단가(만원)','총액 천원 기준']) invalid(()=>scan(label+'\n딸기 1호 4200원'));
  invalid(()=>scan('딸기 1호 42'));
  assert.deepEqual(scan('딸기 1호 42,000원\n초 추가 천원\n5만원 이상 배달 무료').rows, [row(1,'딸기','1호',42000)]);
  assert.deepEqual(scan('딸기 1호 500원').rows, [row(1,'딸기','1호',500)]);
});

test('원 표시 없는 소액 기본가는 보류하되 옵션 가격과 원 단위가 분명한 표는 읽는다', () => {
  invalid(()=>csv('상품명,크기,가격\n딸기,1호,42'));
  assert.deepEqual(csv('딸기,1호,42원,초 추가,500').rows,[row(1,'딸기','1호',42,[{name:'초 추가',price:500}])]);
  assert.deepEqual(scan('딸기 1호 42,000원\n초 추가 (1,000원)').rows,[row(1,'딸기','1호',42000)]);
});

test('표 앞에 별도로 적힌 한 칸짜리 메뉴 제목을 허용한다',()=>{
  const text='메뉴\n딸기\t1호\t42000';
  assert.deepEqual(parsePriceSheet({kind:'text',text}).rows,[row(2,'딸기','1호',42000)]);
  assert.deepEqual(csv('옵션,,\n딸기,1호,42000').rows,[row(2,'딸기','1호',42000)]);
});
