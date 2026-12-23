'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classify,report}=require('../src/solio-care.cjs');
const {createSolioStarter}=require('../src/solio-starter.cjs');
const {loginOf,sessionStampOf}=require('../src/solio-design-common.cjs');
const {randomUUID}=require('node:crypto');
test('local help routes questions including inflected Korean and refuses private data',()=>{
  const cases={purchase:['가격이요','얼마인가요?','맞춤 설정이 뭐예요','유료 맞춤 설정 상담은 어떻게 받나요','상담 신청하고 싶어요','49만 원이면 무엇을 해 주나요','결제는 어디서 하나요','결제하고 싶어요','결제하려면 어떻게 해야 하나요',
      '유료 맞춤 설정은 무엇을 도와주고 어떻게 신청하나요'],
    payment:['카드 승인이 났나요','결제가 됐나요','돈이 빠져나갔어요','결제는 어디서 확인하나요','결제하려는데 안돼요','결제 확인이 늦어질 때 중복 주문 없이 어떻게 확인하나요'],
    refund:['2026-12-14에 결제했는데 환불이 안 됐어요','환불 가능한가요','결제를 취소하고 싶어요','맞춤 설정도 환불되나요'],setup:['설정이 안돼요','업종을 바꾸려면'],
    backup:['저장한 자료 복원','컴퓨터를 바꿨어요'],notice:['공고는 어디서 찾나요','모집 중인 공고'],
    profit:['원가는 어떻게 계산하나요','마진은 얼마죠'],account:['로그인이 풀렸어요','계정이 바뀌었어요'],
    error:['저장이 안돼요','검색이 안 돼요','다운로드가 안돼요','앱이 멈췄어요','연결 오류가 났어요'],report:['성과 보고서 보여줘','활동 요약 보는 법'],
    unknown:['','오늘 날씨는?','주차가 안돼요'],private:['문의 abc@example.invalid','계좌번호 ０００ １２３ ４５６']};
  for(const [expected,v] of Object.entries(cases))for(const text of v)assert.equal(classify(text),expected,text);
});
test('KST days 7/30 are inclusive, alerts are capped, missing data is never a usage claim',()=>{
  const canon={identity:{industry:'레슨'},essence:{products:'교재'},audience:{targetCustomers:'청소년'}};
  const at=Date.parse('2026-12-14T15:00:00Z');
  const board={items:[],alerts:['a','b','c','d']};
  const r=()=>report(canon,board,at);
  assert.equal(r().signal,'new');assert.equal(r().alerts.length,3);
  const item={updated:new Date(at+1).toISOString(),form:{status:'active',docs:[]}};
  board.items.push(item);assert.equal(r().gap,null);
  for(const [n,signal] of [[0,'resume'],[6,'resume'],[7,'week'],[29,'week'],[30,'month']]){
    item.updated=new Date(at-n*86400000).toISOString();
    assert.equal(r().signal,signal);assert.equal(r().recent,n===30?0:1);
  }
  board.recovery=true;assert.equal(r().signal,'recovery');
});
function fixture(){
  const state={signedIn:true,account:{synk_user_id:randomUUID()},sessionGeneration:1};
  const getAuthState=()=>state;
  const stamp=sessionStampOf(loginOf(getAuthState));
  const f={calls:0,stamp,snapshot:{ok:true,sessionStamp:stamp,expectedVersion:0}};
  const orderRef='a'.repeat(64);
  const info={ok:true,price:490000,phase:'paid',test:true,orderRef,
    days:[0,7,30].map(day=>({day,date:'2026-12-15',due:true,done:false}))};
  const {run}=createSolioStarter({getAuthState,getAccessToken:async()=>'test',canon:{
    snapshot:async()=>f.snapshot,save:async o=>f.save(o)
  },fetcher:async()=>{f.calls++;return f.reply?f.reply(info,state):Response.json(info)}});
  f.run=(action,more={})=>run({action,stamp,version:0,...more});f.orderRef=orderRef;return f;
}
test('reads retry once under the original login, no write replay, no secret or help on wire',async()=>{
  const f=fixture();
  f.reply=()=>{throw Error('offline')};
  assert.equal((await f.run('help',{question:'환불'})).intent,'refund');
  assert.equal((await f.run('help',{question:'질'.repeat(401)})).code,'VALUE');
  assert.equal(f.calls,0);
  assert.equal((await f.run('state')).code,'UNAVAILABLE');assert.equal(f.calls,2);
  assert.equal((await f.run('refund',{orderRef:f.orderRef,confirm:true})).code,'UNAVAILABLE');assert.equal(f.calls,3);
  f.reply=()=>{throw new DOMException('timeout','TimeoutError')};
  assert.equal((await f.run('state')).code,'UNAVAILABLE');assert.equal(f.calls,4);
  f.reply=(_,s)=>{s.sessionGeneration++;throw Error('logout')};
  assert.equal((await f.run('state')).code,'ACCOUNT_CHANGED');assert.equal(f.calls,5);
});
test('a competing first profile cannot be replaced by recovery, reports require the correct order',async()=>{
  const f=fixture();
  f.save=o=>{f.snapshot={...f.snapshot,expectedVersion:1,canon:{...o.canon,audience:{targetCustomers:'다른 대상'}}};throw Error('lost')};
  const profile={brand:'가게',industry:'교육',product:'회화',target:'성인',price:35000};
  assert.equal((await f.run('setup',{profile})).code,'VERSION_CONFLICT');
  assert.equal((await f.run('care',{version:1,orderRef:'b'.repeat(64)})).code,'NOT_READY');
  assert.equal(f.snapshot.canon.audience.targetCustomers,'다른 대상');
});
test('failed first write with unchanged version reports an unavailable store, not a conflict',async()=>{
  const f=fixture(),profile={brand:'가게',industry:'교육',product:'회화',target:'성인',price:35000};
  f.save=()=>{throw Error('offline disk')};
  assert.equal((await f.run('setup',{profile})).code,'UNAVAILABLE');
  assert.equal(f.snapshot.expectedVersion,0);
});
