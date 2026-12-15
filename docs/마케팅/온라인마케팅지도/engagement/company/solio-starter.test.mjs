import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { createCompanyApp } from './server.mjs';
import { NATIVE_ENTRY_IDENTITY } from './entry-destinations.mjs';

const alice=randomUUID(), bob=randomUUID(), origin='https://company.example.test';
const appPath='/api/native/solio/starter/', site='/api/store/solio-starter/';
const channelKey='channel-key-'+randomUUID(), storeId='store-'+randomUUID();
const signing=randomBytes(32);
const environment={
  SOLIO_STARTER_MODE:'TEST',SOLIO_STARTER_CHANNEL_TYPE:'TEST',SOLIO_STARTER_STORE_ID:storeId,
  SOLIO_STARTER_CHANNEL_KEY:channelKey,SOLIO_STARTER_API_SECRET:'synthetic-test',SOLIO_STARTER_WEBHOOK_SECRET:'whsec_'+signing.toString('base64'),
  SOLIO_STARTER_SELL:'1',SOLIO_STARTER_TEST_ACCOUNT:alice,SOLIO_STARTER_TERMS_URL:'https://synk.im/shift/solio/terms/'
};
const accept={termsVersion:'starter-v1',consent:true};
async function fixture(t,env=environment,realFetcher){
  const dir=await mkdtemp(join(tmpdir(),'solio-product-'));
  const issuer=NATIVE_ENTRY_IDENTITY.issuer,sessionId=randomUUID(),sub=randomUUID();
  const token=id=>'example.'+Buffer.from(JSON.stringify({iss:issuer+'/auth/v1',client_id:NATIVE_ENTRY_IDENTITY.clientId,sub,
    session_id:sessionId,iat:Math.floor(Date.now()/1000)-5,exp:Math.floor(Date.now()/1000)+3600,subject:id})).toString('base64url')+'.example';
  const identityFetch=async(url,init)=>{
    const id=init.headers.Authorization;
    if(!id.endsWith('.example'))return new Response(null,{status:401});
    const data=JSON.parse(Buffer.from(id.split('.')[1],'base64url'));
    return Response.json({ok:true,account:{synk_user_id:data.subject,status:'active'},sessions:[{id:sessionId,current:true,revoked:false,product:'platform'}]});
  };
  const gateway={status:404,change:null,stamp:Date.now(),calls:0};
  const fetcher=async(url,options)=>{
    gateway.calls++;
    assert.equal(options.redirect,'error');
    const u=new URL(url);
    assert.equal(u.origin,'https://api.portone.io');
    assert.equal(u.searchParams.get('storeId'),gateway.expectedStore||storeId);
    if(typeof gateway.status==='number')return Response.json({type:'PAYMENT_NOT_FOUND'},{status:gateway.status});
    const id=u.pathname.split('/').pop();
    const out={id,status:gateway.status,storeId,orderName:'솔리오 AI 업무 환경 세팅',paidAt:new Date(gateway.stamp).toISOString(),
      channel:{type:'TEST',key:channelKey},transactionId:'tx-'+id,currency:'KRW',amount:{total:490000,paid:490000,cancelled:0}};
    gateway.change?.(out);
    return Response.json(out);
  };
  let app,base;
  async function start(source){
    if(app)await app.stop();
    app=createCompanyApp({dataDir:dir,messengerDataDir:join(dir,'messenger'),port:0,host:'127.0.0.1',origin,allowTestHost:true,
      platformUrl:origin+'/platform/',schedule:false,workNotificationsEnabled:false,deviceNotificationsEnabled:false,synkIdentityConfig:null,
      synkCustomerIdentityConfig:{issuer,accountApiUrl:issuer+'/functions/v1/synk-account',publishableKey:'sb_publishable_synthetic_fixture',clientId:'customer-browser-fixture',redirectUri:origin+'/api/customer/synk-id/callback'},
      synkEntryIdentityFetch:identityFetch,synkCustomerIdentityFetch:identityFetch,messengerIdentityLinks:[],
      messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})},bookStoreEnv:{},
      clock:()=>new Date(gateway.stamp).toISOString(),solioStarterEnv:source,solioStarterFetcher:realFetcher||fetcher});
    base='http://127.0.0.1:'+(await app.start()).port;
  }
  t.after(async()=>{await app?.stop();assert(basename(dir).startsWith('solio-product-'));await rm(dir,{recursive:true,force:true,maxRetries:2})});
  await start(env);
  async function post(path,body,headers={}){
    const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
    return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')};
  }
  const client=(action,b={},owner=alice)=>post(appPath+action,{account:owner,...b},{authorization:'Bearer '+token(owner)});
  const ticket=(value,headers={})=>post(site+'checkout',{ticket:value},{origin:'https://synk.im',...headers});
  const hook=(paymentId,type='Transaction.Paid',signed=true,offset=0,eventStore=null)=>{
    const event={type,data:{paymentId,...(eventStore?{storeId:eventStore}:{})}},raw=JSON.stringify(event),id=randomUUID(),stamp=Math.floor(gateway.stamp/1000)+offset;
    const mac=createHmac('sha256',signing).update(id+'.'+stamp+'.'+raw).digest('base64');
    return post(site+'webhook',event,signed?{'webhook-id':id,'webhook-timestamp':String(stamp),'webhook-signature':'v1,'+mac}:{});
  };
  return {client,post,ticket,hook,gateway,token,start,dir,endpoint:()=>base,store:()=>app.store};
}

