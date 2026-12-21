'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const { 큰견줌 } = require('../../tests/lib/큰견줌.cjs');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const {openBillingStore}=require('../src/billing-assistant-store.cjs');
const {normalizeParsedEvent}=require('../src/billing-assistant-schema.cjs');
const {createRevenue}=require('../src/revenue-desktop.cjs');
const {header}=require('../src/revenue-ledger.cjs');

function setup(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rev-user-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const state={id:'a',generation:'g1',folder:'',valid:true};
  const options={
    userData:root,getAuthState:()=>({signedIn:!!state.id,sessionGeneration:state.generation,account:{synk_user_id:state.id}}),
    openPath:async folder=>{state.folder=folder;state.onOpen?.();return '';},
    clock:()=>new Date(2026,11,14,9)
  };
  const service=createRevenue(options);
  const call=(action,input={},owner='a')=>service.request(action,owner,input,()=>state.valid);
  return {root,state,service,call,options};
}
const record=header+'\nI01,A01,매출,2026-12-10,도서,KRW,19000,,2026-12-11\n';

test('회원과 세대가 맞아야 동작하고 파일 경로는 본체에서 결정한다',async t=>{
  const {root,state,call}=setup(t);
  assert.equal((await call('folder',{path:path.dirname(root)},'b')).ok,false);
  assert.equal(state.folder,'');
  assert.equal((await call('folder')).ok,true);
  const a=state.folder;
  assert.ok(a.startsWith(root+path.sep));
  fs.writeFileSync(path.join(a,'첫.csv'),record);
  assert.equal((await call('scan')).totalEntries,1);
  state.id='b';
  assert.equal((await call('snapshot')).ok,false);
  assert.equal((await call('snapshot',{},'b')).totalEntries,0);
  assert.equal((await call('folder',{},'b')).ok,true);
  assert.notEqual(state.folder,a);
  state.id='a';
  state.onOpen=()=>{state.generation='g2';};
  assert.equal((await call('folder')).code,'AUTH_CHANGED');
  state.valid=false;
  assert.equal((await call('snapshot')).ok,false);
  state.valid=true;state.id='';
  assert.equal((await call('scan')).code,'SIGN_IN_REQUIRED');
});

test('자동 점검은 명시적으로 켠 회원의 자료만 처리하고 재실행과 끄기를 지킨다',async t=>{
  const {call,options,state,service,root}=setup(t);
  await service.tick();
  assert.deepEqual(fs.readdirSync(root),[]);
  await call('folder');
  const dir=state.folder;
  fs.writeFileSync(path.join(dir,'도서.csv'),record);
  await service.tick();
  assert.equal((await call('snapshot')).totalEntries,0);
  assert.equal((await call('settings',{auto:true,leadDays:2})).ok,true);
  await createRevenue(options).tick();
  assert.equal((await call('snapshot')).totalEntries,1);
  assert.ok((await call('snapshot')).lastCheck);
  fs.writeFileSync(path.join(dir,'추가.csv'),record.replace('I01,A01','I02,A02'));
  state.id='b';await service.tick();state.id='a';
  assert.equal((await call('snapshot')).totalEntries,1);
  await call('settings',{auto:false,leadDays:0});
  await service.tick();
  assert.equal((await call('snapshot')).totalEntries,1);
  assert.equal((await call('scan')).totalEntries,2);
  for(const input of [{auto:'false',leadDays:0},{auto:true,leadDays:-1},{auto:true,leadDays:31}]){
    assert.equal((await call('settings',input)).ok,false);
  }
  assert.equal((await call('snapshot')).auto,false);
});

test('회사 자료와 예약 도구는 제품 경로에서 참조하지 않는다',()=>{
  for(const name of ['ledger','desktop','flow']){
    const code=fs.readFileSync(path.join(__dirname,'..','src','revenue-'+name+'.cjs'),'utf8');
    assert.doesNotMatch(code,/SYNK-보관함|돈장부|STUDIOS|ACADEMY|매출점검/);
  }
});

