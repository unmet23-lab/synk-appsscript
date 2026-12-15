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
  const starter=createSolioStarter({getAuthState,canon,
    getAccessToken:async()=>{await f.beforeToken?.();return 'only-test-token'},
    openExternal:async url=>{opened.push(url)},
    fetcher:async(url,args)=>{
      assert(url.startsWith('https://workspace.synk.im/api/native/solio/starter/'));
      assert.equal(args.headers.Authorization,'Bearer only-test-token');assert.equal(args.credentials,'omit');assert.equal(args.redirect,'error');
      calls.push(JSON.parse(args.body));await f.beforeReply?.();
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

test('fixed practice link and explicit per-order consent on refunds and replacement orders',async t=>{
  const f=await client(t);
  const orderRef='0'.repeat(64),refundReceipt='a'.repeat(24);
  assert.equal((await f.run('practice',{url:'https://example.net'})).ok,false);
  assert.equal((await f.run('practice')).ok,true);
  assert.deepEqual(f.opened,['https://synk.im/shift/solio/#solio-practice']);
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
