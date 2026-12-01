import test from 'node:test';
import assert from 'node:assert/strict';
import {createCardReconciliationView} from '../renderer/card-reconciliation.mjs';
import {parseCardFile} from '../src/card-statement-input.cjs';
import {reconcile} from '../src/card-reconcile.cjs';
import {createOrbRooms} from '../renderer/orb-rooms.mjs';

function sample(label, fields = {}) {
  return {label, date:'2026-01-02', currency:'KRW', receiptAmount:10000, chargeAmount:10000,
    receiptDifference:0, chargeDifference:0, refundAmount:null, refundExpected:null,
    refundStatus:'대상 아님', issues:[], ...fields};
}
function result(items) {
  return {ok:true, statementFiles:1, receiptFiles:1, statementRows:items.length, receiptRows:items.length,
    pending:0, invalid:0, report:{items,unmatchedEntries:[],duplicateStatements:0,duplicateReceipts:0,
      suspectedDuplicateStatements:0,suspectedDuplicateReceipts:0}};
}
function screen({items = [], select, status} = {}) {
  let owner = 'fixture-A';
  const bridge = {select, status:status || (async () => result(items)), compare:async () => result(items),
    clear:async () => ({ok:true,report:null})};
  const view = createCardReconciliationView({getOwner:() => owner, changed:() => {}, getBridge:() => bridge});
  return {view, show:() => view.lines().flat(Infinity).join(' '), switchTo:id => {owner=id;}};
}

test('shows the posted refund status and matched zero difference on the same order', async () => {
  const {view,show} = screen({items:[sample('완료 서점',{refundAmount:1000,refundStatus:'환불액 확인'})]});
  await view.handle('card-open');
  assert.match(show(), /완료 서점/);
  assert.match(show(), /환불액 확인/);
  assert.doesNotMatch(show(), /부분 환불|부분 반영/);
  assert.match(show(), /(?:차이|차액)[^·\n]{0,16}?\b0원/);
});

test('vendor notice shows both expected and actually posted amounts', async () => {
  const {view,show}=screen({items:[sample('부분 사례',{refundAmount:1500,refundExpected:4000,refundStatus:'부분 반영'})]});
  await view.handle('card-open');
  assert.match(show(),/부분 반영/);
  assert.match(show(),/4,000원/);
  assert.match(show(),/1,500원/);
});

test('a late response from a previous customer cannot remove the current customer report', async () => {
  let finishFirst;
  const {view,show,switchTo} = screen({status:owner=>owner==='fixture-A' ? new Promise(resolve=>{finishFirst=resolve;}) :
    Promise.resolve(result([sample('둘째 회원 화면')]))});
  const old = view.handle('card-open');
  switchTo('fixture-B');
  show();
  await view.handle('card-open');
  finishFirst(result([sample('첫째 회원 화면')]));
  await old;
  assert.match(show(),/둘째 회원 화면/);
  assert.doesNotMatch(show(),/첫째 회원 화면/);
  switchTo(null);
  assert.deepEqual(view.lines(),[]);
});

test('two rapid selections preserve the first successful report', async () => {
  let complete, calls=0;
  const {view,show}=screen({select:async () => {
    calls++;
    if (calls>1) return {ok:false,code:'CARD_BUSY'};
    return new Promise(resolve=>{complete=resolve;});
  }});
  await view.handle('card-open');
  const first=view.handle('card-statement');
  const second=view.handle('card-receipt');
  complete(result([sample('완료한 자료')]));
  await Promise.all([first,second]);
  assert.match(show(),/완료한 자료/);
  assert.equal(calls,1);
});

test('canceling or rejecting the next file leaves the previously confirmed report visible', async () => {
  const replies=[{ok:true,canceled:true},{ok:false,code:'CARD_INVALID_ROWS'}];
  const {view,show}=screen({items:[sample('검증 완료 상점')], select:async()=>replies.shift()});
  await view.handle('card-open');
  for (const message of [/취소/, /유효하지|처리하지|형식/]) {
    await view.handle('card-receipt');
    assert.match(show(),message);
    assert.match(show(),/검증 완료 상점/);
  }
});

test('pages include unmatched posted rows and ambiguous amounts are identified as candidates', async () => {
  const items=Array.from({length:12},(_,i)=>sample('가게 '+(i+1)));
  items[0]=sample('모호한 금액',{chargeAmount:null,chargeDifference:null,receiptDifference:null,
    candidateChargeAmount:10400,candidateChargeDifference:400,issues:['원거래 확인 필요']});
  const data=result(items);
  data.report.unmatchedEntries=[{merchant:'미연결 상점',source:'statement',kind:'refund',currency:'KRW',
    date:'2026-01-10',amount:1100,uncertain:false,candidateOnly:false}];
  const {view,show}=screen({status:async()=>data});
  await view.handle('card-open');
  assert.match(show(),/차액 미확인/);
  assert.match(show(),/청구 후보 10,400원/);
  assert.match(show(),/주문번호/);
  const candidateLine=view.lines().find(([kind,text])=>kind==='say'&&text.includes('모호한 금액'))[1];
  assert.doesNotMatch(candidateLine.split(' · ').at(-1),/시각|시간/);
  assert.doesNotMatch(show(),/미연결 상점/);
  view.handle('card-next');
  assert.match(show(),/미연결 상점/);
  assert.match(show(),/1,100원/);
  view.handle('card-prev');
  assert.match(show(),/모호한 금액/);
});