test('같은 회원 결제 비서의 실제 결제와 환불만 월별로 연결하고 수수료를 한 번만 뺀다',async t=>{
  const {state,call}=setup(t);
  await call('folder');
  const file=path.resolve(state.folder,'..','..','billing.sqlite');
  assert.equal((await call('snapshot')).flow.source,'missing');
  assert.equal(fs.existsSync(file),false);
  const st=openBillingStore(file);
  const paid=event('1','receipt',200000);
  st.append([paid, event('2','receipt',200000),event('3','refund',20000),
    event('4','renewal',22000),event('5','payment_failed',30000),
    event('6','receipt',10000,{invoiceId:'another',occurredOn:'2026-11-16'}),
    event('7','receipt',1234,{currency:'USD',invoiceId:'usd'}),
    event('8','receipt',1234,{currency:'USD',invoiceId:'later',occurredOn:'2026-12-20'})]);
  st.close();
  const before=fs.readFileSync(file);
  fs.writeFileSync(path.join(state.folder,'test.csv'),header+
    '\nS1,A1,매출,2026-12-01,제작,KRW,1000000,,2026-12-31\nP1,A1,입금,2026-12-02,제작,KRW,700000,10000,\nC1,C1,비용,2026-12-03,제작,KRW,50000,,\n');
  const s=await call('scan');
  assert.equal(s.flow.source,'ready');
  assert.equal(s.flow.rows.length,2);
  const kr=s.flow.rows.find(x=>x.currency==='KRW');
  assert.deepEqual([kr.paid,kr.refunds,kr.manual,kr.fees,kr.net,kr.spend,kr.cashLeft,kr.salesLeft,kr.count,kr.hasSales],
    ['200000','20000','50000','10000','690000','230000','460000','760000',2,true]);
  assert.equal(s.totals[0].outstanding,'300000');
  const us=s.flow.rows.find(x=>x.currency==='USD');
  assert.equal(us.cashLeft,'-12.34');
  assert.equal(us.hasSales,false);
  assert.deepEqual((await call('snapshot')).flow,s.flow);
  assert.ok(!JSON.stringify(s.flow).includes(paid.mailId));
  assert.equal((await call('snapshot',{month:'2026-11'})).flow.rows[0].spend,'10000');
  큰견줌(fs.readFileSync(file),before);
  const add=await call('add',{entry:{id:'double',ref:'B',type:'비용',dept:'제작',date:'2026-12-01',currency:'KRW',amount:'200000'}});
  const held=add.flow.rows.find(x=>x.currency==='KRW');
  assert.equal(held.conflicts,1);
  assert.equal(held.cashLeft,null);
  assert.equal(held.spend,null);
  assert.equal(add.flow.rows.find(x=>x.currency==='USD').cashLeft,'-12.34');
  assert.deepEqual((await call('void',{id:'double'})).flow,s.flow);
  state.id='b';
  assert.equal((await call('snapshot')).code,'AUTH_CHANGED');
  const other=await call('snapshot',{path:file},'b');
  assert.equal(other.flow.source,'missing');
  assert.deepEqual(other.flow.rows,[]);
});

function event(mailId,kind,amountMinor,overrides={}){
  return normalizeParsedEvent({mailId,kind,amountMinor,currency:'KRW',service:'OpenAI',accountKey:'a',invoiceId:'invoice',
    senderDomain:'openai.com',occurredOn:'2026-12-05',...overrides});
}

test('비용 자료를 읽지 못해도 매출은 한 번 저장하고 합친 금액은 숨긴다',async t=>{
  const {state,call}=setup(t);
  await call('folder');
  const file=path.resolve(state.folder,'..','..','billing.sqlite');
  fs.writeFileSync(file,'damaged');
  const result=await call('add',{entry:{id:'S1',ref:'A1',type:'매출',date:'2026-12-01',dept:'제작',currency:'KRW',amount:'300',due:'2026-12-15'}});
  assert.equal(result.ok,true);
  assert.equal(result.flow.source,'error');
  assert.deepEqual(result.flow.rows,[]);
  assert.match(result.flow.reason,/원장/);
  assert.equal((await call('snapshot')).totalEntries,1);
  assert.equal((await call('void',{id:'S1'})).totalEntries,0);
  assert.equal(fs.readFileSync(file,'utf8'),'damaged');
});

