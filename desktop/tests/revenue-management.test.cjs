'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const {createRevenue}=require('../src/revenue-desktop.cjs');
const {openBillingStore}=require('../src/billing-assistant-store.cjs');
const {normalizeParsedEvent}=require('../src/billing-assistant-schema.cjs');

async function fixture(t){
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'management-'));
  t.after(()=>fs.rmSync(userData,{recursive:true,force:true}));
  const state={owner:'a',now:new Date(2026,11,31,23,59),generation:1};
  const options={userData,clock:()=>state.now,
    getAuthState:()=>({signedIn:true,sessionGeneration:state.generation,account:{synk_user_id:state.owner}}),
    openPath:async f=>{state.folder=f;return '';}};
  let api=createRevenue(options);
  const call=(act='snapshot',input={},owner=state.owner)=>api.request(act,owner,input,()=>true);
  assert.ok((await call('folder')).ok);
  const store=file=>openBillingStore(path.resolve(state.folder,'..','..',file));
  const append=(...events)=>{
    const s=store('billing.sqlite');
    try{s.append(events.map(([mailId,amountMinor,occurredOn,kind='receipt',accountKey='account1'])=>
      normalizeParsedEvent({mailId,amountMinor,occurredOn,kind,service:'OpenAI',senderDomain:'openai.com',
        invoiceId:mailId,currency:'KRW',accountKey})));}finally{s.close();}
  };
  const add=(id,type,amount,extra={})=>call('add',{entry:{id,ref:id,date:'2026-12-01',dept:'테스트',currency:'KRW',type,amount,...extra}});
  return {state,call,append,add,restart:()=>{api=createRevenue(options);}};
}
const row=r=>r.flow.rows.find(x=>x.currency==='KRW');
const target=(r,i=0)=>row(r).checks[i].token;
const classify=(call,r,scope,use,i=0)=>call('classify',{token:target(r,i),scope,use});
test('결제처 규칙, 단건 우선, 해제, 새 결제와 환불, 재시작 및 다른 회원',async t=>{
  const {append,call,state,restart}=await fixture(t);
  append(['a',200,'2026-12-10'],['b',50,'2026-12-12','refund'],['c',40,'2026-11-04'],['d',10,'2026-12-13','receipt','other']);
  const original=await call();
  assert.equal(row(original).unknownCount,3);
  const saved=await classify(call,original,'rule','개인');
  assert.deepEqual([row(saved).personal,row(saved).spend,row(saved).unknownCount],['150','10',1]);
  assert.equal((await classify(call,original,'rule','사업')).ok,false);
  assert.equal((await call('classify',{scope:'rule',token:target(saved),use:'사업',month:'2026-11'})).ok,false);
  assert.equal(row(await call('snapshot',{month:'2026-11'})).personal,'40');
  append(['e',300,'2026-12-20']);
  restart();
  const next=await call();
  assert.equal(row(next).personal,'450');
  assert.equal(row(next).checks[3].source,'rule');
  const once=await classify(call,next,'entry','사업');
  assert.equal(row(once).spend,'210');
  assert.equal(row(await classify(call,once,'entry','미분류')).spend,'10');
  const clear=await classify(call,await call(),'rule','미분류');
  assert.equal(row(clear).personal,'0');
  assert.equal(row(clear).spend,'460');
  assert(!JSON.stringify(clear).includes('account1'));
  state.owner='b';state.generation++;
  assert.equal((await call('classify',{scope:'entry',use:'개인',token:target(clear)},'a')).code,'AUTH_CHANGED');
  assert.deepEqual((await call()).flow.rows,[]);
  assert.equal((await call('classify',{scope:'entry',use:'개인',token:target(clear)})).ok,false);
});
test('개인 지출 중복 보류는 개인 순액만 숨기고 사업으로 되돌리면 대조를 복원한다',async t=>{
  const {append,call,add}=await fixture(t);
  append(['a',200,'2026-12-20']);
  const held=await add('c','비용','200');
  assert.equal(row(held).cashLeft,null);
  const priv=await classify(call,held,'entry','개인');
  assert.deepEqual([row(priv).personal,row(priv).cashLeft,row(priv).personalHeld],[null,'-200',1]);
  const back=await classify(call,priv,'entry','사업');
  assert.equal(row(back).cashLeft,null);
  const excluded=await call('resolve',{key:row(back).checks[0].key,choice:'제외'});
  const again=await classify(call,excluded,'entry','개인');
  assert.deepEqual([row(again).personal,row(again).personalCount,row(again).cashLeft],['0',0,'-200']);
});
test('전월 대비 차액을 설명하고 부분 입금, 감액과 예정 지출을 실적과 분리한다',async t=>{
  const {call,add,append,restart,state}=await fixture(t);
  append(['z',80,'2026-11-10'],['y',120,'2026-12-10']);
  await add('x','매출','500',{due:'2026-11-15',date:'2026-11-01'});
  await add('m','매출','1000',{due:'2027-01-31'});
  await add('i','입금','300',{ref:'m',fee:'10'});
  await add('j','감액','50',{ref:'m'});
  await add('h','매출','777',{currency:'JPY',due:'2027-02-01'});
  const a=await call();
  const c=a.management.comparisons.find(x=>x.currency==='KRW');
  assert.deepEqual(c.delta,{sales:'450',net:'290',spend:'40',fees:'10',cashLeft:'250',salesLeft:'400'});
  assert.match(c.driver,/순매출/);
  assert.equal(a.management.comparisons.find(x=>x.currency==='JPY').delta,null);
  assert.equal(a.management.forecast.rows.length,1);
  const plan={id:'정기1',amount:'100',currency:'KRW',date:'2027-01-01'};
  for(const invalid of [{date:'2026-12-31'},{date:'2027-02-01'},{amount:'0'},{amount:'0.01'},{id:'../x'},{currency:'BAD'}])
    assert.equal((await call('plan',{...plan,...invalid})).ok,false);
  const first=await call('plan',plan);
  assert.equal(first.management.forecast.rows[0].change,'550');
  assert.equal((await call('plan',plan)).ok,false);
  const second=await call('plan',{...plan,id:'정기2'});
  assert.equal(second.management.forecast.rows[0].change,'450');
  assert.deepEqual(second.flow,a.flow);
  restart();
  const token=first.management.forecast.plans[0].token;
  assert.equal((await call('unplan',{token})).management.forecast.rows[0].change,'550');
  assert.equal((await call('unplan',{token})).ok,false);
  assert.equal((await call('plan',{...plan,id:'달러',currency:'USD',amount:'0.10'})).management.forecast.rows[1].change,'-0.10');
  assert.deepEqual((await call('snapshot',{month:'2026-11'})).management.forecast,(await call()).management.forecast);
  state.now=new Date(2027,0,1,0,0,1);
  const next=await call();
  assert.equal(next.management.forecast.month,'2027-02');
  assert.deepEqual(next.management.forecast.plans,[]);
  assert.equal(next.management.forecast.rows[0].change,'777');
  assert.equal(next.totalEntries,0);
  assert.equal((await call('plan',plan)).ok,false);
});
test('반환 뒤 미정 금액은 전망을 보류하고 다른 통화와 섞지 않는다',async t=>{
  const {call,add}=await fixture(t);
  await add('in','매출','100',{due:'2027-01-25'});
  await add('pay','입금','100',{ref:'in'});
  await add('return','반환','20',{ref:'in',date:'2026-12-03'});
  const r=await call('plan',{date:'2027-01-31',currency:'USD',amount:'15.99',id:'d'});
  assert.equal(r.management.forecast.rows.find(x=>x.currency==='KRW').change,null);
  assert.equal(r.management.forecast.rows.find(x=>x.currency==='USD').change,'-15.99');
});