test('청구 후보의 금액 차이와 복수 거래에 맞는 확인 방법을 결과 줄에 표시한다', async () => {
  const hr='거래일,가맹점명,종류,금액,통화';
  const statement=hr+',출처,상태\n'+[
    '2026-03-01,합성단일,청구,10000,KRW,카드명세,청구확정',
    '2026-03-01 10:00,합성차액,청구,10400,KRW,카드명세,청구확정',
    '2026-03-01 10:00,합성복수,청구,10000,KRW,카드명세,청구확정',
    '2026-03-01 15:00,합성복수,청구,20000,KRW,카드명세,청구확정',
  ].join('\n');
  const receipt=hr+'\n'+[
    '2026-03-01,합성단일,청구,10000,KRW',
    '2026-03-01 10:00,합성차액,청구,10000,KRW',
    '2026-03-01 10:00,합성복수,청구,10000,KRW',
  ].join('\n');
  const parse=(csv,role)=>parseCardFile({name:'synthetic.csv',role,bytes:Buffer.from(csv)}).rows;
  const {items}=reconcile([],parse(statement,'statement'),parse(receipt,'receipt'),{showReceiptMerchant:true,customerEvidence:true});
  const {view}=screen({items});
  await view.handle('card-open');
  const resultFor = merchant=>view.lines().find(([kind,text])=>kind==='say' && text.includes(merchant))[1];
  const single=resultFor('합성단일'), different=resultFor('합성차액'), ambiguous=resultFor('합성복수');
  for (const line of [single,different,ambiguous]) {
    assert.match(line,/카드 청구 미확인/);
    assert.match(line,/주문번호/);
  }
  assert.match(single,/시각|시간/);
  assert.match(different,/추정 차액 400원/);
  assert.doesNotMatch(different.split(' · ').at(-1),/시각|시간/);
  assert.match(ambiguous,/카드 청구를 한 거래로 특정할 수 없음/);
  assert.doesNotMatch(ambiguous.split(' · ').at(-1),/시각|시간/);
});

test('구독이 없어도 사용 가능한 카드 기능만 보이고 회원이 바뀌면 기존 대조를 지운다', async (t) => {
  const oldDesktop=Object.getOwnPropertyDescriptor(globalThis,'synkDesktop');
  t.after(()=>{if(oldDesktop)Object.defineProperty(globalThis,'synkDesktop',oldDesktop);else delete globalThis.synkDesktop;});
  let owner='synthetic-owner';
  const rooms=createOrbRooms({getOwner:()=>owner});
  Object.defineProperty(globalThis,'synkDesktop',{value:{cardReconciliation:{}},configurable:true,writable:true});
  assert.equal(rooms.costRow(),null);
  globalThis.synkDesktop.cardReconciliation.status=async()=>result([sample('첫 회원 전용')]);
  assert.match(JSON.stringify(rooms.costRow()),/card-open/);
  assert.equal(rooms.costRow().cardFeatureName,'명세·영수증 대조');
  assert.equal(rooms.costRow().val,rooms.costRow().cardFeatureName);
  await rooms.handle({room:'subs',key:'cost',act:'card-open'});
  assert.match(JSON.stringify(rooms.costRow()),/첫 회원 전용/);
  owner=null;
  assert.equal(rooms.costRow(),null);
  owner='synthetic-owner';
  assert.doesNotMatch(JSON.stringify(rooms.costRow()),/첫 회원 전용/);
});

test('파일 선택 도중 화면을 닫고 다시 열면 끝난 선택의 오류를 볼 수 있다', async () => {
  let finishSelection, statusCalls=0;
  const {view,show}=screen({status:async()=>{statusCalls++;return result([]);},select:()=>new Promise(resolve=>{finishSelection=resolve;})});
  await view.handle('card-open');
  const pending=view.handle('card-statement');
  view.handle('card-close');
  await view.handle('card-open');
  assert.match(show(),/처리 중/);
  finishSelection({ok:false,code:'CARD_FORMAT'});
  await pending;
  assert.equal(statusCalls,1);
  assert.match(show(),/파일 형식이 맞지 않습니다/);
  assert.doesNotMatch(show(),/처리 중/);
});

test('명세와 영수증의 통화 최소 단위와 양수·음수 차액을 결과에 그대로 표시한다', async () => {
  const examples=[
    ['KRW','10000','9999','10,000원','9,999원','1원'],
    ['USD','10.01','10.02','10.01 USD','10.02 USD','-0.01 USD'],
    ['KWD','2.001','2','2.001 KWD','2 KWD','0.001 KWD'],
    ['CLF','1.2346','1.2345','1.2346 CLF','1.2345 CLF','0.0001 CLF'],
    ['UYW','1.2345','1.2346','1.2345 UYW','1.2346 UYW','-0.0001 UYW'],
    ['JPY','13','13','13 JPY','13 JPY','0 JPY'],
  ];
  const csv=(role)=>{
    const lines=['거래일,가맹점명,종류,금액,통화,출처,상태,주문번호'];
    for(const [currency,charge,receipt] of examples){
      const amount=role==='statement'?charge:receipt;
      const state=role==='statement'?'카드명세,청구확정':'영수증,결제완료';
      lines.push('2026-03-01,합성'+currency+',청구,'+amount+','+currency+','+state+',ORD-'+currency);
    }
    if(role==='receipt')lines.push('2026-03-01,미확인합성,청구,1.2345,CLF,영수증,결제완료,ORD-UNKNOWN');
    const parsed=parseCardFile({role,name:'synthetic.csv',bytes:Buffer.from(lines.join('\n'))});
    assert.equal(parsed.invalid,0);
    return parsed.rows;
  };
  const {items}=reconcile([],csv('statement'),csv('receipt'),{showReceiptMerchant:true,customerEvidence:true});
  items.push(sample('음수영',{currency:'CLF',chargeAmount:-0,receiptAmount:0,receiptDifference:-0}));
  const {view}=screen({items});
  await view.handle('card-open');
  const text=merchant=>view.lines().find(([kind,line])=>kind==='say' && line.includes(merchant))[1];
  for(const [code,,,charge,receipt,difference] of examples){
    const line=text('합성'+code);
    assert.ok(line.includes('카드 청구 '+charge),line);
    assert.ok(line.includes('영수증 '+receipt),line);
    assert.ok(line.includes('차액 '+difference),line);
  }
  assert.match(text('미확인합성'),/카드 청구 미확인 · 영수증 1\.2345 CLF · 차액 미확인/);
  assert.match(text('음수영'),/카드 청구 0 CLF · 영수증 0 CLF · 차액 0 CLF/);
});

