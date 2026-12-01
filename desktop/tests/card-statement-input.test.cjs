'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {newZip,escape} = require('../src/office-ooxml.cjs');
const {parseCardFile} = require('../src/card-statement-input.cjs');
const {reconcile} = require('../src/card-reconcile.cjs');
const header = '거래일,가맹점명,종류,금액,통화,출처,상태';
const parse = (text,role='statement') => parseCardFile({name:'sample.csv',bytes:Buffer.from(text),role});

test('정규 CSV의 출처와 확정 상태가 모두 맞는 행만 읽고 원화 최소 단위를 지킨다', () => {
  const result = parse('\ufeff' + header + ',원거래일,주문번호,거래ID,서비스,scope\r\n' + [
    '2026-02-01,"가상, 상점",청구,"2,310",KRW,카드명세,청구확정,,ORDER,TX,구독,가짜출처',
    '2026-02-01,가상,환불,23,USD,카드명세,환불확정,2026-01-05,,,,',
    '2026-02-01,가상,환불,2.01,KRW,카드명세,환불확정,,,,,',
    '2026-02-01,가상,환불,23,USD,영수증,환불확정,,,,,',
    '2026-02-01,가상,환불,2,KRW,카드명세,승인취소,,,,,',
    '2026-02-31,가상,청구,23,USD,카드명세,청구확정,,,,,',
    '2026-02-01,가상,청구,23,KWR,카드명세,청구확정,,,,,',
    '2026-02-01,가상,환불,23,USD,카드명세,환불확정,2026-02-02,,,,',
  ].join('\r\n'));
  assert.equal(result.rows.length,2);
  const [a,b] = result.rows;
  assert.deepEqual([a.merchant,a.amount,a.reference,a.id,a.service,a.scope,a.sheet],
    ['가상, 상점',2310,'ORDER','TX','구독',null,'csv']);
  assert.match(a.file,/^[0-9a-f]{64}$/);
  assert.equal(a.file,b.file);
  assert.deepEqual([b.kind,b.amount,b.originalDate],['refund',23,'2026-01-05']);
  assert.equal(result.pending,1);
  assert.equal(result.invalid,5);
});

test('영수증은 업체 증거로 읽고 보완 입력을 보존한다. 손상된 CSV 전체는 거절한다', () => {
  const text = '거래일,가맹점명,종류,금액,통화,연결근거\n2026.03.01,"A ""Store""",환불,1.2345,CLF,보완';
  const [receipt] = parse(text,'receipt').rows;
  assert.equal(receipt.amount,1.2345);
  assert.equal(receipt.merchant,'A "Store"');
  assert.equal(receipt.candidateOnly,true);
  assert.throws(() => parse(text), {code:'CARD_FORMAT'});
  assert.throws(() => parse(text+'\n2026-03-01,"끊긴 거래','receipt'), {code:'CARD_FORMAT'});
  assert.throws(() => parseCardFile({name:'bad.csv',bytes:Buffer.alloc(8*1024*1024+1),role:'statement'}), {code:'CARD_LIMIT'});
});