test('no merchant configuration means closed; no implicit use of book credentials or test channel in live',async t=>{
  const f=await fixture(t,{});
  assert.equal((await f.client('state')).data.phase,'closed');
  assert.equal((await f.client('order',accept)).status,403);
  await f.start({...environment,SOLIO_STARTER_MODE:'LIVE',SOLIO_STARTER_LIVE_APPROVED:'490000-KRW-starter-v1'});
  assert.equal((await f.client('state')).data.phase,'closed');
  assert.equal(f.gateway.calls,0);
});
test('actual native routes require active bearer, owner, accepted scope and exact shape',async t=>{
  const f=await fixture(t);
  assert.equal((await f.post(appPath+'state',{account:alice})).status,401);
  assert.equal((await f.client('order',{...accept,account:bob})).status,403);
  assert.equal((await f.client('state',{},bob)).data.phase,'closed');
  assert.equal((await f.client('order',accept,bob)).status,403);
  for(const b of [{},{...accept,termsVersion:'old'},{...accept,consent:false},{...accept,price:1},{...accept,status:'PAID'}])
    assert.equal((await f.client('order',b)).status,400);
  assert.equal((await f.client('state')).data.phase,'offer');
});
test('same pending payment ID after abandoned windows and fresh short-lived tickets',async t=>{
  const f=await fixture(t);
  const results=await Promise.all([f.client('order',accept),f.client('order',accept)]);
  const keys=results.map(r=>r.data.ticket);
  assert(keys.every(Boolean));assert.notEqual(keys[0],keys[1]);assert.equal(keys[0].split('.')[0],keys[1].split('.')[0]);
  const current=(await f.client('order',accept)).data.ticket;
  for(const k of keys)assert.equal((await f.ticket(k)).status,403);
  const r=await f.ticket(current);
  assert.equal(r.status,200);assert.equal(r.data.remainingMs,900000);
  assert.equal(r.data.payment.totalAmount,490000);assert.equal(r.data.payment.currency,'KRW');
  assert.match(r.cache,/no-store/);assert(!JSON.stringify(r).includes(alice));
  assert(!JSON.stringify(f.store().db.prepare("SELECT body FROM documents WHERE kind='solioStarterOrders'").all()).includes(current));
  assert.equal((await f.ticket(current,{origin:'https://unrelated.invalid'})).status,403);
  assert.equal((await f.ticket(current,{'content-type':'text/plain'})).status,415);
  assert.equal((await f.ticket('solio_'+'b'.repeat(32)+current.slice(38))).status,403);
  f.gateway.stamp+=900001;assert.equal((await f.ticket(current)).status,403);
  for(const status of ['READY','FAILED']){
    f.gateway.status=status;
    const before=await f.client('state');
    assert.equal(before.data.phase,status==='READY'?'pending':'failed');
    assert.equal(before.data.days.length,0);
    const x=await f.client('order',accept);
    assert.equal(x.data.ticket.split('.')[0],current.split('.')[0]);
  }
});
test('amount, store, channel, order, title, amount paid and currency mismatch never grant delivery',async t=>{
  const f=await fixture(t);
  await f.client('order',accept);f.gateway.status='PAID';
  for(const change of [x=>x.id='wrong',x=>x.storeId='other',x=>x.channel.type='LIVE',x=>x.channel.key='other',
    x=>x.amount.total=1,x=>x.currency='USD',x=>x.amount.paid=0,x=>x.orderName='other',x=>x.paidAt='bad']){
    f.gateway.change=change;
    assert.equal((await f.client('state')).status,409);
  }
  f.gateway.change=null;f.gateway.status=503;
  assert.equal((await f.client('order',accept)).status,503);
  f.gateway.status='PAY_PENDING';
  assert.equal((await f.client('order',accept)).data.phase,'hold');
  assert.equal((await f.client('check',{day:0})).status,403);
});
test('response loss and replay, original owner recovers on restart, no double issue, days and cancellation',async t=>{
  const f=await fixture(t);
  const key=(await f.client('order',accept)).data.ticket;
  const id=key.split('.')[0];
  assert.equal((await f.hook(id,'Transaction.Paid',false)).status,401);
  assert.equal((await f.hook(id,'Transaction.Paid',true,-600)).status,401);
  assert.equal((await f.hook(id)).status,503);
  f.gateway.status='FAILED';
  assert.equal((await f.hook(id)).status,503);
  f.gateway.status='PAID';
  await f.start(environment);
  assert.equal((await f.client('state')).data.phase,'paid');
  assert.equal((await f.ticket(key)).status,403);
  assert.equal((await f.client('order',accept)).data.ticket,undefined);
  assert.equal((await f.hook(id)).status,200);
  assert.equal((await f.hook(id)).status,200);
  assert.equal((await f.client('check',{day:7})).status,409);
  const start=f.gateway.stamp;
  for(const d of [0,7,30]){
    f.gateway.stamp=start+d*86400000;
    const twice=await Promise.all([f.client('check',{day:d}),f.client('check',{day:d})]);
    assert(twice.every(r=>r.data.days.find(m=>m.day===d)?.done));
  }
  assert.equal((await f.client('state',{},bob)).data.phase,'closed');
  f.gateway.status=503;assert.equal((await f.hook(id)).status,503);
  f.gateway.status='PAID';assert.equal((await f.client('state')).data.phase,'paid');
  f.gateway.status='PARTIAL_CANCELLED';assert.equal((await f.hook(id,'Transaction.Cancelled')).status,200);
  f.gateway.status='PAID';assert.equal((await f.hook(id)).status,200);
  assert.equal((await f.client('state')).data.phase,'cancelled');
  assert.equal((await f.client('check',{day:0})).status,403);
});
test('previous channel retained, no silent move, stopping sales does not remove previous delivery',async t=>{
  const f=await fixture(t);
  const initial=(await f.client('order',accept)).data.ticket;
  const id=initial.split('.')[0];
  assert.equal((await f.ticket(initial)).status,200);
  const swapped={...environment,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID()};
  await f.start(swapped);
  assert.equal((await f.client('order',accept)).status,503);
  const old=Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS_'),v]));
  await f.start({...swapped,...old});
  const r=await f.client('order',accept);
  assert.equal(r.data.ticket.split('.')[0],id);
  assert.equal((await f.ticket(r.data.ticket)).data.payment.channelKey,channelKey);
  f.gateway.status='PAID';await f.start({...swapped,...old,SOLIO_STARTER_SELL:'0'});
  assert.equal((await f.client('state')).data.phase,'paid');
  f.gateway.change=x=>x.amount.cancelled=1;
  assert.equal((await f.client('state')).data.phase,'cancelled');
});