test('customers can copy both help examples and read them as a statement and a receipt', async () => {
  const {view,show}=screen();
  await view.handle('card-open');
  await view.handle('card-help');
  assert.match(show(), /첫\s*줄/);
  const csvLines=view.lines().filter(([kind])=>kind==='cmd').flatMap(([,text])=>text.split(/\r?\n/));
  const headers=csvLines.flatMap((text,index)=>text.split(',').includes('가맹점명') ? [index] : []);
  assert.equal(headers.length,2);
  for (const [index,role] of ['statement','receipt'].entries()) {
    const rows=csvLines.slice(headers[index],headers[index+1]);
    const parsed=parseCardFile({name:'help.csv',role,bytes:Buffer.from(rows.join('\n'))});
    assert.equal(parsed.invalid,0);
    assert.equal(parsed.pending,0);
    assert.ok(parsed.rows.length>0);
    assert.ok(parsed.rows.every(row=>row.merchant && row.currency==='KRW' && row.amount>0));
  }
  for (const status of ['청구확정','환불확정','결제완료','환불완료']) assert.ok(show().includes(status));
});

test('same-member authentication renewal explains retry while preserving the previous results', async () => {
  const {view,show}=screen({items:[sample('기존에 확인한 서점')],select:async()=>({ok:false,code:'AUTH_RENEWING'})});
  await view.handle('card-open');
  await view.handle('card-receipt');
  assert.match(show(),/잠시/);
  assert.match(show(),/기존에 확인한 서점/);
  assert.doesNotMatch(show(),/로그인이 필요|회원이 변경/);
});

test('파일 선택이 즉시 대조되며 같은 파일을 다시 골라 변경 사항을 반영하도록 안내한다', async () => {
  let price=10000,reads=0;
  const {view,show}=screen({select:async()=>{
    reads++;
    return result([sample('합성 상점',{receiptAmount:price,chargeAmount:10500,receiptDifference:10500-price})]);
  }});
  await view.handle('card-open');
  const buttons=view.lines().filter(([kind])=>kind==='acts').flatMap(([,controls])=>controls.map(control=>control[1]));
  assert.ok(buttons.includes('card-statement')&&buttons.includes('card-receipt'));
  assert.ok(!buttons.includes('card-compare'));
  assert.match(show(),/같은 파일/);
  await view.handle('card-receipt');
  assert.match(show(),/차액 500원/);
  price=9700;
  await view.handle('card-compare');
  assert.match(show(),/차액 500원/);
  await view.handle('card-receipt');
  assert.equal(reads,2);
  assert.match(show(),/차액 800원/);
});

test('영수증과 명세의 차액을 고객 문구로 보여주고 보류된 행만 센다',async()=>{
  const data=result([sample('합성 차액',{chargeAmount:10500,receiptDifference:500,
    issues:['카드 청구액과 기준액이 다름']})]);
  data.pending=2;
  const {view,show}=screen({status:async()=>data,select:async()=>({ok:false,code:'CARD_INVALID_ROWS'})});
  await view.handle('card-open');
  assert.doesNotMatch(show(),/기준액|형식 제외/);
  assert.match(show(),/영수증 금액이 다름/);
  assert.match(show(),/보류·미확정 2행/);
  await view.handle('card-statement');
  const message=view.lines().find(([kind])=>kind==='live')[1];
  for (const word of ['명세','영수증','출처','상태','날짜','금액','형식 도움']) assert.ok(message.includes(word),message);
  assert.match(show(),/차액 500원/);
});

test('명세와 영수증의 가맹점 표기나 통화가 다르면 두 원자료를 확인하도록 안내한다',async()=>{
  const parse=(role,merchant,currency)=>{
    const isCard=role==='statement', hdr='거래일,가맹점명,종류,금액,통화,출처,상태,주문번호';
    const row=['2026-04-01',merchant,'청구','3500',currency,...(isCard?['카드명세','청구확정']:['영수증','결제완료']),'TEST-A'];
    const parsed=parseCardFile({role,name:'synthetic.csv',bytes:Buffer.from(hdr+'\n'+row.join(','))});
    assert.equal(parsed.invalid,0);
    return parsed.rows;
  };
  for(const [merchant,currency] of [['합성서점','KRW'],['합성 서점','USD'],['합성 서점','KRW']]){
    const data=result([]);
    data.report=reconcile([],parse('statement','합성 서점','KRW'),parse('receipt',merchant,currency),
      {showReceiptMerchant:true,customerEvidence:true});
    const {view}=screen({status:async()=>data});
    await view.handle('card-open');
    const notes=()=>view.lines().filter(([kind])=>kind==='note').map(([,line])=>line);
    const mismatch=merchant!=='합성 서점'||currency!=='KRW';
    assert.equal(data.report.items[0].chargeAmount==null,mismatch);
    assert.equal(notes().some(line=>line.includes('가맹점')&&line.includes('통화')),mismatch);
    await view.handle('card-help');
    const help=notes().join(' ');
    assert.match(help,/띄어쓰기/);
    assert.match(help,/신한[^.]*KRW|KRW[^.]*신한/);
  }
});