test('같은 금액의 부분 환불은 대조하고 자료가 바뀌면 이전 판단을 다시 확인한다',async t=>{
  const {state,call}=setup(t);
  await call('folder');
  const file=path.resolve(state.folder,'..','..','billing.sqlite');
  const add=(...rows)=>{
    const st=openBillingStore(file);
    try{st.append(rows);}finally{st.close();}
  };
  add(event('a','receipt',10000),event('b','refund',500,{partialRefund:true}),event('c','refund',500,{partialRefund:true}));
  const first=(await call('snapshot')).flow.rows[0];
  assert.equal(first.conflicts,2);
  assert.equal(first.cashLeft,null);
  const [a,b]=first.checks.filter(c=>!c.optional);
  const decide=(c,choice)=>call('resolve',{key:c.key,choice});
  assert.equal((await decide(a,'반영')).flow.rows[0].conflicts,1);
  assert.equal((await decide(b,'제외')).flow.rows[0].cashLeft,'-9500');
  assert.equal((await call('scan')).flow.rows[0].cashLeft,'-9500');
  assert.equal((await decide(b,'반영')).flow.rows[0].cashLeft,'-9000');
  assert.equal((await decide(b,'보류')).flow.rows[0].cashLeft,null);
  assert.equal((await decide(b,'unknown')).ok,false);
  add(event('d','refund',500,{partialRefund:true}));
  assert.equal((await decide(b,'반영')).ok,false);
  assert.equal((await call('snapshot')).flow.rows[0].conflicts,3);
  assert.equal((await call('resolve',{key:a.key,choice:'반영',month:'2026-11'})).ok,false);
});

test('번호 없는 재발송과 다른 달의 청구 충돌, 금액 누락과 원장 바꿔치기를 구분한다',async t=>{
  const {state,call}=setup(t);
  await call('folder');
  const file=path.resolve(state.folder,'..','..','billing.sqlite');
  const st=openBillingStore(file);
  st.append([event('a','receipt',300,{invoiceId:null}),event('b','receipt',300,{invoiceId:null}),
    event('c','receipt',500),event('d','receipt',500,{occurredOn:'2026-11-30'}),
    event('e','refund',null,{occurredOn:'2026-10-05'})]);
  st.close();
  assert.equal((await call('snapshot')).flow.rows[0].conflicts,3);
  assert.equal((await call('snapshot',{month:'2026-11'})).flow.rows[0].conflicts,1);
  assert.equal((await call('snapshot',{month:'2026-10'})).flow.source,'error');
  fs.linkSync(file,file+'.extra');
  assert.equal((await call('snapshot')).flow.source,'error');
});

test('월말과 다음 달의 수수료 합계 대조, 자동 후보 밖 영수증의 직접 제외와 복원',async t=>{
  const {state,call}=setup(t);
  await call('folder');
  const st=openBillingStore(path.resolve(state.folder,'..','..','billing.sqlite'));
  st.append([event('fee','receipt',30000),event('other','receipt',8000,{invoiceId:'other'})]);
  st.close();
  const fees=(month,id)=>[1,2,3].map(i=>id+i+','+id+i+',입금,'+month+'-01,제작,KRW,100000,10000,').join('\n');
  const folder=state.folder;
  fs.writeFileSync(path.join(folder,'a.csv'),header+'\n'+fees('2026-11','N'));
  const first=(await call('scan')).flow.rows[0];
  assert.equal(first.conflicts,1);
  const fee=first.checks.find(c=>!c.optional);
  assert.match(fee.reason,/2026-11/);
  const choose=async(c,choice)=>(await call('resolve',{key:c.key,choice})).flow.rows[0];
  assert.equal((await choose(fee,'제외')).cashLeft,'-8000');
  fs.writeFileSync(path.join(folder,'b.csv'),header+'\n'+fees('2026-12','D'));
  const second=(await call('scan')).flow.rows[0];
  const combined=second.checks.find(c=>!c.optional);
  assert.match(combined.reason,/2026-12/);
  assert.equal(second.cashLeft,null);
  assert.equal((await choose(combined,'제외')).cashLeft,'262000');
  const other=second.checks.find(c=>c.optional);
  assert.equal((await choose(other,'제외')).cashLeft,'270000');
  assert.equal((await choose(other,'보류')).cashLeft,null);
  assert.equal((await choose(other,'반영')).cashLeft,'262000');
});
