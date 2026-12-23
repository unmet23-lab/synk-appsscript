'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
const {createSolioCanon}=require('../src/solio-canon.cjs');
const {createSolioStarter}=require('../src/solio-starter.cjs');
const profile={brand:'도담잔',industry:'제조업',product:'수제 찻잔',price:38000,target:'찻잔을 찾는 고객'};
const accept={consent:true,termsVersion:'starter-v1'};
const ticket='solio_'+'a'.repeat(32)+'.'+'b'.repeat(64);
async function client(t){
  const userData=mkdtempSync(join(tmpdir(),'solio-native-starter-'));
  t.after(()=>rmSync(userData,{recursive:true,force:true,maxRetries:2}));
  const auth={signedIn:true,account:{synk_user_id:randomUUID()},sessionGeneration:1};
  const getAuthState=()=>auth;
  const canon=createSolioCanon({userData,getAuthState});
  const calls=[],opened=[];
  const server={ok:true,test:true,price:490000,phase:'paid',
    days:[0,7,30].map(day=>({day,date:'2026-12-15',due:true,done:false}))};
  const f={server,auth,canon,calls,opened,beforeToken:null,beforeReply:null};
  const starter=createSolioStarter({getAuthState,canon,userData,
    getAccessToken:async()=>{await f.beforeToken?.();return 'only-test-token'},
    openExternal:async url=>{opened.push(url)},
    fetcher:async(url,args)=>{
      assert(url.startsWith('https://workspace.synk.im/api/native/solio/starter/'));
      assert.equal(args.headers.Authorization,'Bearer only-test-token');assert.equal(args.credentials,'omit');assert.equal(args.redirect,'error');
      calls.push(JSON.parse(args.body));await f.beforeReply?.();
      if(f.response)return f.response();
      return Response.json(server);
    }});
  const s=await canon.snapshot();
  f.run=(action,extra={})=>starter.run({action,stamp:s.sessionStamp,version:0,...extra});
  return f;
}
test('native checkout only opens a fixed host, checks single-use consent and never returns token to renderer',async t=>{
  const f=await client(t);
  Object.assign(f.server,{phase:'pending',ticket,termsUrl:'https://synk.im/shift/solio/terms/'});
  for(const b of [{},{...accept,consent:false},{...accept,amount:1},{...accept,url:'https://example.invalid'}])
    assert.equal((await f.run('order',b)).ok,false);
  assert.equal(f.calls.length,0);
  assert((await f.run('terms')).ok);
  f.server.phase='paid';
  const afterPayment=await f.run('terms');
  assert.equal(afterPayment.needsSetup,true);assert.equal(afterPayment.days.length,3);
  f.opened.pop();f.server.phase='pending';
  const result=await f.run('order',accept);assert.equal(result.phase,'pending');
  assert.deepEqual(f.opened,[f.server.termsUrl,'https://synk.im/shift/solio/checkout/#'+ticket]);
  assert(!JSON.stringify(result).includes(ticket));
  f.server.ticket='https://example.invalid';
  assert.equal((await f.run('order',accept)).ok,false);
  f.server.termsUrl='https://synk.im.example.invalid/shift/solio/terms/';
  assert.equal((await f.run('terms')).ok,false);
  assert.equal(f.opened.length,2);
});
test('account generation changes fence native calls, opening the browser and setup',async t=>{
  const f=await client(t);
  f.beforeToken=()=>{f.auth.sessionGeneration++};
  assert.equal((await f.run('setup',{profile})).code,'ACCOUNT_CHANGED');assert.equal(f.calls.length,0);
  const g=await client(t);g.beforeReply=()=>{g.auth.sessionGeneration++};
  assert.equal((await g.run('setup',{profile})).code,'ACCOUNT_CHANGED');
  assert.equal((await g.canon.snapshot()).expectedVersion,0);
  const h=await client(t);Object.assign(h.server,{phase:'pending',ticket});h.beforeReply=()=>{h.auth.account.synk_user_id=randomUUID()};
  assert.equal((await h.run('order',accept)).code,'ACCOUNT_CHANGED');assert.equal(h.opened.length,0);
});
test('real first setup, no personal payload to server, profile preserved, guide regenerated after reopening',async t=>{
  const f=await client(t);
  for(const extra of [{price:0},{price:-1},{brand:'a'.repeat(65)},{product:'x\ny'},{target:'person@example.invalid'}])
    assert.equal((await f.run('setup',{profile:{...profile,...extra}})).ok,false);
  const first=await f.run('setup',{profile});assert(first.ok);assert.match(first.guide,/도담잔/);assert.match(first.guide,/38,000원/);
  assert(f.calls.every(body=>Object.keys(body).join()==='account'));
  assert.equal((await f.canon.snapshot()).expectedVersion,1);
  assert.equal((await f.run('setup',{profile:{...profile,brand:'other'}})).code,'VERSION_CONFLICT');
  const reopened=await f.run('state',{version:1});assert.equal(reopened.guide,first.guide);
  assert.equal((await f.run('setup',{profile,version:1})).ok,false);
  f.server.phase='cancelled';assert.equal((await f.run('state',{version:1})).guide,undefined);
  assert.equal((await f.canon.snapshot()).canon.identity.brandName,profile.brand);
});
test('unapproved, cancelled or malformed replies do not save data or expose material',async t=>{
  const f=await client(t);
  for(const phase of ['closed','cancelled','offer','hold','pending','failed']){
    f.server.phase=phase;assert.equal((await f.run('setup',{profile})).guide,undefined);
  }
  Object.assign(f.server,{phase:'paid',price:1});
  assert.equal((await f.run('setup',{profile})).ok,false);
  assert.equal((await f.canon.snapshot()).expectedVersion,0);
});
test('one of two concurrent setup calls can write, later check uses live account only',async t=>{
  const f=await client(t);
  const both=await Promise.all([f.run('setup',{profile}),f.run('setup',{profile})]);
  assert.deepEqual(both.map(x=>x.ok),[true,false]);
  assert.equal((await f.canon.snapshot()).expectedVersion,1);
  assert((await f.run('check',{version:1,day:0})).ok);
  assert.deepEqual(f.calls.at(-1),{account:f.auth.account.synk_user_id,day:0});
});