test('경고와 형식 도움에 고객이 할 일을 같은 말투로 안내한다',async()=>{
  const errors=['CARD_FORMAT','INVALID_INPUT','CARD_TIMEOUT','AUTH_RENEWING'];
  const {view,show}=screen({select:async()=>({ok:false,code:errors.shift()})});
  await view.handle('card-open');
  while(errors.length) {
    await view.handle('card-statement');
    const message=view.lines().find(([kind])=>kind==='live')[1];
    assert.match(message,/해 주세요/);
    assert.doesNotMatch(message,/확인하세요|시도하세요/);
  }
  await view.handle('card-help');
  assert.doesNotMatch(show(),/첫 줄과 맞추세요|상태 값을 섞지 마세요/);
});

test('후보의 실제 현지 시각과 영수증 시각을 구분하고 날짜만 있는 행에 시각을 만들지 않는다',async()=>{
  const data=result([
    sample('확정 합성',{receiptOccurredAt:'2026-01-02T10:00:00.000',chargeOccurredAt:'2026-01-02T10:00:00.000'}),
    sample('후보 합성',{receiptOccurredAt:'2026-01-02T10:00:01.234',candidateChargeOccurredAt:'2026-01-02T10:00:01.345',
      chargeAmount:null,receiptDifference:null,candidateChargeAmount:10000}),
    sample('날짜 합성'),
  ]);
  data.report.unmatchedEntries=[
    {source:'statement',kind:'charge',currency:'KRW',merchant:'미연결 오후',date:'2026-01-02',occurredAt:'2026-01-02T15:00:00.000',amount:3000},
    {source:'receipt',kind:'charge',currency:'KRW',merchant:'미연결 날짜',date:'2026-01-02',amount:3000},
  ];
  const {view}=screen({status:async()=>data});
  await view.handle('card-open');
  const line=name=>view.lines().find(([kind,text])=>kind==='say'&&text.includes(name))[1];
  assert.match(line('확정 합성'),/영수증 거래 시각 2026-01-02 10:00:00/);
  assert.match(line('확정 합성'),/카드 청구 시각 2026-01-02 10:00:00/);
  assert.doesNotMatch(line('확정 합성'),/\.000|청구 후보 시각/);
  assert.match(line('후보 합성'),/영수증 거래 시각 2026-01-02 10:00:01\.234/);
  assert.match(line('후보 합성'),/청구 후보 시각 2026-01-02 10:00:01\.345/);
  assert.doesNotMatch(line('후보 합성'),/카드 청구 시각/);
  assert.doesNotMatch(line('날짜 합성'),/시각|\d\d:\d\d/);
  assert.match(line('미연결 오후'),/2026-01-02 15:00:00/);
  assert.doesNotMatch(line('미연결 날짜'),/\d\d:\d\d/);
});

test('미대조 명세와 미확정 주문이 함께 남은 경우에만 두 원자료 확인을 안내한다',async()=>{
  for(const [source,statementFiles,receiptFiles,chargeAmounts,expected] of [
    ['statement',1,1,[1000,null],true],['statement',1,1,[null],true],['statement',1,1,[1000],false],
    ['statement',1,1,[0],false],['statement',1,1,[],false],['receipt',1,1,[null],false],
    ['statement',0,1,[null],false],['statement',1,0,[null],false],
  ]) {
    const data=result(chargeAmounts.map((chargeAmount,index)=>sample('합성 주문 '+index,{chargeAmount})));
    Object.assign(data,{statementFiles,receiptFiles});
    data.report.unmatchedEntries=[{source,kind:'charge',currency:'KRW',date:'2026-01-02',merchant:'합성 분리',amount:3000}];
    const {view}=screen({status:async()=>data});
    await view.handle('card-open');
    const note=view.lines().find(([kind,text])=>kind==='note'&&text.includes('띄어쓰기')&&text.includes('통화'));
    assert.equal(!!note,expected);
    if(note) assert.match(note[1],/명세/);
  }
});

test('파일 위치와 XLSX 원본을 확인하는 방법을 알려 주고 이전 합성 결과를 보존한다',async()=>{
  let code;
  const {view,show}=screen({items:[sample('이전 승인')],select:async()=>({ok:false,code})});
  await view.handle('card-open');
  for(const [error,words] of [
    ['CARD_READ',[/공유|네트워크/,/로컬|이 PC/,/복사/,/다시 선택/]],
    ['CARD_LOCAL_UNAVAILABLE',[/이 PC/,/명세·영수증 대조/]],
    ['CARD_INVALID_ROWS',[/신한/,/XLSX/,/원본/,/수식/,/오류/,/머리글|머리줄|헤더/,/CSV/]],
  ]) {
    code=error;
    await view.handle('card-statement');
    const message=view.lines().find(([kind])=>kind==='live')[1];
    for(const word of words) assert.match(message,word);
    assert.match(show(),/이전 승인/);
  }
});