test('renew terms on the same unpaid order and migrate an unopened or retired 404 checkout, never a paid order',async t=>{
  const f=await fixture(t);
  const original=(await f.client('order',accept)).data.ticket;
  const rec=f.store().db.prepare("SELECT id FROM documents WHERE kind='solioStarterOrders'").get();
  const row=f.store().get('solioStarterOrders',rec.id);
  f.store().put('solioStarterOrders',rec.id,{...row,terms:'old'});
  assert.equal((await f.ticket(original)).status,403);
  const second={...environment,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID()};
  await f.start(second);
  assert.equal((await f.client('order',{...accept,termsVersion:'old'})).status,400);
  const renewed=(await f.client('order',accept)).data.ticket;
  assert.equal(renewed.split('.')[0],original.split('.')[0]);
  assert.equal((await f.ticket(renewed)).data.payment.channelKey,second.SOLIO_STARTER_CHANNEL_KEY);
  const previous=Object.fromEntries(Object.entries(second).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS_'),v]));
  await f.start({...environment,...previous,SOLIO_STARTER_PREVIOUS_RETIRED:second.SOLIO_STARTER_CHANNEL_KEY});
  assert.equal((await f.ticket(renewed)).status,409);
  assert.equal((await f.client('order',accept)).data.phase,'hold');
  f.gateway.stamp+=900001;
  const next=(await f.client('order',accept)).data.ticket;
  assert.equal(next.split('.')[0],original.split('.')[0]);
  assert.equal((await f.ticket(next)).data.payment.channelKey,channelKey);
  assert.equal((await f.ticket(renewed)).status,403);
  f.gateway.status='PAID';
  assert.equal((await f.client('state')).data.phase,'paid');
});

test('dedicated LIVE settings fail closed independently, only synthetic fixture traffic',async t=>{
  const env={...environment,SOLIO_STARTER_MODE:'LIVE',SOLIO_STARTER_CHANNEL_TYPE:'LIVE',SOLIO_STARTER_LIVE_APPROVED:'490000-KRW-starter-v1'};
  const f=await fixture(t,env);
  assert.equal((await f.client('state')).data.phase,'offer');
  for(const key of ['SELL','LIVE_APPROVED','TERMS_URL','API_SECRET','CHANNEL_KEY','CHANNEL_TYPE','STORE_ID','WEBHOOK_SECRET']){
    await f.start({...env,['SOLIO_STARTER_'+key]:''});
    assert.equal((await f.client('state')).data.phase,'closed');
    assert.equal((await f.client('order',accept)).status,403);
  }
  assert.equal(f.gateway.calls,0);
});
for(const phase of ['READY','FAILED'])test('retired '+phase+' is retried after grace in same store, prior late payment held',async t=>{
  const f=await fixture(t);
  const original=(await f.client('order',accept)).data.ticket;
  await f.ticket(original);f.gateway.status=phase;
  if(phase==='READY')assert.equal((await f.hook(original.split('.')[0],'Transaction.Ready')).status,200);
  const prior=Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS_'),v]));
  const switched={...environment,...prior,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),SOLIO_STARTER_PREVIOUS_RETIRED:channelKey};
  await f.start(switched);
  assert.equal((await f.client('order',accept)).data.phase,'hold');
  f.gateway.stamp+=900001;
  await f.start({...switched,SOLIO_STARTER_STORE_ID:'store-'+randomUUID()});
  assert.equal((await f.client('order',accept)).data.phase,'hold');
  await f.start(switched);
  const fresh=(await f.client('order',accept)).data.ticket;
  assert.equal(fresh.split('.')[0],original.split('.')[0]);
  assert.equal((await f.ticket(fresh)).data.payment.channelKey,switched.SOLIO_STARTER_CHANNEL_KEY);
  f.gateway.status='PAID';
  if(phase==='READY'){
    await f.start({...switched,SOLIO_STARTER_WEBHOOK_SECRET:'whsec_'+randomBytes(32).toString('base64')});
    assert.equal((await f.hook(fresh.split('.')[0])).status,200);
    f.gateway.status='READY';assert.equal((await f.client('order',accept)).data.phase,'hold');
    const id=fresh.split('.')[0];
    assert.equal((await f.hook(id,'Transaction.Cancelled')).status,503);
    f.gateway.status='PARTIAL_CANCELLED';
    assert.equal((await f.hook(id,'Transaction.PartialCancelled')).status,200);
    assert.equal((await f.hook(id,'Transaction.PartialCancelled')).status,200);
    assert.equal((await f.client('state')).data.phase,'cancelled');
    assert.equal((await f.ticket(fresh)).status,403);
  }else{
    f.gateway.change=p=>p.channel.key=switched.SOLIO_STARTER_CHANNEL_KEY;
    assert.equal((await f.client('state')).data.phase,'paid');
  }
});

test('multiple prior settings retain first channel rights and signed cancellation',async t=>{
  const f=await fixture(t);
  const id=(await f.client('order',accept)).data.ticket.split('.')[0];
  f.gateway.status='PAID';assert.equal((await f.client('state')).data.phase,'paid');
  const cfg=n=>Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS'+n+'_'),v]));
  await f.start({...environment,...cfg(''),...cfg('2'),SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),
    SOLIO_STARTER_PREVIOUS_CHANNEL_KEY:'channel-key-'+randomUUID(),SOLIO_STARTER_PREVIOUS_RETIRED:channelKey});
  assert.equal((await f.client('state')).data.phase,'paid');
  f.gateway.status='CANCELLED';assert.equal((await f.hook(id,'Transaction.Cancelled')).status,200);
  assert.equal((await f.client('state')).data.phase,'cancelled');
});
test('closed store requires settlement confirmation and new consent, old receipt cannot be used in new store',async t=>{
  const f=await fixture(t);const first=(await f.client('order',accept)).data.ticket;await f.ticket(first);
  const old=Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS2_'),v]));
  const next={...environment,...old,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),SOLIO_STARTER_STORE_ID:'store-'+randomUUID(),
    SOLIO_STARTER_PREVIOUS_RETIRED:'other,'+channelKey};
  f.gateway.stamp+=901000;await f.start(next);
  assert.equal((await f.client('order',accept)).data.phase,'hold');
  await f.start({...next,SOLIO_STARTER_SETTLED_STORES:storeId});
  assert.equal((await f.client('order',{...accept,consent:false})).status,400);
  const reopened=(await f.client('order',accept)).data.ticket;
  assert.equal(first.split('.')[0],reopened.split('.')[0]);
  assert.equal((await f.ticket(first)).status,403);
  f.gateway.expectedStore=next.SOLIO_STARTER_STORE_ID;
  const pay=await f.ticket(reopened);
  assert.equal(pay.data.payment.storeId,next.SOLIO_STARTER_STORE_ID);
  f.gateway.status='PAID';
  assert.equal((await f.client('state')).status,409);
});