test('fixed practice and consult links and explicit per-order consent on refunds and replacement orders',async t=>{
  const f=await client(t);
  const orderRef='0'.repeat(64),refundReceipt='a'.repeat(24);
  assert.equal((await f.run('practice',{url:'https://example.net'})).ok,false);
  assert.equal((await f.run('practice')).ok,true);
  assert.equal((await f.run('consult',{url:'https://example.net'})).ok,false);
  assert.equal((await f.run('consult')).ok,true);
  assert.deepEqual(f.opened,['https://synk.im/shift/solio/#solio-practice','https://synk.im/shift/solio/#solio-consult']);
  assert.equal(f.calls.length,0);
  assert.equal((await f.run('refund',{orderRef,confirm:false})).ok,false);
  assert.equal((await f.run('reorder',{orderRef,...accept,consent:false})).ok,false);
  Object.assign(f.server,{orderRef,refundReceipt});
  f.beforeReply=async()=>{
    f.beforeReply=null;
    const s=await f.canon.snapshot();
    const r=await f.canon.save({sessionStamp:s.sessionStamp,expectedVersion:0,canon:{brand:profile.brand}});
    assert.equal(r.ok,true);
  };
  assert.equal((await f.run('refund',{orderRef,confirm:true})).refundReceipt,refundReceipt);
  assert.deepEqual(f.calls[0],{account:f.auth.account.synk_user_id,orderRef,confirm:true});
  Object.assign(f.server,{phase:'cancelled',canReorder:true});
  assert.equal((await f.run('state')).canReorder,true);
  Object.assign(f.server,{phase:'pending',ticket});
  assert.equal((await f.run('reorder',{orderRef,...accept})).ok,true);
  assert.deepEqual(f.calls.at(-1),{account:f.auth.account.synk_user_id,orderRef,...accept});
  assert.equal(f.opened.at(-1),'https://synk.im/shift/solio/checkout/#'+ticket);
});