test('각 행의 영수증 주문번호를 확인할 때까지 같은 금액의 별도 청구를 보류한다고 안내한다',async()=>{
  const base={date:'2026-08-01',merchant:'합성 서점',currency:'KRW',kind:'charge',amount:1000};
  const cards=[{...base,reference:'A'},{...base,reference:'B'}];
  const screenFor=async receipts=>{
    const report=reconcile([],cards,receipts,{customerEvidence:true,showReceiptMerchant:true});
    const data=result(report.items);
    data.report=report;
    const {view}=screen({status:async()=>data});
    await view.handle('card-open');
    return {items:report.items,lines:view.lines()};
  };
  const one=await screenFor([{...base,reference:'A'}]);
  assert.equal(one.items[0].chargeAmount,null);
  const statementGuides=lines=>lines.filter(([kind,text])=>kind==='note'&&text.includes('영수증')&&text.includes('청구액')&&text.includes('차액'));
  const notes=statementGuides(one.lines);
  assert.equal(notes.length,1);
  const message=notes[0][1];
  for(const words of [/원본/,/두 번|두 차례|거듭|중복/,/각각|각 명세|각 영수증|각 주문번호/,/주문번호/,/미확인/]) assert.match(message,words);
  assert.match(message,/가맹점|카드사에/);
  const reload=one.lines.filter(([kind,text])=>kind==='note'&&text.includes('자료 비우기'));
  assert.equal(reload.length,1);
  assert.match(reload[0][1],/사본/);
  const item=one.lines.find(([kind,text])=>kind==='say'&&text.includes('카드 청구 미확인'))[1];
  assert.match(item,/주문번호/);
  assert.doesNotMatch(item,/같은 날|중복/);
  const both=await screenFor(cards);
  assert.deepEqual(both.items.map(item=>item.chargeAmount),[1000,1000]);
  assert.equal(statementGuides(both.lines).length,0);
});

test('요금 요약과 카드 자료를 구별하고 요금 줄의 화면 순서를 낭독 이름에 보존한다',async(t)=>{
  const desk=Object.getOwnPropertyDescriptor(globalThis,'synkDesktop');
  t.after(()=>{if(desk)Object.defineProperty(globalThis,'synkDesktop',desk);else delete globalThis.synkDesktop;});
  const snap={ok:true,rows:[{id:'test-c',service:'claude',source:'manual',label:'합성 서비스',state:'ok',price:12000,currency:'KRW',billDay:2}],settings:{}};
  const rooms=createOrbRooms({snapshot:()=>snap, getOwner:()=>'synthetic-owner'});
  Object.defineProperty(globalThis,'synkDesktop',{value:{},configurable:true,writable:true});
  const base=rooms.costRow();
  const button=['명세·영수증 대조','card-open','',''];
  globalThis.synkDesktop.cardReconciliation={status:async()=>result([sample('합성 영수증')])};
  const empty=createOrbRooms({snapshot:()=>null,getOwner:()=>'빈 구독'}).costRow();
  assert.equal(empty.label,[empty.nm,empty.val].join(', ')+'. 자세한 내용은 이 줄 아래에 펼쳐집니다.');
  const closed=rooms.costRow();
  assert.deepEqual(closed.more.slice(0,3),[['head','구독 요금 요약'],base.more[0],['acts',[button]]]);
  assert.deepEqual(closed.more.slice(3),[['head','구독 요금 상세'],...base.more.slice(1)]);
  assert.equal(closed.label,[closed.nm,closed.sub,closed.mid,closed.val,closed.when].filter(Boolean).join(', ')+'. 자세한 내용은 이 줄 아래에 펼쳐집니다.');
  await rooms.handle({room:'solio',key:'cost',act:'card-open'});
  const opened=rooms.costRow();
  assert.deepEqual(opened.more.slice(0,3),[['head','구독 요금 요약'],base.more[0],['head','명세·영수증 대조']]);
  assert.ok(opened.more.findIndex(([kind,text])=>kind==='say'&&text.includes('합성 영수증'))<opened.more.findIndex(([kind,text])=>kind==='head'&&text==='구독 요금 상세'));
  assert.deepEqual(opened.more.slice(-base.more.slice(1).length),base.more.slice(1));
});

test('금액이 다른 복수 명세에서 먼저 일반 거래 식별 방법을 안내한다',async()=>{
  const base={date:'2026-02-03',merchant:'금액 다른 후보',currency:'KRW',kind:'charge'};
  const report=reconcile([], [{...base,amount:1000},{...base,amount:1300}], [{...base,amount:1100}], {customerEvidence:true,showReceiptMerchant:true});
  assert.equal(report.items[0].chargeAmount,null);
  const data={...result(report.items),report};
  const {view}=screen({status:async()=>data});
  await view.handle('card-open');
  const line=view.lines().find(([kind,text])=>kind==='say'&&text.includes('카드 청구 미확인'))[1];
  assert.match(line,/주문번호/);
  assert.match(line.slice(line.indexOf('주문번호')), /없.*미확인|없.*확인할 수 없/);
  assert.doesNotMatch(line,/같은 날|중복|미확정/);
  assert.ok(view.lines().every(([kind,text])=>kind!=='note'||!text.includes('각각')||!text.includes('청구액')));
});

test('중복이 의심되는 영수증이 미대조로 남은 경우에만 영수증 원본 확인 방법을 보여 준다',async()=>{
  const base={date:'2026-02-03',merchant:'영수증 중복',currency:'KRW',kind:'charge',amount:1200,reference:'X'};
  for(const [receipts,expected] of [[[base,base],true],[[base],false]]){
    const report=reconcile([], [base,{...base,merchant:'다른 가게',reference:'Y'}],receipts,{customerEvidence:true,showReceiptMerchant:true});
    if(expected){
      assert.deepEqual(report.items,[]);
      assert.equal(report.unmatchedEntries.filter(e=>e.source==='receipt'&&e.uncertain).length,2);
    }else{
      assert.equal(report.items[0].chargeAmount,1200);
      assert.ok(report.unmatchedEntries.some(e=>e.source==='statement'));
    }
    const {view}=screen({status:async()=>({...result(report.items),report})});
    await view.handle('card-open');
    const notes=view.lines().filter(([k])=>k==='note').map(x=>x[1]);
    const receiptGuide=notes.find(text=>text.includes('주문번호')&&text.includes('영수증')&&text.includes('시각'));
    const reload=notes.filter(text=>text.includes('자료 비우기')&&text.includes('사본'));
    assert.equal(!!receiptGuide,expected);
    assert.equal(reload.length,expected?1:0);
    if(expected){
      assert.match(receiptGuide,/서로 다른 주문번호|각각의 주문번호/);
      assert.match(receiptGuide,/시각만|시간만/);
      const clear=reload[0].indexOf('자료 비우기'),statement=reload[0].indexOf('명세 추가'),receipt=reload[0].indexOf('영수증 추가');
      assert.ok(clear>=0&&statement>clear&&receipt>statement);
    }
  }
});

