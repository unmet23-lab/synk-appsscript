'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {runLedger, header} = require('../src/revenue-ledger.cjs');

const now = new Date(2026, 11, 14, 10);
const first = {id:'S01',ref:'A01',type:'매출',date:'2026-11-30',dept:'제작',currency:'KRW',amount:'3000000',fee:'',due:'2026-12-10'};
const second = {...first,id:'P01',date:'2026-12-02',type:'입금',amount:'500000',fee:'5000',due:''};
const csv = (...rows) => '\ufeff'+header+'\r\n'+rows.map(r=>Object.values(r).join(',')).join('\r\n')+'\r\n';

test('매출 연결 확인은 계약 7일 뒤에 시작하고 월이 바뀌어도 누락 후보가 사라지지 않는다',t=>{
  const {run,add}=setup(t);
  const contract={...first,id:'C01',type:'계약',due:'',date:'2026-11-30'};
  const gaps=r=>r.issues.filter(i=>i.kind==='missing_sales');
  add(contract);
  assert.equal(gaps(run('snapshot',{},new Date(2026,11,6))).length,0);
  const review=run('snapshot',{},new Date(2026,11,7));
  assert.deepEqual(gaps(review).map(i=>i.ref),['A01']);
  assert.equal(review.totalEntries,0);
  assert.deepEqual(review.totals,[]);
  run('settings',{auto:true,leadDays:0});
  assert.equal(gaps(run('tick')).length,1);
  assert.equal(gaps(run('scan')).length,1);
  assert.equal(gaps(add({...first,date:'2026-12-08'})).length,0);
  // An imported ledger may have been saved on a PC a day ahead.
  assert.equal(gaps(run('snapshot',{},new Date(2026,11,7))).length,1);
  assert.equal(gaps(run('tick',{},new Date(2026,11,7))).length,1);
  assert.equal(gaps(run('tick',{},new Date(2026,11,8))).length,0);
  assert.equal(gaps(run('void',{id:'S01'})).length,1);
  assert.equal(gaps(add(second)).length,0);
  assert.deepEqual(run().issues.map(i=>i.kind),['unmatched']);
  run('void',{id:'P01'});
  run('void',{id:'C01'});
  assert.equal(gaps(run()).length,0);
});

test('계약금이 전액 반환되면 매출 누락을 알리지 않고 반환을 취소하면 입금 연결부터 확인한다',t=>{
  const {run,add}=setup(t);
  add({...first,id:'C02',type:'계약',due:''});
  assert.throws(()=>add({...first,id:'C03',type:'계약',amount:'100',due:''}),/이미 계약/);
  const cost={...second,id:'E01',type:'비용',fee:''};
  assert.deepEqual(add(cost).issues.map(i=>i.kind),['missing_sales']);
  add({...second,fee:''});
  run('settings',{auto:true,leadDays:0});
  add({...second,id:'R01',date:'2026-12-04',fee:'',type:'반환'});
  for(const action of ['snapshot','tick','scan'])assert.deepEqual(run(action).issues,[]);
  assert.deepEqual(run('void',{id:'R01'}).issues.map(i=>i.kind),['unmatched']);
  assert.deepEqual(run('void',{id:'P01'}).issues.map(i=>i.kind),['missing_sales']);
});

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'revenue-fixture-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const run = (action='snapshot',input={},time=now)=>runLedger(root,action,input,time);
  run();
  const drop = (text,name='거래.csv')=>fs.writeFileSync(path.join(root,'입력',name),text);
  const add = entry=>run('add',{entry});
  return {root,run,drop,add};
}

test('전월 청구와 이번 달 부분 수금, 수수료, 파일 반복, 취소와 정정',t=>{
  const {run,drop,add} = setup(t);
  drop(csv(first,second));
  const a=run('scan');
  assert.equal(a.scan.added,2);
  assert.equal(a.totals[0].sales,'0');
  assert.equal(a.totals[0].net,'495000');
  assert.equal(a.totals[0].outstanding,'2500000');
  assert.equal(a.totals[0].overdue,'2500000');
  assert.match(a.issues[0].message,/4일/);
  assert.equal(run('scan').scan.skipped,2);
  assert.equal(run('snapshot',{month:'2026-11'}).totals[0].sales,'3000000');
  run('void',{id:'P01'});
  assert.equal(run('scan').totals[0].received,'0');
  assert.throws(()=>add({...second,amount:'200000'}));
  assert.equal(add({...second,id:'P02',amount:'200000'}).totals[0].outstanding,'2800000');
});