test('결제 계정을 알 수 없는 영수증은 한 건씩만 지정한다',async t=>{
  const {call,append}=await fixture(t);
  append(['a',100,'2026-12-01','receipt',null]);
  const a=await call();
  assert.equal(row(a).checks[0].tag,'');
  assert.equal((await classify(call,a,'rule','개인')).ok,false);
  assert.equal(row(await classify(call,a,'entry','개인')).personal,'100');
});
test('손상된 계획은 실제 매출 등록과 취소를 막지 않는다',async t=>{
  const {state,call,add}=await fixture(t);
  const db=new DatabaseSync(path.resolve(state.folder,'..','revenue.sqlite'));
  db.prepare('INSERT INTO planned_cost VALUES(?,?,?,?,?,?)').run('2027-01','a','2027-01-02','KRW','abc','test');
  db.close();
  const a=await add('first','매출','100',{due:'2027-01-03'});
  assert.equal(a.totalEntries,1);
  assert.equal(a.management.forecast.blocked,true);
  assert.equal((await call('void',{id:'first'})).totalEntries,0);
});
for(const why of ['unmatched','overpaid','duplicate','scan']){
  test('불확실한 입금이 있으면 전망 보류 '+why,async t=>{
    const {state,call,add}=await fixture(t);
    await add('sale','매출','200',{due:'2027-01-04'});
    if(why==='scan')fs.writeFileSync(path.join(state.folder,'invalid.csv'),'bad');
    if(why==='unmatched')await add('pay','입금','30');
    if(why==='overpaid')await add('pay','입금','210',{ref:'sale'});
    if(why==='duplicate')for(const id of ['a','b'])await add(id,'입금','30',{ref:'sale'});
    const result=await call('scan');
    if(why!=='scan')assert(result.issues.some(i=>i.kind===why));
    assert.equal(result.management.forecast.rows[0].change,null);
    assert.deepEqual((await call('snapshot',{month:'2026-10'})).management.forecast,result.management.forecast);
  });
}
