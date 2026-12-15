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