test('settled store late notice never removes a verified current receipt or disables its cancellation',async t=>{
  const f=await fixture(t);
  const first=(await f.client('order',accept)).data.ticket;await f.ticket(first);
  const old=Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS_'),v]));
  const next={...environment,...old,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),SOLIO_STARTER_STORE_ID:'store-'+randomUUID(),
    SOLIO_STARTER_PREVIOUS_RETIRED:channelKey,SOLIO_STARTER_SETTLED_STORES:storeId};
  f.gateway.stamp+=901000;await f.start(next);
  const renewed=(await f.client('order',accept)).data.ticket;
  const useCurrent=()=>{f.gateway.expectedStore=next.SOLIO_STARTER_STORE_ID;
    f.gateway.change=p=>{p.storeId=next.SOLIO_STARTER_STORE_ID;p.channel.key=next.SOLIO_STARTER_CHANNEL_KEY}};
  useCurrent();assert.equal((await f.ticket(renewed)).status,200);
  f.gateway.status='PAID';assert.equal((await f.client('state')).data.phase,'paid');
  f.gateway.expectedStore=null;f.gateway.change=null;
  assert.equal((await f.hook(first.split('.')[0],'Transaction.Paid',true,0,storeId)).status,200);
  const currentId=first.split('.')[0];
  assert.equal((await f.hook(currentId,'Transaction.Cancelled',true,0,storeId)).status,503);
  f.gateway.status='CANCELLED';
  assert.equal((await f.hook(currentId,'Transaction.Cancelled',true,0,storeId)).status,200);
  f.gateway.status='PAID';useCurrent();assert.equal((await f.client('state')).data.phase,'paid');
  f.gateway.status='CANCELLED';assert.equal((await f.client('state')).data.phase,'cancelled');
});

test('retired same-store checkout cancelled before delayed paid webhook cannot be reopened',async t=>{
  const f=await fixture(t);
  const first=(await f.client('order',accept)).data.ticket;await f.ticket(first);
  const old=Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS_'),v]));
  f.gateway.stamp+=901000;
  const replacement={...environment,...old,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),SOLIO_STARTER_PREVIOUS_RETIRED:channelKey};
  await f.start(replacement);
  const reopened=(await f.client('order',accept)).data.ticket;
  const id=first.split('.')[0];
  f.gateway.status='CANCELLED';
  assert.equal((await f.hook(id,'Transaction.Cancelled')).status,200);
  assert.equal((await f.client('state')).data.phase,'cancelled');
  f.gateway.status='PAID';assert.equal((await f.hook(id)).status,200);
  assert.equal((await f.client('order',accept)).data.phase,'cancelled');
  assert.equal((await f.ticket(reopened)).status,403);
});

for(const cancelFirst of [true,false])test('former store paid arrives first; independent cancellation before current delivery = '+cancelFirst,async t=>{
  const f=await fixture(t);
  const first=(await f.client('order',accept)).data.ticket;await f.ticket(first);
  const id=first.split('.')[0];
  const old=Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS_'),v]));
  const newStore='store-'+randomUUID(),newChannel='channel-key-'+randomUUID();
  f.gateway.stamp+=901000;
  await f.start({...environment,...old,SOLIO_STARTER_CHANNEL_KEY:newChannel,SOLIO_STARTER_STORE_ID:newStore,
    SOLIO_STARTER_PREVIOUS_RETIRED:channelKey,SOLIO_STARTER_SETTLED_STORES:storeId});
  const renewed=(await f.client('order',accept)).data.ticket;
  const active=(status)=>{f.gateway.status=status;f.gateway.expectedStore=newStore;
    f.gateway.change=p=>{p.storeId=newStore;p.channel.key=newChannel;p.transactionId='new-'+id}};
  async function former(status,type){
    f.gateway.status=status;f.gateway.expectedStore=storeId;f.gateway.change=null;
    assert.equal((await f.hook(id,type,true,0,storeId)).status,200);
  }
  active(404);assert.equal((await f.ticket(renewed)).status,200);
  await former('PAID','Transaction.Paid');
  active('READY');
  assert.equal((await f.client('order',accept)).data.phase,'hold');
  assert.equal((await f.hook(id,'Transaction.Paid',true,0,newStore)).status,503);
  if(cancelFirst)await former('CANCELLED','Transaction.Cancelled');
  active('PAID');
  assert.equal((await f.hook(id,'Transaction.Paid',true,0,newStore)).status,200);
  assert.equal((await f.client('state')).data.phase,'paid');
  await former('CANCELLED','Transaction.Cancelled');
  await former('PAID','Transaction.Paid');
  active('PAID');assert.equal((await f.client('state')).data.phase,'paid');
  active('PARTIAL_CANCELLED');assert.equal((await f.client('state')).data.phase,'cancelled');
});

