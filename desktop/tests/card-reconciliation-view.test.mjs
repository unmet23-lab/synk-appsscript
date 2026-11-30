import test from 'node:test';
import assert from 'node:assert/strict';
import {createCardReconciliationView} from '../renderer/card-reconciliation.mjs';
import {parseCardFile} from '../src/card-statement-input.cjs';
import {reconcile} from '../src/card-reconcile.cjs';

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
  assert.doesNotMatch(show(),/시각|시간/);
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
  assert.doesNotMatch(different,/시각|시간/);
  assert.match(ambiguous,/카드 청구를 한 거래로 특정할 수 없음/);
  assert.doesNotMatch(ambiguous,/시각|시간/);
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
