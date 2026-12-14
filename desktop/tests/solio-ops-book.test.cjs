'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readZip, writeZip, escape, newZip} = require('../src/office-ooxml.cjs');
const {readBankWorkbook} = require('../src/card-statement-xlsx.cjs');
const {createBook, readBook} = require('../src/solio-ops-book.cjs');

const schemas = {문의:['문의번호','고객','날짜','내용'],대기자:['대기번호','날짜','시작','종료','응답기한']};
const blank = createBook(schemas,{문의:'한 줄에 한 건씩 적으세요.',대기자:'신청 순서대로 입력하세요.'});
const zip = readZip(blank), book='xl/workbook.xml', styles='xl/styles.xml';
const part = i=>'xl/worksheets/sheet' + i + '.xml';
const edit = changes=>writeZip(zip,new Map(Object.entries(changes)));
const data = (i,rows)=>zip.text(part(i)).replace('</sheetData>',rows+'</sheetData>');
const text = (col,s)=>'<c r="' + col + '" t="inlineStr"><is><t>' + escape(s) + '</t></is></c>';
const num = (col,n,style=0)=>'<c r="' + col + '" s="' + style + '"><v>' + n + '</v></c>';
const read = bytes=>readBook(bytes,schemas);
test('시트나 열이 없는 양식을 만들지 않고 한국어 내장 시각 서식을 인식한다',()=>{
  assert.throws(()=>createBook({}));
  assert.throws(()=>createBook({문의:[]}));
  for(const id of [32,33,55,56]){
    const style=zip.text(styles).replace('numFmtId="165" fontId=', 'numFmtId="'+id+'" fontId=');
    assert.ok(style.includes('numFmtId="'+id+'"'));
    const parts={[styles]:style,[part(3)]:data(3,row(num('C2',9.5/24,6)))};
    if(id===55||id===56)assert.throws(()=>read(edit(parts)));
    else assert.equal(read(edit(parts)).대기자[0].시작,'09:30');
  }
});
test('비어 있는 시트도 제거한 시트와 구분할 수 있다',()=>{
  const sheets=new Set();
  assert.deepEqual(readBook(createBook(schemas),schemas,sheets),{});
  assert.deepEqual([...sheets],Object.keys(schemas));
});
const row = cells=>'<row r="2">' + cells + '</row>';
const rejected = (changes,pattern)=>assert.throws(()=>read(edit(changes)),e=>e.ops && e.code==='TABLE' && pattern.test(e.message));
function addedFormat(code) {
  return zip.text(styles).replace('numFmts count="3"','numFmts count="4"')
    .replace('</numFmts>','<numFmt numFmtId="167" formatCode="' + code + '"/></numFmts>')
    .replace('cellXfs count="8"','cellXfs count="10"').replace('</cellXfs>','<xf numFmtId="167"/><xf/></cellXfs>');
}

test('첫 시트에서 각 양식으로 이동하고 한글 설명과 고정 머리글을 읽는다. 빈 표는 반환하지 않는다',()=>{
  assert.ok(Buffer.isBuffer(blank));
  const [help,questions,wait] = readBankWorkbook(blank);
  assert.deepEqual(help.at(-2),['문의','고객이 보낸 질문과 내 답장','한 줄에 한 건씩 적으세요.']);
  assert.deepEqual(questions,[schemas.문의]);
  assert.deepEqual(wait,[schemas.대기자]);
  assert.match(zip.text(styles),/맑은 고딕/);
  assert.match(zip.text(part(1)),/location="&apos;문의&apos;!A1"/);
  assert.match(zip.text(part(2)),/topLeftCell="A2" activePane="bottomLeft" state="frozen"/);
  assert.match(zip.text(part(2)),/<sheetFormatPr defaultRowHeight="23"\/>.*<row r="1" ht="30"/);
  assert.match(zip.text(part(2)),/<col min="1" style="4".*?customWidth="1"/);
  assert.deepEqual(read(blank),{});
});