test('request receipt is persistent, bound to a paid account and order, never a refund or a charge',async t=>{
  const f=await fixture(t);
  const initial=(await f.client('order',accept)).data;
  await f.ticket(initial.ticket);
  f.gateway.status='PAID';
  const {orderRef}= (await f.client('state')).data;
  assert.match(orderRef,/^[a-f0-9]{64}$/);
  const confirm={orderRef,confirm:true};
  assert.equal((await f.client('refund',{...confirm,confirm:false})).status,400);
  assert.equal((await f.client('refund',confirm,bob)).status,403);
  assert.equal((await f.client('refund',{...confirm,orderRef:'stale'})).status,409);
  assert.equal((await f.client('reorder',{orderRef,...accept})).status,409);
  f.gateway.status=502;
  assert.equal((await f.client('refund',confirm)).status,503);
  f.gateway.status='PAID';
  const responses=await Promise.all([f.client('refund',confirm),f.client('refund',confirm)]);
  const number=responses[0].data.refundReceipt;
  assert.match(number,/^[a-f0-9]{24}$/);assert.equal(number,responses[1].data.refundReceipt);
  assert.equal(responses[0].data.phase,'paid');
  await f.start({...environment,SOLIO_STARTER_SELL:'0'});
  assert.equal((await f.client('state')).data.refundReceipt,number);
  assert.equal((await f.client('check',{day:0})).data.phase,'paid');
});
test('new purchase needs current full cancellation, new consent, independent ID and old event isolation',async t=>{
  const f=await fixture(t);
  const {ticket}=(await f.client('order',accept)).data;
  const id=ticket.split('.')[0];await f.ticket(ticket);
  f.gateway.status='PAID';
  const {orderRef}=(await f.client('state')).data;
  const again={...accept,orderRef};
  const receipt=(await f.client('refund',{orderRef,confirm:true})).data.refundReceipt;
  f.gateway.status='PARTIAL_CANCELLED';
  f.gateway.change=p=>p.amount.cancelled=10000;
  assert.equal((await f.client('state')).data.canReorder,false);
  assert.equal((await f.client('reorder',again)).status,409);
  f.gateway.status='CANCELLED';
  assert.equal((await f.client('state')).data.canReorder,false);
  f.gateway.change=p=>{p.amount.cancelled=490000;p.transactionId='other'};
  assert.equal((await f.client('state')).data.canReorder,false);
  f.gateway.change=p=>p.amount.cancelled=490000;
  assert.equal((await f.client('state')).data.canReorder,true);
  assert.equal((await f.client('order',accept)).data.phase,'cancelled');
  assert.equal((await f.client('reorder',{...again,termsVersion:'old'})).status,400);
  assert.equal((await f.client('reorder',{...again,consent:false})).status,400);
  f.gateway.status='PARTIAL_CANCELLED';
  assert.equal((await f.client('reorder',again)).status,409);
  f.gateway.status='CANCELLED';
  await f.start({...environment,SOLIO_STARTER_SELL:'0'});
  assert.equal((await f.client('reorder',again)).status,403);
  await f.start(environment);
  const orders=await Promise.all([f.client('reorder',again),f.client('reorder',again)]);
  assert.deepEqual(orders.map(r=>r.status).sort(),[200,409]);
  const next=orders.find(r=>r.status===200).data;
  assert.notEqual(next.ticket.split('.')[0],id);
  assert.equal(f.store().get('solioStarterHistory',id).refund.number,receipt);
  assert.equal((await f.ticket(ticket)).status,403);
  f.gateway.status=404;f.gateway.change=null;
  assert.equal((await f.ticket(next.ticket)).status,200);
  f.gateway.status='PAID';
  assert.equal((await f.hook(id,'Transaction.Cancelled')).status,200);
  assert.equal((await f.hook(id,'Transaction.Paid')).status,200);
  assert.equal((await f.hook(id,'Transaction.Paid',false)).status,401);
  const state=(await f.client('state')).data;
  assert.equal(state.phase,'paid');assert.notEqual(state.orderRef,orderRef);
  assert.equal(state.refundReceipt,undefined);assert(state.days.every(d=>!d.done));
  assert.equal((await f.client('refund',{orderRef,confirm:true})).status,409);
});

test('channel-less attempts can retry only the same authorized pending ID and never deliver',async t=>{
 const f=await fixture(t);
 const id=(await f.client('order',accept)).data.ticket.split('.')[0];
 f.gateway.change=x=>{delete x.channel};
 for(const state of ['READY','FAILED']){
   f.gateway.status=state;
   assert.equal((await f.client('state')).data.phase,state==='READY'?'pending':'failed');
   assert.equal((await f.client('order',accept)).data.ticket.split('.')[0],id);
   assert.equal((await f.client('check',{day:0})).status,403);
 }
 f.gateway.status='PAID';
 assert.equal((await f.client('state')).status,409);
 f.gateway.change=null;
 assert.equal((await f.client('state')).data.phase,'paid');
 assert.equal((await f.hook(id,'Transaction.CancelPending',false)).status,401);
 assert.equal((await f.hook(id,'Transaction.CancelPending')).status,200);
 assert.equal((await f.hook(id,'Transaction.Cancelled')).status,503);
 assert.equal((await f.client('state')).data.phase,'paid');
 f.gateway.status='READY';f.gateway.change=x=>{delete x.channel};
 assert.equal((await f.client('order',accept)).status,409);
});

test('full cancellation still denies repurchase after store conflict, review or channel migration',async t=>{
 const f=await fixture(t);
 const {ticket}=(await f.client('order',accept)).data;
 await f.ticket(ticket);f.gateway.status='PAID';
 const {orderRef}=(await f.client('state')).data;
 f.gateway.status='CANCELLED';f.gateway.change=p=>p.amount.cancelled=490000;
 assert.equal((await f.client('state')).data.canReorder,true);
 const db=f.store(),kind='solioStarterOrders',id=db.db.prepare("SELECT id FROM documents WHERE kind=?").get(kind).id;
 const orig=db.get(kind,id);
 for(const restriction of [{conflict:{seen:true}},{prior:['old']},{review:true},{otherStores:{old:{state:'paid'}}},{blockRetry:true},{reviewChannel:'old'}]){
   db.put(kind,id,{...orig,...restriction});
   assert.equal((await f.client('state')).data.canReorder,false);
   assert.equal((await f.client('reorder',{orderRef,...accept})).status,409);
   assert.equal(db.get(kind,id).id,orig.id);
 }
});