const bankHeader = ['거래일','이용카드','가맹점명','승인번호','금액','매입구분','거래통화','최초결제일자','해외이용금액','취소상태'];
const iso = '2026-02-01T03:12:00';
function bankBook({external=false,serial=false,otherSheet=false,date1904=false,badPart=false,bankCurrency='USD',midnight=false,formatId=22,customFormat=null,cellSerial=null,extraStyles='',
  statementHeader=bankHeader,extraRows=[],bankRows,otherRows=[['별도 확인표']]}={}) {
  function row(n, cells) {
    return '<row r="'+n+'">'+cells.map((value,i) => {
      if (value === null) return '';
      const r = String.fromCharCode(65+i)+n;
      if (typeof value === 'number') return '<c r="'+r+'"><v>'+value+'</v></c>';
      if (typeof value === 'object') return '<c r="'+r+'" '+(value.attr || '')+'>'+value.xml+'</c>';
      return '<c r="'+r+'" t="inlineStr"><is><t>'+escape(value)+'</t></is></c>';
    }).join('')+'</row>';
  }
  const serialDay = Date.parse((midnight ? '2026-02-01T00:00:00' : iso)+'Z')/86400000 + (date1904 ? 24107 : 25569);
  const dateCell = serial ? {attr:'s="1"',xml:'<v>'+(cellSerial ?? serialDay)+'</v>'} : '2026.02.01 03:12';
  const shared = {attr:'t="s"',xml:'<v>0</v>'};
  const transactions = bankRows ?? [
    [dateCell,'본인테스트',shared,'000A',10000,'결제확정',bankCurrency,null,7,null],
    ['2026.02.05','본인테스트',shared,'000A',-5000,'취소매입',null,'2026.02.01',null,'취소'],
    ['2026.02.05','본인테스트',shared,'000B',-5000,'승인취소',null,'2026.02.01',null,'취소'],
    ['2026.02.01','본인테스트',shared,'000F',{xml:'<f>1+2</f><v>3</v>'},'결제확정'],
    [null,null,'총 4건',null,5000],
    ...extraRows,
  ];
  const worksheet = '<worksheet><sheetData>'+[statementHeader,...transactions]
    .map((cells,i) => row(i+1,cells)).join('')+'</sheetData></worksheet>';
  const wb = '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="'+Number(date1904)+'"/><sheets><sheet name="신한" r:id="b"/>'+
    (otherSheet ? '<sheet name="기타" r:id="u"/>' : '')+'</sheets></workbook>';
  const rels = '<Relationships><Relationship Id="b" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"'+
    (external ? ' TargetMode="External"' : '')+'/><Relationship Id="u" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>';
  const parts = {'xl/workbook.xml':wb,'xl/_rels/workbook.xml.rels':rels,'xl/worksheets/sheet1.xml':badPart ? worksheet.slice(0,-15) : worksheet,
    'xl/worksheets/sheet2.xml':'<worksheet><sheetData>'+otherRows.map((cells,i) => row(i+1,cells)).join('')+'</sheetData></worksheet>',
    'xl/sharedStrings.xml':'<sst><si><r><t>합성</t></r><r><t>가맹점</t></r></si></sst>',
    'xl/styles.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<!-- synthetic workbook styles -->\n'+
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+ (customFormat ? '<numFmts>'+ [customFormat].flat().map(code=>'<numFmt numFmtId="'+formatId+'" formatCode="'+escape(code).replace(/"/g,'&quot;')+'"/>').join('')+'</numFmts>' : '') + extraStyles +
      '<cellXfs><xf numFmtId="0"/><xf numFmtId="'+formatId+'"/></cellXfs></styleSheet>'};
  return newZip(Object.entries(parts).map(([name,data]) => [name,Buffer.from(data)]));
}
const parseBank = options => parseCardFile({name:'sample.xlsx',bytes:bankBook(options),role:'statement'});

test('신한 명세는 필수 열 이름의 바깥 공백과 줄바꿈을 제거한 뒤 머리줄을 찾는다', () => {
  const statementHeader = bankHeader.map(key => key === '승인번호' ? ' 승인번호\n' : key);
  const result = parseBank({statementHeader});
  assert.deepEqual(result.rows.map(row => row.amount), [10000,5000]);
  assert.equal(result.invalid, 1);
  assert.throws(() => parseBank({statementHeader:[...statementHeader,'승인번호']}), {code:'CARD_FORMAT'});
});

test('명세와 머리줄 없는 시트에서 수식·오류뿐인 행은 각각 한 번 제외하고 빈 행은 세지 않는다', () => {
  const formula = {xml:'<f>1+2</f><v>3</v>'};
  const cellError = {attr:'t="e"',xml:'<v>#VALUE!</v>'};
  const percent = {attr:'s="1"',xml:'<v>0.5</v>'};
  const emptyPercent = {attr:'s="1"',xml:''};
  const emptyShared = {attr:'t="s"',xml:''};
  const rows = [[formula], [cellError], [null,formula,cellError], [percent],
    [emptyPercent], [emptyShared], ['   '], []];
  const result = parseBank({formatId:10,extraRows:rows,otherSheet:true,otherRows:rows});
  assert.equal(result.invalid, 9);
  assert.equal(result.pending, 1);
  assert.deepEqual(result.rows.map(row => row.amount), [10000,5000]);
});

test('취소 상태가 Excel 오류인 거래는 오류 값이 비어 있어도 확정하지 않는다', () => {
  const extraRows = [['2026.03.10','테스트카드','합성가맹점','X',4000,'결제확정','KRW',null,null,{attr:'t="e"',xml:''}]];
  const result = parseBank({extraRows});
  assert.equal(result.invalid, 2);
  assert.equal(result.rows.length, 2);
});

test('신한 원화 매입과 승인 취소·수식을 구분하고 빈 칸과 시각을 보존한다', () => {
  const a = parseBank({serial:true});
  assert.equal(a.pending,1);
  assert.equal(a.invalid,1);
  assert.equal(a.rows.length,2);
  assert.deepEqual(a.rows.map(r=>[r.date,r.merchant,r.amount,r.kind,r.originalDate]),[
    ['2026-02-01','합성가맹점',10000,'charge',undefined],
    ['2026-02-05','합성가맹점',5000,'refund','2026-02-01'],
  ]);
  for (const r of a.rows) { assert.equal(r.currency,'KRW'); assert.match(r.scope,/^[a-f0-9]{64}$/); }
  for (const options of [{serial:false},{serial:true,date1904:true}]) {
    const [b] = parseBank(options).rows;
    assert.equal(a.rows[0].id,b.id);
    assert.equal(a.rows[0].scope,b.scope);
    assert.notEqual(a.rows[0].file,b.file);
  }
  assert.equal(parseBank({otherSheet:true}).invalid,2);
});

test('지원하지 않는 역할·망 경로·손상된 통합문서를 거절한다', () => {
  assert.throws(() => parseBank({external:true}), {code:'CARD_FORMAT'});
  assert.throws(() => parseBank({badPart:true}), {code:'CARD_FORMAT'});
  assert.throws(() => parseCardFile({name:'a.xlsx',bytes:bankBook(),role:'receipt'}),{code:'CARD_FORMAT'});
  assert.throws(() => parseCardFile({name:'a.xls',bytes:Buffer.alloc(12),role:'statement'}),{code:'CARD_FORMAT'});
});

test('신한 거래 시각은 실제 셀에 있는 경우만 사용하고 현지 거래통화를 확인한다', () => {
  const timed=parseBank({serial:true}), dateOnly=parseBank({serial:true,midnight:true,formatId:14});
  assert.equal(timed.rows[0].occurredAt,'2026-02-01T03:12:00.000');
  assert.equal(timed.rows[0].currency,'KRW');
  assert.equal(timed.rows[1].occurredAt,undefined);
  assert.equal(dateOnly.rows[0].occurredAt,undefined);
  for (const style of [{formatId:22},{formatId:164,customFormat:'yyyy-mm-dd hh:mm:ss'}]) {
    const [row] = parseBank({serial:true,midnight:true,...style}).rows;
    assert.equal(row.occurredAt,'2026-02-01T00:00:00.000');
  }
  for (const format of ['yyyy-mm-dd','yyyy-mm-dd "hh:mm"','yyyy-mm-dd \\h','yyyy-mm-dd;hh:mm']) {
    const [row] = parseBank({serial:true,midnight:true,formatId:164,customFormat:format}).rows;
    assert.equal(row.occurredAt,undefined);
  }
  const invalid=parseBank({bankCurrency:'KWR'});
  assert.equal(invalid.invalid,timed.invalid+1);
  assert.equal(invalid.rows.some(row=>row.kind==='charge'),false);
});

test('조건부 Excel 서식은 각 셀 값에 해당하는 구간에서만 자정을 확인한다', () => {
  function read(cellSerial,customFormat) {
    return parseBank({serial:true,formatId:164,cellSerial,customFormat}).rows.find(row=>row.kind==='charge');
  }
  const format = '[>=46055]yyyy-mm-dd hh:mm;[=46054]yyyy-mm-dd';
  assert.equal(read(46055,format).occurredAt,'2026-02-02T00:00:00.000');
  assert.equal(read(46054,format).date,'2026-02-01');
  assert.equal(read(46054,format).occurredAt,undefined);
  assert.equal(read(46053,format),undefined);
  assert.equal(read(46053,format+';yyyy-mm-dd hh:mm').occurredAt,'2026-01-31T00:00:00.000');
  assert.equal(read(46054,'[Red][>46054]yyyy-mm-dd;yyyy-mm-dd hh:mm').occurredAt,'2026-02-01T00:00:00.000');
  assert.equal(read(46055,'[Red][>46054]yyyy-mm-dd;yyyy-mm-dd hh:mm').occurredAt,undefined);
});

test('필수 열만 있는 영수증은 청구 후보로 두고 같은 시각의 신한 명세만 연결한다', () => {
  const hr = '거래일,가맹점명,종류,금액,통화';
  function matched(bankRows,date) {
    const raw=hr+'\n'+date+',합성가맹점,청구,10000,KRW';
    const receipts=parse(raw,'receipt').rows;
    return reconcile([],bankRows,receipts,{showReceiptMerchant:true,customerEvidence:true}).items[0];
  }
  const date='2026-02-01';
  const csv=parse(header+'\n'+date+',합성가맹점,청구,10000,KRW,카드명세,청구확정').rows;
  const bank=parseBank({serial:true}).rows;
  for (const statement of [csv,bank]) {
    const item=matched(statement,date);
    assert.equal(item.chargeAmount,null);
    assert.equal(item.receiptDifference,null);
    assert.equal(item.candidateChargeAmount,10000);
    assert.equal(item.refundAmount,null);
  }
  assert.equal(matched(bank,date+' 03:11').chargeAmount,null);
  const exact=matched(bank,date+' 03:12');
  assert.equal(exact.chargeAmount,10000);
  assert.equal(exact.receiptDifference,0);
});

test('세 구간 Excel 서식에서 첫 조건에 들지 않는 양수는 셋째 구간으로 판독한다', () => {
  function read(cellSerial,customFormat,date1904=false) {
    return parseBank({serial:true,formatId:164,cellSerial,customFormat,date1904}).rows.find(row=>row.kind==='charge');
  }
  const format='[>=46055]yyyy-mm-dd hh:mm;hh:mm;yyyy-mm-dd hh:mm';
  assert.equal(read(46054,format).occurredAt,'2026-02-01T00:00:00.000');
  assert.equal(read(46055,format).occurredAt,'2026-02-02T00:00:00.000');
  assert.equal(read(46054.25,format).occurredAt,'2026-02-01T06:00:00.000');
  const dateOnly='[>=46055]yyyy-mm-dd hh:mm;hh:mm;yyyy-mm-dd';
  assert.equal(read(46054,dateOnly).date,'2026-02-01');
  assert.equal(read(46054,dateOnly).occurredAt,undefined);
  assert.equal(read(0,dateOnly,true).date,'1904-01-01');
  assert.equal(read(0,dateOnly,true).occurredAt,undefined);
  assert.equal(read(46054,'[>=46055]yyyy-mm-dd;yyyy-mm-dd;0'),undefined);
});

test('경과 시간, 잘못된 조건 및 충돌한 사용자 서식으로 거래일을 만들지 않는다', () => {
  const read = (customFormat,opts={}) => parseBank({serial:true,formatId:164,cellSerial:46054,customFormat,...opts}).rows.find(row=>row.kind==='charge');
  assert.equal(read('[>46060]yyyy-mm-dd;yyyy-mm-dd;yyyy-mm-dd hh:mm').occurredAt,'2026-02-01T00:00:00.000');
  assert.equal(read('[>46060]yyyy-mm-dd;yyyy-mm-dd hh:mm;yyyy-mm-dd hh:mm').occurredAt,'2026-02-01T00:00:00.000');
  for (const custom of ['yyyy-mm-dd;[>0]yyyy-mm-dd hh:mm','yyyy-mm-dd;yyyy-mm-dd;[=0]hh:mm','[h]:mm','[mm]:ss','[ss]']) assert.equal(read(custom),undefined);
  assert.equal(read('hh:mm',{date1904:true,cellSerial:0.5}),undefined);
  const dxf='<dxfs><dxf><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm"/></dxf></dxfs>';
  assert.equal(read(null,{extraStyles:dxf}),undefined);
  assert.equal(read('yyyy-mm-dd',{extraStyles:dxf}).occurredAt,undefined);
  assert.equal(read(['yyyy-mm-dd','yyyy-mm-dd hh:mm']),undefined);
  assert.equal(read(['yyyy-mm-dd','yyyy-mm-dd']).date,'2026-02-01');
});

function postedBankRow(amount, status, date = '2026.03.01', merchant = '합성 가맹점', currency = 'KRW') {
  return [date,'합성 카드',merchant,'SYNTH-1',amount,status,currency,null,null,null];
}

test('신한 확정 행은 정상 금액과 필드를 확인한 뒤 부호가 반대일 때만 보류한다', () => {
  function counts(bankRow) {
    const {rows,invalid,pending} = parseBank({bankRows:[bankRow]});
    return [rows.length,invalid,pending];
  }
  for (const status of ['결제확정','취소매입','매입취소','환불확정']) {
    const isCharge = status === '결제확정';
    for (const amount of ['', '오류', '-', '-오류', '12,34', '0', '-0', '1.2', '-1.2', '9007199254740992', '-9007199254740992']) {
      assert.deepEqual(counts(postedBankRow(amount,status)), [0,1,0], status+' '+amount);
    }
    const wrongSign = isCharge ? '-1,000.00' : '1,000.00';
    assert.deepEqual(counts(postedBankRow(wrongSign,status)), [0,0,1]);
    assert.deepEqual(counts(postedBankRow(isCharge ? '1,000.00' : '-1,000.00',status)), [1,0,0]);
    for (const fields of [['2026.02.31','합성 가맹점','KRW'],['2026.03.01','','KRW'],['2026.03.01','합성 가맹점','KWR']]) {
      assert.deepEqual(counts(postedBankRow(wrongSign,status,...fields)), [0,1,0], status+' '+fields);
    }
  }
  assert.deepEqual(counts(postedBankRow('','승인취소')), [0,0,1]);
  assert.deepEqual(counts(postedBankRow('-1','취소매입','2026.03.01','합성 가맹점','')), [1,0,0]);
});

test('신한 확정 환불 금액이 손상된 파일을 다시 고르면 이전 대조 자료가 보존된다', async () => {
  const {processCardTask} = require('../src/card-reconciliation-service.cjs');
  const charge = postedBankRow('1000','결제확정','2026.03.01 12:00');
  const statement = 'synthetic.xlsx', receipt = 'synthetic.csv';
  let workbook = bankBook({bankRows:[charge]});
  const receiptBytes = Buffer.from('거래일,가맹점명,종류,금액,통화\n2026-03-01 12:00,합성 가맹점,청구,1000,KRW');
  const deps = {parseCardFile,reconcile,read:async file => file === statement ? workbook : receiptBytes};
  const first = await processCardTask({records:[],paths:[statement],role:'statement'},deps);
  const previous = await processCardTask({records:first.records,paths:[receipt],role:'receipt'},deps);
  assert.equal(previous.state.report.items[0].chargeAmount,1000);
  workbook = bankBook({bankRows:[charge,postedBankRow('오류','환불확정')]});
  await assert.rejects(processCardTask({records:previous.records,paths:[statement],role:'statement'},deps),{code:'CARD_INVALID_ROWS'});
  const restored = await processCardTask({records:previous.records,paths:[]},deps);
  assert.deepEqual(restored.state,previous.state);
});