test('시트와 열의 순서가 달라도 이름으로 읽는다. 지운 시트와 빈칸을 허용하고 수식처럼 생긴 글을 보존한다',()=>{
  const xml = zip.text(book).replace(/<sheet name="안내"[^>]*\/>/,'')
    .replace(/(<sheet name="문의"[^>]*\/>)(<sheet name="대기자"[^>]*\/>)/,'$2$1');
  const rows = row(text('A2','  별빛  ')+text('B2','00091')+text('D2','=쇼핑 & 수업')) +
    '<row r="4"/><row r="6">' + text('A6',' ') + '</row>' +
    '<row r="7">' + text('A7','새별') + text('B7','00092') + '</row>';
  const inquiry = data(2,rows).replace('문의번호','임시').replace('고객','문의번호').replace('임시','고객');
  const result = read(edit({[book]:xml,[part(2)]:inquiry}));
  assert.deepEqual(result,{문의:[{고객:'별빛',문의번호:'00091',날짜:'',내용:'=쇼핑 & 수업'},
    {고객:'새별',문의번호:'00092',날짜:'',내용:''}]});
});

test('실제 Excel의 날짜 일련번호, 자정, 시각, 응답기한과 0으로 시작하는 번호 서식을 보존한다',()=>{
  const day = Date.UTC(2026,11,14)/86400000 + 25569;
  const padded = addedFormat('000000');
  for (const mac of [false,true]) {
    const n = day - (mac?1462:0);
    const xml = mac ? zip.text(book).replace('<sheets>','<workbookPr date1904="1"/><sheets>') : zip.text(book);
    const cells = num('A2',13,8) + num('B2',n,5) + num('C2',0,6) + num('D2',9.5/24,6) + num('E2',n+0.5625,7);
    const result = read(edit({[styles]:padded,[book]:xml,[part(3)]:data(3,row(cells))}));
    assert.deepEqual(result,{대기자:[{대기번호:'000013',날짜:'2026-12-14',시작:'00:00',종료:'09:30',응답기한:'2026-12-14 13:30'}]});
  }
});

test('금액과 수량의 Excel 소수 표기는 같은 수로 복구하고 유효 자릿수가 넘으면 멈춘다',()=>{
  const columns={금액검사:['거래번호','금액','단가','수량','매입수량','사용수량']};
  const base=readZip(createBook(columns));
  function parse(cells) {
    const body=base.text(part(2)).replace('</sheetData>',row(cells)+'</sheetData>');
    const result=readBook(writeZip(base,new Map([[part(2),body]])),columns);
    return result.금액검사[0];
  }
  const cells = num('A2',87) + num('B2','-3000') + num('C2','19.989999999999998') + num('D2','0.29999999999999999') +
    num('E2','1.1000000000000001') + num('F2','7.0000000000000007E-2');
  assert.deepEqual(parse(cells),{거래번호:'87',금액:'-3000',단가:'19.99',수량:'0.3',매입수량:'1.1',사용수량:'0.07'});
  assert.equal(parse(num('B2','999999999999999')).금액,'999999999999999');
  assert.equal(parse(text('A2','00001234567890123456')).거래번호,'00001234567890123456');
  for (const number of ['1000000000000000','-1234567890123456','1E+16','0.1234567890123456','1E-999']) {
    assert.throws(()=>parse(num('B2',number)),/B2/);
  }
  assert.throws(()=>parse(num('B2',123,5)),/B2/);
});

test('건너뛴 행, 빈 행 뒤의 번호와 시각은 같은 행에 남고 09:10과 13:20도 분까지 복원한다',()=>{
  const day=Date.UTC(2026,11,14)/86400000+25569;
  const rows = row(num('A2',7,8) + num('C2',550/1440,6) + num('E2',day+800/1440,7)) +
    '<row r="4"/><row r="5"></row><row r="7">' + num('A7',68,8) + num('C7',800/1440,6) + num('E7',day+550/1440,7) + '</row>';
  const result = read(edit({[styles]:addedFormat('0000'),[part(3)]:data(3,rows)}));
  assert.deepEqual(result.대기자.map(r=>[r.대기번호,r.시작,r.응답기한]),
    [['0007','09:10','2026-12-14 13:20'],['0068','13:20','2026-12-14 09:10']]);
});