test('계약은 매출이 아니다. 환불은 이미 확정된 매출과 입금에서 한 번만 뺀다',t=>{
  const {add,run} = setup(t);
  assert.equal(add({...first,id:'C',type:'계약',due:'',date:'2026-12-01'}).totals[0].sales,'0');
  add({...first,date:'2026-12-01'});
  add(second);
  add({...second,id:'F1',type:'환불',amount:'100000',fee:''});
  const a=add({...second,id:'E1',type:'비용',ref:'other',amount:'30000',fee:''});
  assert.equal(a.totals[0].balance,'2865000');
  assert.equal(a.totals[0].net,'395000');
  assert.equal(a.totals[0].outstanding,'2500000');
  assert.throws(()=>add({...first,id:'S02'}));
  assert.equal(run().totalEntries,5);
});

test('통화, 부서, 잔돈과 마감 당일, 알림 기간',t=>{
  const {add,run}=setup(t);
  add({...first,due:'2026-12-14'});
  add({...first,id:'S2',ref:'B',dept:'출판',currency:'USD',amount:'0.30',due:'2026-12-16',date:'2026-12-01'});
  add({...second,id:'P2',ref:'B',dept:'출판',currency:'USD',amount:'0.10',fee:'0.01'});
  assert.throws(()=>add({...second,id:'P3',ref:'B',currency:'USD',amount:'0.10',fee:''}));
  const a=run('settings',{auto:true,leadDays:1});
  assert.equal(a.totals.length,2);
  assert.equal(a.departments.find(x=>x.currency==='USD').outstanding,'0.20');
  assert.equal(a.totals.find(x=>x.currency==='USD').net,'0.09');
  assert.equal(a.issues.filter(x=>x.ref==='B').length,0);
  assert.equal(a.totals.find(x=>x.currency==='KRW').overdue,'0');
  assert.equal(run().auto,true);
  assert.equal(run().leadDays,1);
  assert.ok(run('snapshot',{},new Date(2026,11,15)).issues.some(x=>x.ref==='B'));
});

test('근거 누락, 과입금, 비슷한 입금과 과다 환불을 알린다',t=>{
  const {add}=setup(t);
  assert.ok(add(second).issues.length);
  assert.ok(add({...first,amount:'300000'}).issues.some(x=>x.kind==='overpaid'));
  assert.ok(add({...second,id:'P2'}).issues.some(x=>x.kind==='duplicate'));
  assert.ok(add({...second,id:'R1',type:'환불',amount:'1100000',fee:''}).issues.some(x=>x.kind==='refund'));
});

test('금액과 날짜 오류, 관리번호/ID 충돌은 파일 전체를 보류한다',t=>{
  const {add,run,drop}=setup(t);
  for (const patch of [{date:'2026-02-30'},{due:'2026-11-29'},{amount:'1.5'},{amount:'1e5'},{amount:'-1'},{date:'2026-12-15'}, {currency:'usd'},{id:'=SUM(1)'},{dept:'=2+2'},{amount:'9999999999999999999999'}]) {
    assert.throws(()=>add({...first,...patch}));
  }
  for (const bad of [{...second,amount:'1.2'},{...second,fee:'600000'},{...second,dept:'다름'},{...first,amount:'2'}]) {
    drop(csv(first,bad));
    const a=run('scan');
    assert.ok(a.scan.errors.length);
    assert.equal(a.totals.length,0);
  }
  drop(csv(first,second).replace('500000','"500,000"'));
  assert.equal(run('scan').scan.added,2);
  drop(csv({...first,amount:'1000'}));
  assert.ok(run('scan').scan.errors.length);
  assert.equal(run().totals[0].outstanding,'2500000');
});