test('중복 의심 환불 명세를 별도 구매 청구로 설명하지 않는다',async()=>{
  const data=result([]);
  data.report.suspectedDuplicateStatements=2;
  data.report.unmatchedEntries=[{source:'statement',kind:'refund',uncertain:true,merchant:'합성 환불',amount:500,currency:'KRW',date:'2026-02-03'}];
  const {view}=screen({status:async()=>data});
  await view.handle('card-open');
  assert.ok(view.lines().every(([kind,text])=>kind!=='note'||!text.includes('각각')||!text.includes('청구액')));
});

test('미대조 환불은 미확인 주문과 함께 있을 때만 원래 구매 확인을 안내한다',async()=>{
  const purchase={date:'2026-02-03',merchant:'합성 환불',currency:'KRW',kind:'charge',amount:10000,reference:'P'};
  const bankPurchase={...purchase,amount:10500};
  const notice={...purchase,date:'2026-02-05',kind:'refund',amount:7000,originalDate:purchase.date};
  const refund={...notice,amount:4000,reference:'',originalDate:''};
  for(const [bankRows,receiptRows,showGuide,amount] of [
    [[bankPurchase,refund],[purchase,notice],true,null],
    [[bankPurchase,{...refund,originalDate:purchase.date}],[purchase,notice],false,4000],
    [[bankPurchase,{...refund,originalDate:purchase.date},{...refund,date:'2026-02-08',amount:3000}],[purchase,notice],true,4000],
    [[bankPurchase,{...refund,originalDate:purchase.date,amount:7000},{...refund,date:'2026-02-08',amount:3000}],[purchase,notice],false,7000],
    [[bankPurchase,refund],[purchase],false,null],
    [[bankPurchase,{...purchase,merchant:'무관 명세',reference:'other'}],[purchase,notice],false,null],
  ]){
    const report=reconcile([],bankRows,receiptRows,{customerEvidence:true,showReceiptMerchant:true});
    const {view}=screen({status:async()=>({...result(report.items),report})});
    await view.handle('card-open');
    const notes=view.lines().filter(([k])=>k==='note').map(x=>x[1]);
    const hint=notes.find(text=>text.includes('환불')&&text.includes('원거래일'));
    assert.equal(!!hint,showGuide);
    assert.equal(report.items[0].chargeAmount,10500);
    assert.equal(report.items[0].receiptDifference,500);
    assert.equal(report.items[0].refundAmount,amount);
    assert.ok(!notes.some(text=>text.includes('연결되지 않은 명세의 가맹점명')));
    if(showGuide){
      assert.equal(report.items[0].refundExpected,7000);
      assert.equal(report.items[0].refundStatus,amount===null?'미확인':'부분 반영');
      assert.match(hint,/구매|원거래/);
    }
  }
});

test('페이지 경계에서 지난 행을 다시 포맷하지 않고 화면 안내 조건을 또 검색하지 않는다',async()=>{
  let labels=0,chargeReads=0;
  const records=Array.from({length:32},(_,i)=>({
    ...sample('구매 '+i), get label(){labels++;return '구매 '+i;},get chargeAmount(){chargeReads++;return 10000;}
  }));
  const data=result(records);
  data.report.unmatchedEntries=[{source:'statement',kind:'charge',merchant:'다른 명세',amount:500,currency:'KRW',date:'2026-01-04'}];
  const {view}=screen({status:async()=>data});
  await view.handle('card-open');
  view.lines();labels=0;chargeReads=0;
  view.handle('card-next');
  assert.equal(labels,0);
  const page=view.lines();
  assert.equal(labels,12);
  assert.equal(chargeReads,12);
  assert.ok(page.some(([kind,text])=>kind==='say'&&text.startsWith('구매 12 ·')));
  assert.ok(page.some(([kind,text])=>kind==='note'&&text.includes('2 / 3쪽')));
  view.handle('card-next');
  assert.ok(view.lines().some(([kind,text])=>kind==='say'&&text.includes('다른 명세')));
});

test('새 파일을 선택하거나 대조 자료를 비우거나 회원이 바뀌면 이전 환불 안내를 지운다',async()=>{
  const old=result([sample('환불 기다림',{refundStatus:'미확인',refundAmount:null,refundExpected:7000})]);
  old.report.unmatchedEntries=[{source:'statement',kind:'refund',merchant:'합성',amount:4000,currency:'KRW',date:'2026-01-03'}];
  const complete=result([sample('새 확정 주문')]);
  const {view,switchTo}=screen({status:async()=>old,select:async()=>complete});
  const guide=()=>view.lines().some(([k,t])=>k==='note'&&t.includes('환불')&&t.includes('원거래일'));
  await view.handle('card-open');assert.ok(guide());
  await view.handle('card-receipt');assert.equal(guide(),false);
  view.handle('card-close');await view.handle('card-open');assert.ok(guide());
  await view.handle('card-clear');assert.equal(guide(),false);
  view.handle('card-close');await view.handle('card-open');assert.ok(guide());
  switchTo('새 회원');assert.equal(guide(),false);
});