test('기본 시간 서식과 사용자 지정 일반 및 텍스트 서식, numFmtId가 없는 번호도 허용한다',()=>{
  for (const format of ['[$-x-systime]h:mm:ss AM/PM','hh&quot;day&quot;:mm']) {
    const result = read(edit({[styles]:addedFormat(format),[part(3)]:data(3,row(num('C2',9.5/24,8)))}));
    assert.equal(result.대기자[0].시작,'09:30');
  }
  for (const format of ['General','@']) {
    const rows = row(num('A2',19,8)) + '<row r="3">' + num('A3',27,9) + '</row>';
    const result = read(edit({[styles]:addedFormat(format),[part(2)]:data(2,rows)}));
    assert.deepEqual(result.문의.map(r=>r.문의번호),['19','27']);
  }
});

test('조건부 서식 확장의 xm:f는 셀 수식으로 간주하지 않는다',()=>{
  const extension = '<extLst><ext xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">' +
    '<xm:f>0</xm:f></ext></extLst>';
  const xml = data(2,row(num('A2',91))).replace('</worksheet>',extension + '</worksheet>');
  assert.equal(read(edit({[part(2)]:xml})).문의[0].문의번호,'91');
  rejected({[part(2)]:data(2,row('<c r="B2" t="str"><f>1+1</f><v>2</v></c>'))},/B2의 수식/);
});

test('공유 문자열과 날짜 형식의 셀도 CSV와 같은 글자로 돌려준다',()=>{
  const cells = '<c r="A2" t="s"><v>0</v></c><c r="B2" t="d"><v>2026-12-14T00:00:00</v></c>' +
    '<c r="C2" t="d"><v>14:30:00</v></c><c r="E2" t="d"><v>2026-12-14T08:30:00</v></c>';
  const parts = zip.names().map(k=>[k,k===part(3)?data(3,row(cells)):zip.read(k)]);
  const result = read(newZip([...parts,['xl/sharedStrings.xml','<sst><si><t>0008</t></si></sst>']]));
  assert.deepEqual(result.대기자[0],{대기번호:'0008',날짜:'2026-12-14',시작:'14:30',종료:'',응답기한:'2026-12-14 08:30'});
});

test('중복 시트, 바뀐 이름, 머리글 누락과 중복, 추가 열의 값은 조용히 버리지 않는다',()=>{
  rejected({[book]:zip.text(book).replace('name="대기자"','name="문의"')},/같은 이름/);
  rejected({[book]:zip.text(book).replace('name="대기자"','name="대기명단"')},/시트 이름/);
  for (const replacement of ['','날짜']) rejected({[part(2)]:zip.text(part(2)).replace('고객',replacement)},/첫 줄/);
  rejected({[part(2)]:data(2,row(text('F2','추가 열')))},/제목이 없는 열/);
});

test('캐시된 수식 결과, 병합 셀, 오류 셀, 추정이 필요한 숫자와 시간은 거절한다',()=>{
  rejected({[part(2)]:data(2,row('<c r="A2"><f>1+1</f><v>2</v></c>'))},/수식/);
  rejected({[part(3)]:zip.text(part(3)).replace('</worksheet>','<mergeCells><mergeCell ref="A2:B2"/></mergeCells></worksheet>')},/병합/);
  rejected({[part(2)]:data(2,row('<c r="D2" t="e"><v>#REF!</v></c>'))},/표시 형식/);
  for (const cell of [num('A2','1234567890123456'),num('C2',1,6),num('C2',30/86400,6),num('C2',0.5),
      num('B2',46370.5,5),num('E2',46370+1/86400,7)]) {
    rejected({[part(3)]:data(3,row(cell))},/텍스트/);
  }
  rejected({[part(3)]:data(3,row(num('B2',60,5)))},/표시 형식/);
  assert.throws(()=>read(blank.subarray(0,-10)),{code:'TABLE'});
});

test('표별 행 수와 한 칸의 글자 수, 표 용량과 파일 크기에 한도가 있다',()=>{
  const rows = (count,value)=>Array.from({length:count},(_,n)=>'<row r="' + (n+2) + '">' + text('A'+(n+2),value) + '</row>').join('');
  for (const xml of [rows(5001,'가'),rows(1,'a'.repeat(16001)),rows(46,'가'.repeat(16000))]) {
    assert.throws(()=>read(edit({[part(2)]:data(2,xml)})),{code:'LIMIT',ops:true});
  }
  assert.throws(()=>read(Buffer.alloc(8*1024*1024+1)),{code:'LIMIT',ops:true});
});