test('feedback follows the same account, order and day without forwarding profile or text',async t=>{
  const f=await client(t),orderRef='8'.repeat(64);
  Object.assign(f.server,{surveyDay:0,orderRef});
  const answer={day:0,rating:3,reason:'setup',used:false,consent:true,orderRef};
  const setup=await f.run('setup',{profile});
  assert.equal(setup.surveyDay,0);
  assert.deepEqual(setup.firstJob,{...profile,price:'38,000원'});
  assert.equal((await f.run('feedback',answer)).code,'VERSION_CONFLICT');
  const submit=patch=>f.run('feedback',{version:1,...answer,...patch});
  assert.equal((await submit({consent:false})).code,'VALUE');
  assert.equal((await submit({question:'free'})).code,'VALUE');
  assert.equal(f.calls.length,1);
  Object.assign(f.server,{submitted:true,day:0});
  assert.deepEqual(await submit(),{ok:true,submitted:true,orderRef,day:0});
  assert.deepEqual(f.calls.at(-1),{...answer,account:f.auth.account.synk_user_id});
  assert.equal((await submit({day:7})).code,'UNAVAILABLE');
  Object.assign(f.server,{surveyAnswered:[0],surveyDay:7});
  assert.deepEqual((await f.run('state',{version:1})).surveyAnswered,[0]);
  for(const bad of [[0,0],[7],[-1],['0'],[0,7,30,31]]){
    f.server.surveyAnswered=bad;
    assert.equal((await f.run('state',{version:1})).surveyAnswered,undefined);
  }
  f.beforeReply=()=>{f.auth.sessionGeneration++};
  assert.equal((await submit()).code,'ACCOUNT_CHANGED');
});

test('previous setup never generates a first job for an unpaid, held, cancelled or refunded order',async t=>{
  const f=await client(t),orderRef='8'.repeat(64);
  Object.assign(f.server,{orderRef});
  assert.equal((await f.run('setup',{profile})).ok,true);
  for(const phase of ['pending','hold','cancelled']){
    Object.assign(f.server,{phase});
    assert.equal((await f.run('state',{version:1})).firstJob,undefined);
  }
  Object.assign(f.server,{phase:'paid',refundReceipt:'invalid',surveyAnswered:[-1]});
  const invalid=await f.run('state',{version:1});
  assert.equal(invalid.firstJob,undefined);
  assert.equal(invalid.surveyAnswered,undefined);
  Object.assign(f.server,{refundReceipt:'a'.repeat(24),refundStatus:'processing'});
  const again=await f.run('refund',{orderRef,confirm:true,version:1});
  assert.deepEqual(again.surveyAnswered,[-1]);
  assert.equal(again.firstJob,undefined);
});

test('only a read-only care report gets one more attempt after a temporary read failure',async t=>{
  const f=await client(t),orderRef='5'.repeat(64);
  f.server.orderRef=orderRef;
  await f.run('setup',{profile});
  const read=()=>f.run('care',{orderRef,version:1});
  let reads=0;
  f.response=()=>++reads===1?Response.json({}, {status:500}):Response.json(f.server);
  assert((await read()).care);
  assert.equal(reads,3); // failure, fresh read and final order verification
  reads=0;
  f.response=()=>{reads++;return Response.json({}, {status:500})};
  assert.equal((await read()).code,'UNAVAILABLE');
  assert.equal(reads,2);
  reads=0;
  assert.equal((await f.run('refund',{orderRef,confirm:true,version:1})).code,'UNAVAILABLE');
  assert.equal(reads,1);
  f.response=()=>{setTimeout(()=>{f.auth.sessionGeneration++},30);return Response.json({}, {status:500})};
  assert.equal((await read()).code,'ACCOUNT_CHANGED');
});
test('the refund survey belongs to the receipt and propagates an expiry rejection',async t=>{
  const f=await client(t),orderRef='9'.repeat(64);
  Object.assign(f.server,{orderRef,refundReceipt:'8'.repeat(24),refundStatus:'received',surveyDay:-1});
  const answer={day:-1,orderRef,consent:true,used:false,rating:2,reason:'error'};
  assert.equal((await f.run('state')).surveyDay,-1);
  assert.equal((await f.run('refund',{orderRef,confirm:true})).surveyDay,-1);
  f.response=()=>Response.json({ok:false,code:'EXPIRED'},{status:409});
  assert.equal((await f.run('feedback',answer)).code,'EXPIRED');
  f.response=()=>Response.json({ok:true,submitted:true,orderRef,day:-1});
  assert.equal((await f.run('feedback',answer)).submitted,true);
});