test('명세와 영수증이 모두 중복 의심일 때 자료를 다시 고르는 절차는 한 번만 나온다',async()=>{
  const data=result([sample('청구 후보',{chargeAmount:null})]);
  const base={kind:'charge',uncertain:true,amount:1000,currency:'KRW',date:'2026-01-03',merchant:'합성 거래'};
  data.report.suspectedDuplicateStatements=2;
  data.report.suspectedDuplicateReceipts=2;
  data.report.unmatchedEntries=[{...base,source:'statement'},{...base,source:'receipt'}];
  const {view}=screen({status:async()=>data});
  await view.handle('card-open');
  const notes=view.lines().filter(([kind])=>kind==='note').map(x=>x[1]);
  assert.equal(notes.filter(s=>s.includes('자료 비우기')&&s.includes('사본')).length,1);
  assert.ok(notes.some(s=>s.includes('가맹점')&&s.includes('카드사')));
  assert.ok(notes.some(s=>s.includes('시각')&&s.includes('주문번호')));
});

test('이미 제외한 중복 수만으로 자료를 다시 고르도록 안내하지 않는다',async()=>{
  const data=result([sample('확정된 주문')]);
  data.report.duplicateStatements=1;
  data.report.duplicateReceipts=1;
  const {view}=screen({status:async()=>data});
  await view.handle('card-open');
  const notes=view.lines().filter(([kind])=>kind==='note').map(x=>x[1]);
  assert.ok(notes.some(text=>text.includes('중복 명세 1·영수증 1건')));
  assert.equal(notes.some(text=>text.includes('자료 비우기')||text.includes('카드사에 확인')),false);
});

test('환불 안내는 다른 쪽에 있는 주문을 현재 페이지의 구매에 귀속하지 않는다',async()=>{
  const row=(merchant,date,amount,reference,kind='charge')=>({merchant,date,amount,reference,kind,currency:'KRW'});
  const first=Array.from({length:12},(_,index)=>row('앞쪽 일반 구매 '+index,'2026-01-01',1000+index,'F'+index));
  const purchase=row('환불 확인 구매','2026-02-03',10000,'P');
  const notice={...row(purchase.merchant,'2026-02-05',7000,'P','refund'),originalDate:purchase.date};
  const supplied=amount=>({...notice,amount});
  const orphan={...row(purchase.merchant,'2026-02-08',3000,'','refund')};
  const paid={...purchase,amount:10500};
  const check=async(amount,needsGuide)=>{
    const bank=[...first,paid,...(amount==null?[]:[supplied(amount)]),orphan];
    const report=reconcile([],bank,[...first,purchase,notice],{customerEvidence:true,showReceiptMerchant:true});
    assert.equal(report.items.length,13);
    assert.equal(report.items[12].refundAmount,amount);
    const {view}=screen({status:async()=>({...result(report.items),report})});
    await view.handle('card-open');
    let firstGuide;
    for(let page=1;page<=2;page++){
      const lines=view.lines();
      const note=lines.find(([k,s])=>k==='note'&&s.includes('환불')&&s.includes('원거래일'))?.[1];
      assert.equal(Boolean(note),needsGuide);
      if(note){
        assert.doesNotMatch(note,/이 주문|해당 주문|현재 주문/);
        assert.match(note,/어느 구매|원래 구매/);
        assert.match(note,/주문번호/);
      }
      if(page===1){
        assert.ok(lines.some(([k,s])=>k==='say'&&s.includes('앞쪽 일반 구매')));
        assert.ok(!lines.some(([k,s])=>k==='say'&&s.includes('환불 확인 구매')));
        firstGuide=note;
        view.handle('card-next');
      }else{
        assert.equal(firstGuide,note);
        assert.ok(lines.some(([k,s])=>k==='say'&&s.includes('환불 확인 구매')&&s.includes('환불 통보액 7,000원')));
        assert.ok(lines.some(([k,s])=>k==='say'&&s.includes('[미대조·명세]')&&s.includes('3,000원')));
      }
    }
  };
  await check(null,true);
  await check(4000,true);
  await check(7000,false);
});


test('원청구가 빠진 환불에는 구매 기간 명세 추가와 검증한 CSV 행 재선택을 안내한다',async()=>{
  const date='2026-02-03';
  const purchase={date,merchant:'합성 환불',kind:'charge',amount:10000,currency:'KRW',reference:'P'};
  const notice={...purchase,kind:'refund',date:'2026-02-05',amount:7000,originalDate:date};
  const unmatched={...notice,amount:4000,reference:'',originalDate:''};
  const report=reconcile([],[unmatched],[purchase,notice],{customerEvidence:true,showReceiptMerchant:true});
  const {view}=screen({status:async()=>({...result(report.items),report})});
  await view.handle('card-open');
  assert.equal(report.items[0].chargeAmount,null);
  assert.equal(report.items[0].refundAmount,null);
  const notes=view.lines().filter(([kind])=>kind==='note').map(x=>x[1]);
  assert.ok(notes.some(s=>s.includes('청구')&&s.includes('명세 추가')));
  assert.ok(notes.some(s=>s.includes('명세 확인액')&&s.includes('원거래일')&&s.includes('다시 선택')));
  assert.ok(notes.some(s=>s.includes('미대조 카드 환불')&&s.includes('1건')));
});

test('여러 주문에서 떨어져 있는 미대조 카드 환불의 실제 건수와 첫 쪽을 표시한다',async()=>{
  const items=Array.from({length:19996},(_,i)=>sample('합성 '+i));
  items[0].refundExpected=7000;
  items[0].refundStatus='미확인';
  const res=result(items);
  const entry={merchant:'합성 자료',date:'2026-01-02',amount:2000,currency:'KRW'};
  res.report.unmatchedEntries=[
    {...entry,source:'receipt',kind:'refund'},
    {...entry,source:'statement',kind:'refund'},
    {...entry,source:'statement',kind:'charge'},
    {...entry,source:'statement',kind:'refund'}
  ];
  const {view}=screen({status:async()=>res});
  await view.handle('card-open');
  const locate=()=>view.lines().filter(([k])=>k==='note').map(x=>x[1]).find(s=>s.includes('환불')&&s.includes('2건')&&/1,?667쪽/.test(s));
  assert.ok(locate());
  view.handle('card-next');
  assert.ok(locate());
});