test('two retired channels share a former store: verified late payment on the second lookup candidate freezes new checkout',async t=>{
  const f=await fixture(t);
  const ticket=(await f.client('order',accept)).data.ticket;
  const id=ticket.split('.')[0];
  assert.equal((await f.ticket(ticket)).status,200);
  const middle='channel-key-'+randomUUID();
  const history=(tag,channel)=>Object.fromEntries(Object.entries({...environment,SOLIO_STARTER_CHANNEL_KEY:channel})
    .map(([k,v])=>[k.replace('STARTER_','STARTER_'+tag+'_'),v]));
  f.gateway.stamp+=901000;
  await f.start({...environment,...history('PREVIOUS',channelKey),SOLIO_STARTER_CHANNEL_KEY:middle,
    SOLIO_STARTER_PREVIOUS_RETIRED:channelKey});
  const second=(await f.client('order',accept)).data.ticket;
  assert.equal((await f.ticket(second)).status,200);
  const latestStore='store-'+randomUUID();
  f.gateway.stamp+=901000;
  await f.start({...environment,...history('PREVIOUS',middle),...history('PREVIOUS2',channelKey),
    SOLIO_STARTER_STORE_ID:latestStore,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),
    SOLIO_STARTER_SETTLED_STORES:storeId,SOLIO_STARTER_PREVIOUS_RETIRED:channelKey+','+middle});
  const next=(await f.client('order',accept)).data.ticket;
  assert.equal(next.split('.')[0],id);
  f.gateway.status='PAID';f.gateway.change=p=>p.amount.paid=1;
  assert.equal((await f.hook(id,'Transaction.Paid',true,0,storeId)).status,409);
  f.gateway.change=null;
  assert.equal((await f.hook(id,'Transaction.Paid',true,0,storeId)).status,200);
  f.gateway.expectedStore=latestStore;f.gateway.status=404;
  assert.equal((await f.ticket(next)).status,403);
  assert.equal((await f.client('order',accept)).data.phase,'hold');
  assert.equal((await f.client('check',{day:0})).status,403);
});

// No real credentials or provider traffic in this file.
const auto={...environment,SOLIO_STARTER_REFUND_ENABLE:'TEST',SOLIO_STARTER_REFUND_DAYS:'7',
  SOLIO_STARTER_REFUND_START_MS:'1700000000000',SOLIO_STARTER_REFUND_APPROVED:'FULL-490000-starter-v1'};