test('전용 폴더만 읽고 다른 형식, 깨진 인코딩, 링크를 거부하며 내보낸 파일은 보존한다',t=>{
  const {root,run,drop,add}=setup(t);
  drop(Buffer.from([0xff,0xff]));
  drop('wrong','2.csv');
  const other=path.join(root,'other.csv');
  fs.writeFileSync(other,csv(first));
  fs.linkSync(other,path.join(root,'입력','link.csv'));
  assert.equal(run('scan').scan.errors.length,3);
  add({...second,dept:'수업, 출판'});
  assert.throws(()=>run('export'),/보류/);
  for(const file of ['거래.csv','2.csv','link.csv'])fs.unlinkSync(path.join(root,'입력',file));
  for(let i=0;i<2;i++)assert.equal(run('export').exported,true);
  const dir=path.join(root,'내보내기');
  assert.equal(fs.readdirSync(dir).length,2);
  assert.match(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8'),/"수업, 출판"/);
});

test('과입금 반환은 받은 금액만, 청구 감액은 매출만 바꾸고 지난달을 고치지 않는다',t=>{
  const {add,run}=setup(t);
  add({...first,amount:'400000'});
  add(second);
  const a=add({...second,id:'R',type:'반환',amount:'100000',fee:''});
  assert.equal(a.totals[0].sales,'0');
  assert.equal(a.totals[0].net,'395000');
  assert.equal(a.issues.length,0);
  add({...second,id:'R2',type:'반환',amount:'200000',fee:''});
  const b=add({...second,id:'D',type:'감액',amount:'200000',fee:''});
  assert.equal(b.totals[0].outstanding,'0');
  assert.equal(b.totals[0].sales,'-200000');
  assert.equal(run('snapshot',{month:'2026-11'}).totals[0].sales,'400000');
});

test('같은 회차에 두 파일의 거래번호가 충돌하면 양쪽 모두 보류한다',t=>{
  const {run,drop}=setup(t);
  drop(csv(first,second),'A.csv');
  drop(csv(second),'B.csv');
  drop(csv({...second,amount:'50001'}),'C.csv');
  const a=run('scan');
  assert.equal(a.scan.added,0);
  assert.equal(a.scan.errors.length,3);
  assert.equal(a.totals.length,0);
});

test('감액과 반환의 금액이 달라도 차액을 맞추고 원금보다 많이 돌려준 건은 미수에서 보류한다',t=>{
  const {add}=setup(t);
  add({...first,amount:'100000'});
  add({...second,amount:'80000',fee:''});
  add({...second,id:'C',type:'감액',amount:'50000',fee:''});
  const adjusted=add({...second,id:'R',type:'반환',amount:'30000',fee:''});
  assert.equal(adjusted.totals[0].outstanding,'0');
  assert.equal(adjusted.totals[0].net,'50000');
  assert.deepEqual(adjusted.issues,[]);
  const extra=add({...second,id:'R2',type:'반환',amount:'60000',fee:''});
  assert.equal(extra.totals[0].outstanding,'0');
  assert.equal(extra.totals[0].overdue,'0');
  assert.equal(extra.issues[0].kind,'refund');
});

test('같은 날의 취소 중복과 일별 한도 초과는 이후 수금으로 가리지 않는다',t=>{
  const {add}=setup(t);
  add(first);
  add({...second,id:'Q',type:'환불',fee:'',amount:'10000'});
  add({...second,id:'D',type:'감액',fee:'',amount:'10000'});
  const late=add({...second,date:'2026-12-03'});
  assert.ok(late.issues.some(i=>i.kind==='duplicate'));
  assert.ok(late.issues.some(i=>i.kind==='refund'&&i.dept===first.dept));
  assert.equal(late.totals[0].held,1);
  assert.equal(late.totals[0].provisional,true);
});
test('반환 뒤 새로 남은 금액은 과거 기한의 연체로 단정하지 않는다',t=>{
  const {add}=setup(t);
  add({...first,amount:'500000'});add(second);
  const result=add({...second,type:'반환',id:'X',fee:'',amount:'100000'});
  assert.equal(result.totals[0].overdue,'0');
  assert.equal(result.totals[0].outstanding,'100000');
  assert.ok(result.issues.some(e=>e.kind==='reopened'));
});
test('내보내기 함수는 수식으로 해석할 수 있는 첫 글자를 막는다',()=>{
  const {exportText}=require('../src/revenue-domain.cjs');
  for(const prefix of ['=', '+','-','@','  =']){
    assert.ok(exportText([{...first,dept:prefix+'SUM(A3)'}]).includes('"\''+prefix+'SUM(A3)"'));
  }
});

test('한 건 환불과 감액, 반환 두 건은 같은 잔금과 연체를 남긴다. 재입금도 이전 반환만 해소한다',t=>{
  for(const [i,changes] of [
    ['환불'],['감액','반환'],['반환','감액'],['반환','입금']
  ].entries()){
    const {add,run}=setup(t);
    add({...first,amount:'900000'});
    add({...second,date:'2026-12-01',amount:'600000',fee:''});
    changes.forEach((type,n)=>add({...second,id:'T'+n,type,amount:'300000',fee:'',date:i===1?'2026-12-02':'2026-12-0'+(n+2)}));
    const r=run();
    assert.equal(r.totals[0].outstanding,'300000');
    assert.equal(r.totals[0].overdue,'300000');
    assert.equal(r.totals[0].provisional,false);
    assert.deepEqual(r.issues.map(x=>x.kind),['overdue']);
  }
});