test('복수 후보에서 머리 안내와 행이 같은 기준을 쓰고, 후보가 없는 별도 주문은 구분한다',async()=>{
  const base={date:'2026-08-03',currency:'KRW',merchant:'합성 복수',kind:'charge'};
  const bank=[{...base,amount:10200},{...base,amount:10500}];
  for(const extra of [[],[{...base,amount:6000,merchant:'별도 영수증'}]]){
    const report=reconcile([],bank,[{...base,amount:10500},...extra],{customerEvidence:true,showReceiptMerchant:true});
    const {view}=screen({status:async()=>({...result(report.items),report})});
    await view.handle('card-open');
    const lines=view.lines();
    const guide=lines.find(([k,s])=>k==='note'&&s.includes('띄어쓰기'))?.[1];
    if(extra.length) assert.match(guide,/후보.*없/);
    else assert.equal(guide,undefined);
    assert.ok(lines.some(([k,s])=>k==='say'&&s.includes('주문번호가 없으면')&&s.includes('카드 청구액')));
  }
});

test('사본의 이름이나 폴더가 다르면 선택한 파일과 함께 대조된다는 동작을 설명한다',async()=>{
  const res=result([]);res.report.suspectedDuplicateReceipts=2;
  res.report.unmatchedEntries=[{source:'receipt',kind:'charge',uncertain:true,amount:1000,currency:'KRW',date:'2026-01-03',merchant:'합성 주문'}];
  const {view}=screen({status:async()=>res});
  await view.handle('card-open');
  const note=view.lines().find(([k,s])=>k==='note'&&s.includes('자료 비우기')&&s.includes('사본'))[1];
  assert.match(note,/이름/);assert.match(note,/폴더/);assert.match(note,/함께/);
  assert.doesNotMatch(note,/기존 파일에 추가/);
});

test('원청구 기간 안내는 환불 통보가 있고 청구 후보도 찾지 못한 주문에만 나온다',async()=>{
  const base={merchant:'합성점포',currency:'KRW',kind:'charge',date:'2026-02-03'};
  const notice={...base,kind:'refund',date:'2026-02-08',amount:7000,reference:'R',originalDate:base.date};
  const orphan={...notice,amount:4000,reference:'',originalDate:''};
  for(const [charges,receiptAmount,missing] of [
    [[],10000,true],[[10000],10000,false],[[12000,11000],10000,false],[[10000,11000],10000,false],[[0],0,false],
  ]){
    const bank=[...charges.map(amount=>({...base,amount})),orphan];
    const compare=()=>reconcile([],bank,[{...base,reference:'R',amount:receiptAmount},notice],{customerEvidence:true,showReceiptMerchant:true});
    if (receiptAmount===0) {
      assert.throws(compare,/금액/);
      const data=result([sample('기존 화면의 0원 후보',{chargeAmount:null,candidateChargeAmount:0,receiptAmount:0,refundStatus:'미확인',refundExpected:7000})]);
      data.report.unmatchedEntries=[{...orphan,source:'statement'}];
      const {view}=screen({status:async()=>data});await view.handle('card-open');
      assert.ok(view.lines().some(([k,s])=>k==='say'&&s.includes('청구 후보 0원')));
      assert.ok(!view.lines().some(([k,s])=>k==='note'&&s.includes('원래 구매 청구')&&s.includes('명세 추가')));
      continue;
    }
    const report=compare();
    const item=report.items[0];
    assert.equal(item.chargeAmount,null);
    assert.equal(item.refundAmount,null);
    assert.equal(item.refundExpected,7000);
    const {view}=screen({status:async()=>({...result(report.items),report})});
    await view.handle('card-open');
    const notes=view.lines().filter(([k])=>k==='note').map(x=>x[1]);
    const rows=view.lines().filter(([k])=>k==='say').map(x=>x[1]);
    assert.equal(notes.some(s=>s.includes('원래 구매 청구')&&s.includes('명세 추가')),missing,JSON.stringify(charges));
    if(charges.length===1){assert.equal(item.candidateChargeAmount,charges[0]);assert.ok(rows.some(s=>s.includes('청구 후보')&&s.includes('원자료')));}
    if(charges.length>1){assert.ok(item.issues.includes('카드 청구를 한 거래로 특정할 수 없음'));assert.ok(rows.some(s=>s.includes('주문번호가 없으면')));}
  }
});

test('한 쪽뿐인 환불 안내는 건수만 주고, 여러 쪽 중 한 건이면 첫 환불이라고 반복하지 않는다',async()=>{
  for(const [length,word] of [[1,'미대조 카드 환불 1건'],[12,'미대조 카드 환불 1건은 2쪽에 있습니다.']]){
    const res=result(Array.from({length},(_,i)=>sample('기본 '+i,{refundStatus:i?'대상 아님':'미확인',refundExpected:i?null:7000})));
    res.report.unmatchedEntries=[{source:'statement',kind:'refund',merchant:'합성',amount:4000,currency:'KRW',date:'2026-01-03'}];
    const {view}=screen({status:async()=>res});await view.handle('card-open');
    const location=view.lines().find(([k,s])=>k==='note'&&s.startsWith('미대조 카드 환불'))?.[1];
    assert.equal(location,word);
  }
});