async function automatic(t,overrides={}){
  let status='PAID',f,requests=0,approvedAt,edit=()=>{},response='success';
  const gateway=async(url,init)=>{
    const u=new URL(url);
    assert.equal(u.origin,'https://api.portone.io');
    const id=u.pathname.split('/')[2];
    if(init.method==='POST'){
      requests++;
      assert.equal(u.pathname,'/payments/'+id+'/cancel');
      assert.equal(init.redirect,'error');
      assert.deepEqual(JSON.parse(init.body),{storeId,amount:490000,currentCancellableAmount:490000,reason:'고객의 전액 취소 요청'});
      if(response==='lost')throw Error('simulated timeout');
      if(response==='failed')return Response.json({cancellation:{status:'FAILED'}});
      if(response==='success')status='CANCELLED';
      return Response.json({cancellation:{status:response==='success'?'SUCCEEDED':'REQUESTED'}});
    }
    if(!approvedAt)return Response.json({type:'PAYMENT_NOT_FOUND'},{status:404});
    const out={id,status,storeId,orderName:'솔리오 AI 업무 환경 세팅',paidAt:approvedAt,
      channel:{type:'TEST',key:channelKey},transactionId:'tx-'+id,currency:'KRW',method:{type:'PaymentMethodCard'},
      amount:{total:490000,paid:490000,cancelled:status==='CANCELLED'?490000:status==='PARTIAL_CANCELLED'?5000:0,discount:0,taxFree:0}};
    edit(out);return Response.json(out);
  };
  f=await fixture(t,{...auto,...overrides},gateway);
  const {ticket}= (await f.client('order',accept)).data;
  assert.equal((await f.ticket(ticket)).status,200);
  approvedAt=new Date(f.gateway.stamp).toISOString();
  const {orderRef}=(await f.client('state')).data;
  return {f,request:()=>f.client('refund',{confirm:true,orderRef}),count:()=>requests,
    edit:value=>{edit=value},status:v=>{status=v},reply:v=>{response=v}};
}
test('one claim, one cancellation POST, no client amount and verified full cancellation',async t=>{
  const c=await automatic(t);
  const responses=await Promise.all([c.request(),c.request()]);
  assert.equal(c.count(),1);
  assert.equal(responses[0].data.refundReceipt,responses[1].data.refundReceipt);
  assert.equal(responses[0].data.refundStatus,'confirmed');
  assert.equal(responses[1].data.phase,'cancelled');
  assert.equal((await c.f.client('check',{day:0})).status,403);
});
test('lost response and restart never cause a second reversal; partial does not confirm',async t=>{
  const c=await automatic(t);
  c.reply('lost');assert.equal((await c.request()).data.refundStatus,'processing');
  await c.f.start(auto);
  assert.equal((await c.request()).data.refundStatus,'processing');
  c.status('PARTIAL_CANCELLED');const s=(await c.f.client('state')).data;
  assert.equal(s.refundStatus,'partial');assert.equal(s.canReorder,false);
  c.status('CANCELLED');assert.equal((await c.f.client('state')).data.refundStatus,'confirmed');
  assert.equal(c.count(),1);
});
test('non-card, partial history, mismatch and discounts cannot auto-cancel',async t=>{
  for(const alter of [x=>{x.method.type='PaymentMethodVirtualAccount'},x=>{x.cancellations=[{status:'REQUESTED'}]},x=>{x.amount.discount=100}]){
    const c=await automatic(t);c.edit(alter);assert.equal((await c.request()).data.refundStatus,'received');assert.equal(c.count(),0);
  }
  const m=await automatic(t);m.edit(p=>p.transactionId='not-the-receipt');
  assert.equal((await m.request()).status,409);assert.equal(m.count(),0);
});
test('no retrospective switch, policy change, wrong mode, out-of-window or grandfathered order',async t=>{
  for(const cfg of [{SOLIO_STARTER_REFUND_ENABLE:'LIVE'},{SOLIO_STARTER_REFUND_START_MS:'9999999999999'},{SOLIO_STARTER_REFUND_APPROVED:''}]){
    const c=await automatic(t,cfg);await c.f.start(auto);
    assert.equal((await c.request()).data.refundStatus,'received');assert.equal(c.count(),0);
  }
  const old=await automatic(t);old.f.gateway.stamp+=7*86400000;
  assert.equal((await old.request()).data.refundStatus,'received');assert.equal(old.count(),0);
  const off=await automatic(t);await off.f.start(environment);await off.request();await off.f.start(auto);
  assert.equal((await off.request()).data.refundStatus,'received');assert.equal(off.count(),0);
});
test('gateway failure stays visible for review until direct lookup verifies full amount',async t=>{
  const c=await automatic(t);c.reply('failed');
  assert.equal((await c.request()).data.refundStatus,'review');
  assert.equal((await c.request()).data.refundStatus,'review');assert.equal(c.count(),1);
  c.status('CANCELLED');assert.equal((await c.f.client('state')).data.refundStatus,'confirmed');
});
test('reconciliation rotates ten due receipts, skips expired and foreign rows, stops between reads',async()=>{
  const {makeReconciler}=await import('./solio-refunds.mjs');
  const rows=Array.from({length:16},(_,id)=>({mode:'TEST',key:id,id,refund:{number:id,at:100,claimed:true}}));
  rows[12].fullCancellation=true;rows[13].refund.claimed=false;rows[14].mode='LIVE';rows[15].refund.at=0;
  const calls=[];
  let stop=false,busy;
  const reconcile=makeReconciler({store:{all:()=>rows},kind:'orders',mode:'TEST',serial:(_,fn)=>fn(),
    now:()=>86400000,stopping:()=>stop,read:key=>rows[key],sync:async row=>{
      calls.push(row.id);busy=reconcile();
      if(row.id===1)throw Error('one unavailable');
      if(row.id===11)stop=true;
    }});
  await reconcile();await busy;assert.equal(calls.length,10);
  await reconcile();await reconcile();assert.deepEqual(calls,Array.from({length:12},(_,i)=>i));
});
test('cancellation failure records only a diagnostic category, not gateway data',async()=>{
  const {requestFullCancellation}=await import('./solio-refunds.mjs');
  for(const [status,reason] of [[401,'auth'],[403,'auth'],[409,'balance'],[503,'provider'],[200,'rejected']])
    assert.equal(await requestFullCancellation({id:'fake'},{storeId:'test'},async()=>Response.json(
      {cancellation:{status:'FAILED'},detail:'sensitive'},{status})),reason);
});
test('signed cancellation update after a partial refund reconciles without an app visit',async t=>{
  const c=await automatic(t);c.reply('lost');
  await c.request();
  const row=()=>c.f.store().all('solioStarterOrders')[0];
  const id=row().id;
  c.status('PARTIAL_CANCELLED');
  assert.equal((await c.f.hook(id,'Transaction.PartialCancelled')).status,200);
  assert.equal(row().phase,'cancelled');assert.equal(row().fullCancellation,false);
  c.status('CANCELLED');
  assert.equal((await c.f.hook(id,'Transaction.Cancelled')).status,200);
  assert.equal(row().fullCancellation,true);assert.equal(c.count(),1);
  await c.f.start({...auto,SOLIO_STARTER_SELL:'0'});
  const {orderRef}= (await c.f.client('state')).data;
  assert.equal((await c.f.client('reorder',{orderRef,...accept})).status,403);
});
test('previously accepted policy does not authorize a changed cancellation window',async t=>{
  const c=await automatic(t);
  assert(c.f.store().all('solioStarterOrders')[0].refundPolicy);
  await c.f.start({...auto,SOLIO_STARTER_REFUND_DAYS:'6'});
  assert.equal((await c.request()).data.refundStatus,'received');assert.equal(c.count(),0);
});
test('an inconclusive full-cancel webhook retries across channel rotation with sales closed',async t=>{
  const c=await automatic(t);c.reply('lost');await c.request();
  const row=()=>c.f.store().all('solioStarterOrders')[0];
  const id=row().id;
  c.status('PARTIAL_CANCELLED');
  assert.equal((await c.f.hook(id,'Transaction.PartialCancelled')).status,200);
  const previous=Object.fromEntries(Object.entries(environment).map(([k,v])=>[k.replace('STARTER_','STARTER_PREVIOUS_'),v]));
  await c.f.start({...auto,...previous,SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),SOLIO_STARTER_SELL:'0'});
  assert.equal((await c.f.hook(id,'Transaction.Cancelled')).status,503);
  assert.equal(row().fullCancellation,false);
  c.status('CANCELLED');
  assert.equal((await c.f.hook(id,'Transaction.Cancelled')).status,200);
  assert.equal(row().fullCancellation,true);assert.equal(c.count(),1);
  assert.equal((await c.f.client('state')).data.canReorder,false);
});

const surveyKind='solioStarterFeedback';
async function responseCard(t){
  const c=await automatic(t);
  const order=(await c.f.client('state')).data;
  const answer={day:0,rating:4,reason:'fit',used:true,consent:true,orderRef:order.orderRef};
  const submit=(more={},owner=alice)=>c.f.client('feedback',{...answer,...more},owner);
  return {...c,order,answer,submit,rows:()=>c.f.store().all(surveyKind)};
}
test('only answered categories are recorded, not customer texts, payment data or defaults',async t=>{
  const c=await responseCard(t);
  assert.equal(c.order.surveyDay,0);
  const before=c.f.store().all('solioStarterOrders');
  for(const patch of [{consent:false},{consent:1},{rating:0},{rating:6},{rating:4.5},{used:'yes'},{reason:'personal text'},{text:'not accepted'},{day:'0'},{day:4}]){
    assert.equal((await c.submit(patch)).status,400);
  }
  assert.equal((await c.submit({},bob)).status,403);
  assert.equal((await c.submit({orderRef:'b'.repeat(64)})).status,409);
  assert.equal((await c.submit({day:7})).status,409);
  assert.equal((await c.submit({day:-1})).status,409);
  assert.deepEqual(c.rows(),[]);
  const r=await c.submit();
  assert.deepEqual(r.data,{ok:true,submitted:true,orderRef:c.answer.orderRef,day:0});
  assert.deepEqual(c.f.store().all('solioStarterOrders'),before);
  assert.deepEqual(Object.keys(c.rows()[0]).sort(),['at','consentVersion','day','expiresAt','mode','orderRef','rating','reason','used']);
  assert.equal((await c.f.client('state')).data.surveyDay,undefined);
  assert.equal(c.count(),0);
});
test('double submit and lost acknowledgement produce a single immutable feedback answer',async t=>{
  const c=await responseCard(t);
  const rr=await Promise.all([c.submit(),c.submit(),c.submit()]);
  assert(rr.every(r=>r.status===200));
  assert.equal((await c.submit({rating:1})).status,409);
  assert.equal(c.rows().length,1);
  assert.equal(c.rows()[0].rating,4);
});
test('purchase anniversaries in Korea, missed window and 90 day expiry of survey only',async t=>{
  const c=await responseCard(t),start=c.f.gateway.stamp;
  const state=async()=> (await c.f.client('state')).data;
  const day=86400000,boundary=Math.floor((start+32400000)/day)*day-32400000;
  for(const n of [7,30]){
    c.f.gateway.stamp=boundary+n*day-1;
    const previous=(await state()).surveyDay;
    assert.notEqual(previous,n);
    c.f.gateway.stamp++;
    assert.equal((await state()).surveyDay,n);
    assert.equal((await c.submit({day:0})).status,409);
    assert.equal((await c.submit({day:n})).status,200);
    assert.deepEqual((await state()).surveyAnswered,n===7?[7]:[7,30]);
  }
  const {expireStarterFeedback}=await import('./solio-starter.mjs');
  assert.equal(expireStarterFeedback(c.f.store(),start+90*day-1),0);
  c.f.gateway.stamp=start+90*day;
  assert.equal(expireStarterFeedback(c.f.store(),c.f.gateway.stamp),2);
  assert.equal((await state()).surveyDay,undefined);
  assert.equal((await state()).phase,'paid');
  assert.equal((await c.submit({day:30})).status,409);
  assert.deepEqual(c.rows(),[]);
});
test('declining an invitation leaves refunds available and new orders independent',async t=>{
  const c=await responseCard(t);
  const response=(await c.request()).data;
  assert.equal(response.refundStatus,'confirmed');
  assert.equal(response.surveyDay,-1);
  assert.equal((await c.submit()).status,409);
  assert.equal((await c.submit({day:-1,used:false,rating:1})).status,200);
  assert.equal((await c.request()).data.surveyDay,undefined);
  assert.equal(c.count(),1);
  assert.equal((await c.f.client('reorder',{...accept,orderRef:c.answer.orderRef})).status,200);
  assert.equal((await c.submit({day:-1})).status,409);
  assert.equal(c.rows().length,1);
});
test('a concurrent survey cannot block, replay or rewrite refund claims',async t=>{
  const c=await responseCard(t);
  const [a,b,d]=await Promise.all([c.request(),c.submit(),c.request()]);
  assert.equal(a.data.refundReceipt,d.data.refundReceipt);
  assert.equal(a.data.refundStatus,'confirmed');
  assert([200,409].includes(b.status));
  assert.equal(c.count(),1);
  assert.equal((await c.submit()).status,409);
  assert.equal((await c.submit({day:-1})).status,200);
});
test('survey timeout and cancellation remain independent after the expiry boundary',async t=>{
  const c=await responseCard(t);
  await c.request();
  c.f.gateway.stamp+=90*86400000;
  assert.equal((await c.submit({day:-1})).status,409);
  assert.equal((await c.f.client('state')).data.surveyDay,undefined);
  assert.equal((await c.request()).data.refundStatus,'confirmed');
  assert.equal(c.count(),1);
});

test('closed checkout with no saved feedback leaves the server timer list unchanged',async t=>{
  const f=await fixture(t,{});
  const {createSolioStarterRoutes}=await import('./solio-starter.mjs');
  const route=createSolioStarterRoutes({store:f.store(),env:{},now:()=>f.gateway.stamp});
  assert.equal(route.reconcile,undefined);
});

test('reopening an order returns only its answered rounds until expiry and isolates the refund round',async t=>{
  const c=await responseCard(t),day=86400000;
  const state=async()=> (await c.f.client('state')).data;
  assert.equal((await state()).surveyAnswered,undefined);
  await c.submit();
  assert.deepEqual((await state()).surveyAnswered,[0]);
  await c.request();
  assert.equal((await state()).surveyAnswered,undefined);
  assert.equal((await c.submit({day:-1})).status,200);
  assert.deepEqual((await state()).surveyAnswered,[-1]);
  c.f.gateway.stamp+=90*day;
  assert.equal((await state()).surveyAnswered,undefined);
});

test('normal reconciliation expires only feedback even while sales are off',async t=>{
  const c=await responseCard(t);
  await c.submit();
  const store=c.f.store(),before=store.all('solioStarterOrders');
  const {createSolioStarterRoutes}=await import('./solio-starter.mjs');
  const route=createSolioStarterRoutes({store,env:{},now:()=>c.f.gateway.stamp});
  await route.reconcile();assert.equal(c.rows().length,1);
  c.f.gateway.stamp+=90*86400000;
  await route.reconcile();
  assert.deepEqual(c.rows(),[]);
  assert.deepEqual(store.all('solioStarterOrders'),before);
});
