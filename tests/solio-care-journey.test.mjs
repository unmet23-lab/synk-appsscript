// Test-only handoff. Each synthetic owner uses a distinct test channel; no outbound calls.
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {Store} from '../docs/마케팅/온라인마케팅지도/engagement/company/store.mjs';
import {createSolioStarterRoutes} from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-starter.mjs';
const require=createRequire(import.meta.url);
const {createSolioStarter}=require('../desktop/src/solio-starter.cjs');
const {createSolioCanon}=require('../desktop/src/solio-canon.cjs');
import {fromSnapshot,summarize} from '../tools/solio-care-report.mjs';
const price=490000, day=86400000;
const data=[
 ['cake','케이크 공방','생일 케이크','생일 선물을 찾는 고객'],
 ['lesson','외국어 교육','회화 수업','직장인 수강생'],
 ['video','영상 제작','광고 영상','작은 가게'],
 ['shop','소매점','수제 가방','온라인 구매자'],
 ['service','컨설팅','매장 상담','예비 창업자'],
 ['general','출판업','안내 책자','동호회']
];
function fakeClient(store,index,dir,mixed=false){
  const owner=randomUUID(),token=randomUUID(),origin='https://synk.im';
  const clock={at:Date.parse('2026-12-15T00:30:00Z')},now=()=>clock.at;
  const env={SOLIO_STARTER_MODE:'TEST',SOLIO_STARTER_CHANNEL_TYPE:'TEST',SOLIO_STARTER_CHANNEL_KEY:'channel-key-'+randomUUID(),
    SOLIO_STARTER_STORE_ID:'store-'+randomUUID(),SOLIO_STARTER_TEST_ACCOUNT:owner,SOLIO_STARTER_SELL:'1',
    SOLIO_STARTER_WEBHOOK_SECRET:'synthetic-fixture',SOLIO_STARTER_API_SECRET:'synthetic-fixture',
    SOLIO_STARTER_TERMS_URL:'https://synk.im/shift/solio/terms/'};
  const auth={signedIn:true,account:{synk_user_id:owner},sessionGeneration:1};
  const getAuthState=()=>auth,canon=createSolioCanon({userData:dir,getAuthState});
  const actions=[],approved=new Map(),opened=[];
  const options={store,env,identity:async req=>{
    if(req.headers.authorization!=='Bearer '+token)throw Object.assign(Error(),{status:401});
    return owner;
  },clientAddress:()=>owner,now,send:(res,status,body)=>{res.result=Response.json(body,{status})}};
  let routes;
  async function call(url,init){
    const uri=new URL(url);
    assert.equal(uri.origin,'https://workspace.synk.im');assert.equal(init.method,'POST');
    const req=Readable.from([Buffer.from(init.body)]);
    req.method='POST';req.headers=Object.fromEntries(new Headers(init.headers));
    const res={setHeader(){}};
    assert(await routes(req,res,uri));return res.result;
  }

  Object.assign(env,{SOLIO_STARTER_REFUND_ENABLE:'TEST',SOLIO_STARTER_REFUND_DAYS:'7',
    SOLIO_STARTER_REFUND_START_MS:'1700000000000',SOLIO_STARTER_REFUND_APPROVED:'FULL-490000-starter-v1'});
  const slow=index%4===1,lost=index%4===2,unstable=index%7===0,setupLost=index%5===0;
  let attempts=0,writes=0,offset=0;
  const fetcher=async(url,init)=>{
    const u=new URL(url),id=u.pathname.split('/')[2];
    assert.equal(u.origin,'https://api.portone.io');
    const payment=approved.get(id);
    if(init.method==='POST'){
      actions.push(id);
      assert.equal(u.pathname,'/payments/'+id+'/cancel');
      const body=JSON.parse(init.body);
      assert.equal(body.currentCancellableAmount,price);assert.equal(body.amount,price);
      assert.equal(body.storeId,env.SOLIO_STARTER_STORE_ID);assert.equal(payment.status,'PAID');
      if(lost)throw Error('lost acknowledgement');
      if(!slow){payment.status='CANCELLED';payment.amount.cancelled=price}
      return Response.json({cancellation:{status:slow?'REQUESTED':'SUCCEEDED'}});
    }
    return payment?Response.json(payment):Response.json({type:'PAYMENT_NOT_FOUND'},{status:404});
  };
  const restart=()=>{routes=createSolioStarterRoutes({...options,fetcher})};
  restart();
  const client=createSolioStarter({userData:dir,chooseFolder:async()=>dir,canon:{snapshot:()=>canon.snapshot(),save:async input=>{
    writes++;const saved=await canon.save(input);if(setupLost)throw Error('dropped save response');return saved;
  }},getAuthState,getAccessToken:async()=>token,openExternal:url=>opened.push(url),now:()=>now()+offset,
    fetcher:async(url,init)=>{
      attempts++;
      if(unstable&&attempts===1)return Response.json({},{status:503});
      assert(!init.body.includes('question'));return call(url,init);
    }});
  return async()=>{
    const stamp=(await canon.snapshot()).sessionStamp;
    let version=0;
    const run=(action,extra={})=>client.run({action,stamp,version,...extra});
    assert.equal((await run('help',{question:'환불'})).intent,'refund');
    assert.equal(attempts,0);
    const offer=await run('state');assert.equal(offer.phase,'offer',JSON.stringify(offer));assert.equal(attempts,unstable?2:1);
    if(mixed){
      const group=index%10;
      const start=clock.at;
      const summary={owner,index,preview:1,paid:0,restored:0,completed:0,refunded:0,pending:0,answers:0,returned:0,used:0};
      for(let repeat=0;repeat<3;repeat++)assert.equal((await run('help',{question:'환불 신청'})).intent,'refund');
      if(group===0)return summary;
      async function buy(reorder,prior){
        const order=await run(reorder?'reorder':'order',{consent:true,termsVersion:'starter-v1',...(reorder?{orderRef:prior}:{})});
        assert.equal(order.phase,'pending',JSON.stringify(order));
        assert.equal(opened.length,1);
        const ticket=new URL(opened.pop()).hash.slice(1);
        const res=await call('https://workspace.synk.im/api/store/solio-starter/checkout',{method:'POST',
          headers:{origin,'content-type':'application/json'},body:JSON.stringify({ticket})});
        const {payment}=await res.json();
        assert.equal(payment.totalAmount,price);
        assert.equal((await run('state')).phase,'pending');
        if(group===1){summary.pending++;return}
        const id=payment.paymentId;
        approved.set(id,{id,status:'PAID',storeId:env.SOLIO_STARTER_STORE_ID,orderName:payment.orderName,
          channel:{type:'TEST',key:env.SOLIO_STARTER_CHANNEL_KEY},transactionId:'tx-'+id,currency:'KRW',
          paidAt:new Date(now()).toISOString(),method:{type:'PaymentMethodCard'},
          amount:{total:price,paid:price,cancelled:0,discount:0,taxFree:0}});
        const paid=await run('state');
        assert.equal(paid.phase,'paid');assert.equal(paid.surveyDay,0);
        summary.paid++;
        return {id,ref:paid.orderRef};
      }
      const first=await buy(false);
      if(!first)return summary;
      const {id,ref:orderRef}=first;
      if(group===2){assert.equal((await run('state')).needsSetup,true);return summary}
      if(group===4){
        restart();assert.equal((await run('state')).needsSetup,true);
        assert.equal((await run('setup',{profile:{price:0}})).ok,false);
      }
      const [segment,industry,product,target]=data[index%data.length];
      const profile={industry,product,target,brand:'가상사업'+index,price:38000+index};
      const setup=await run('setup',{profile});
      assert.equal(setup.needsSetup,false,JSON.stringify(setup));assert.equal(writes,1);
      assert.deepEqual(setup.firstJob,{...profile,price:profile.price.toLocaleString('ko-KR')+'원'});
      summary.completed++;version=1;
      const feedback=async n=>{
        const b={orderRef,day:n,consent:true,reason:n===-1?'price':'none',rating:n===-1?2:4,used:n!==-1};
        assert(!(await run('feedback',{...b,consent:false})).ok);
        if(group===5)return;
        const r=await run('feedback',b);
        assert.equal(r.submitted,true,JSON.stringify(r));summary.answers++;
        if(n!==-1)summary.used++;
        assert.equal((await run('feedback',b)).submitted,true);
        assert.equal((await run('feedback',{...b,rating:1})).code,'RELOAD');
        assert.equal((await run('state')).surveyDay,undefined);
      };
      await feedback(0);
      assert.equal((await run('check',{day:0})).days[0].done,true);
      const work=async cmd=>{const r=await run('work',{payload:JSON.stringify(cmd)});assert(r.work,JSON.stringify(r));return r.work};
      const form={title:'고객 일정 '+index,sourceId:'',deadline:'2027-01-30',price:profile.price,cost:15000,stock:50,qty:10,
        fee:0,extra:0,goal:'전시',plan:'견적 준비',status:'active',docs:[{name:'견적서',done:false}]};
      const board=await work({op:'save',id:'',rev:(await work({op:'list'})).rev,form});
      assert.equal((await run('care',{orderRef})).care.segment,segment);
      if(group===3){
        const passphrase=randomUUID(),out=await work({op:'backup',rev:board.rev,passphrase,repeat:passphrase});
        const fresh=mkdtempSync(join(dir,'replacement-'));
        const aux=createSolioCanon({userData:fresh,getAuthState});
        const other=createSolioStarter({userData:fresh,canon:aux,getAuthState,getAccessToken:async()=>token,
          chooseFile:async()=>join(dir,out.filename),fetcher:call,now});
        const stamp2=(await aux.snapshot()).sessionStamp;
        assert.equal((await other.run({action:'setup',version:0,profile,stamp:stamp2})).needsSetup,false);
        const take=cmd=>other.run({action:'work',version:1,stamp:stamp2,payload:JSON.stringify(cmd)});
        const rev=(await take({op:'list'})).work.rev;
        const inspect=await take({op:'inspect',rev,passphrase});
        assert.equal(inspect.work.count,1);
        const back=await take({op:'import',rev,token:inspect.work.token});
        assert.equal(back.work.items[0].form.title,form.title);summary.restored++;
      }
      if(group>=8){
        clock.at+=day;
        const refund=()=>run('refund',{orderRef,confirm:true});
        const a=await refund(),b=await refund();
        assert.ok(a.refundReceipt);assert.equal(a.refundReceipt,b.refundReceipt);
        assert.deepEqual(actions,[id]);
        if(lost||slow){
          assert.notEqual(a.refundStatus,'confirmed');
          restart();await routes.reconcile();
          const payment=approved.get(id);payment.amount.cancelled=price;payment.status='CANCELLED';
          restart();await routes.reconcile();
        }
        assert.equal((await run('state')).refundStatus,'confirmed');
        assert.equal((await run('state')).firstJob,undefined);
        assert.equal((await run('care',{orderRef})).care,undefined);
        await feedback(-1);
        assert.deepEqual(actions,[id]);summary.refunded++;
        if(group===9){
          const second=await buy(true,orderRef);
          assert.notEqual(second.ref,orderRef);
          assert.equal((await refund()).code,'RELOAD');
          assert.equal((await run('state')).firstJob.brand,profile.brand);
        }
        return summary;
      }
      if(group===6)return summary;
      for(const n of (group===4?[7]:[7,30])){
        clock.at=start+n*day;restart();
        const current=await run('state');
        assert.equal(current.surveyDay,n);
        assert.equal(current.firstJob.brand,profile.brand);
        const prior=await work({op:'list'});
        assert.equal(prior.items[0].form.title,form.title);
        const currentForm={...form,plan:'견적 '+n+'일차'};
        await work({op:'save',id:prior.items[0].id,rev:prior.rev,form:currentForm});
        assert.equal((await run('check',{day:n})).days.find(d=>d.day===n).done,true);
        await feedback(n);summary.returned++;
      }
      return summary;
    }
    assert.equal((await run('order',{consent:true,termsVersion:'starter-v1'})).phase,'pending');
    assert.equal(opened.length,1);
    const ticket=new URL(opened.pop()).hash.slice(1);
    const check=await call('https://workspace.synk.im/api/store/solio-starter/checkout',{method:'POST',
      headers:{origin,'content-type':'application/json'},body:JSON.stringify({ticket})});
    const {payment}=await check.json();
    assert.equal(payment.totalAmount,price);
    const id=payment.paymentId;
    assert.equal((await run('state')).phase,'pending');
    approved.set(id,{id,status:'PAID',storeId:env.SOLIO_STARTER_STORE_ID,orderName:payment.orderName,
      channel:{type:'TEST',key:env.SOLIO_STARTER_CHANNEL_KEY},transactionId:'tx-'+id,currency:'KRW',
      paidAt:new Date(now()).toISOString(),method:{type:'PaymentMethodCard'},
      amount:{total:price,paid:price,cancelled:0,discount:0,taxFree:0}});
    const paid=await run('state'),orderRef=paid.orderRef;
    assert.equal(paid.phase,'paid');assert(paid.needsSetup);
    const [segment,industry,product,target]=data[index%data.length];
    const profile={industry,product,target,brand:'가상사업'+index,price:38000+index};
    const setup=await run('setup',{profile});
    assert.equal(setup.needsSetup,false,JSON.stringify(setup));assert(setup.guide.includes(profile.brand));assert.equal(writes,1);
    version=1;
    const care=async()=>{const r=await run('care',{orderRef});assert(r.care,JSON.stringify(r));return r.care};
    const empty=await care();assert.equal(empty.segment,segment);assert.equal(empty.signal,'new');
    assert.equal(empty.product,product);assert.equal(empty.target,target);
    const work=async cmd=>{const r=await run('work',{payload:JSON.stringify(cmd)});assert(r.work,JSON.stringify(r));return r.work};
    const {rev}=await work({op:'list'});
    const form={title:'일정 '+index,sourceId:'',deadline:'2026-12-30',price:profile.price,cost:18000,stock:140,qty:140,
      fee:2706000,extra:300000,goal:'전시',plan:'가격표',status:'active',docs:[{name:'소개서',done:true},{name:'사진',done:false}]};
    await work({op:'save',id:'',rev,form});
    const days=[0,8,31][index%3];
    offset=days*day;
    const report=await care();
    assert.equal(report.signal,['resume','week','month'][index%3]);assert.equal(report.gap,days);
    assert.deepEqual([report.total,report.recent,report.active,report.prepared,report.remaining],[1,days<30?1:0,1,1,1]);
    offset=0;
    const refund=()=>run('refund',{orderRef,confirm:true});
    const first=await refund();assert(first.refundReceipt,JSON.stringify(first));
    if(index%3===0)assert.equal((await refund()).refundReceipt,first.refundReceipt);
    if(!slow&&!lost)assert.equal(first.termsVersion,'starter-v1');
    if(slow||lost){
      assert.notEqual(first.refundStatus,'confirmed');
      restart();await routes.reconcile();
      assert.equal(store.all('solioStarterOrders').find(r=>r.id===id).phase,'paid');
      if(index%3===0)assert.equal((await refund()).refundReceipt,first.refundReceipt);
      assert.deepEqual(actions,[id]);
      const p=approved.get(id);p.amount.cancelled=price;p.status='CANCELLED';
      restart();await routes.reconcile();
      assert.equal(store.all('solioStarterOrders').find(r=>r.id===id).fullCancellation,true);
    }
    const last=await run('state');
    assert.equal(last.phase,'cancelled');assert.equal(last.refundStatus,'confirmed');
    assert.equal(last.guide,undefined);assert.equal((await run('care',{orderRef})).care,undefined);
    assert.equal((await canon.snapshot()).canon.identity.brandName,profile.brand);
    assert.deepEqual(actions,[id]);
    return {owner,orderRef,receipt:last.refundReceipt,segment,days,unstable,slow,lost,setupLost,duplicate:index%3===0};
  };
}
test('isolated purchases, fulfilment, care and full refunds across independent synthetic accounts',async t=>{
  const root=mkdtempSync(join(tmpdir(),'solio-journey-')),store=new Store(root);
  t.after(()=>{store.close();rmSync(root,{recursive:true,force:true})});
  const count=process.env.SOLIO_CARE_100==='1'?100:10,results=[];
  for(let i=0;i<count;i++)results.push(await fakeClient(store,i,mkdtempSync(join(root,'customer-')))());
  for(const field of ['owner','orderRef','receipt'])assert.equal(new Set(results.map(r=>r[field])).size,count);
  const metrics=Object.fromEntries(['unstable','slow','lost','setupLost','duplicate'].map(k=>[k,results.filter(r=>r[k]).length]));
  const {TEST,LIVE}=fromSnapshot(join(root,'company.sqlite'));
  assert.equal(LIVE.orders,0);assert.equal(TEST.orders,count);assert.equal(TEST.verified,count);
  assert.equal(TEST.refunded,count);assert.equal(TEST.grossKRW,price*count);assert.equal(TEST.refundKRW,price*count);
  assert.equal(TEST.retainedKRW+TEST.unconfirmedKRW+TEST.exceptions+TEST.pending+TEST.openReceipts.length,0);
  const [first]=store.all('solioStarterOrders');
  assert.throws(()=>summarize([first,first]));
  const partial={...first,fullCancellation:false};
  const open=summarize([partial]).TEST;
  assert.deepEqual([open.exceptions,open.refunded,open.unconfirmedKRW,open.retainedKRW],[1,0,price,0]);
  assert.equal(open.openReceipts[0].state,'partial');
  assert(!JSON.stringify(open).includes(first.key));
  console.log({TEST,LIVE,count,industries:new Set(results.map(r=>r.segment)).size,...metrics});
});

import {snapshotForOperator} from '../tools/solio-operator.mjs';
test('mixed journeys, opted-in usage and verified payment totals match read-only operations',async t=>{
  const count=process.env.SOLIO_CARE_1000==='1'?1000:10,unit=count/10;
  const root=mkdtempSync(join(tmpdir(),'starter-outcome-')),store=new Store(root);
  t.after(()=>{store.close();rmSync(root,{recursive:true,force:true,maxRetries:3})});
  const rows=[];
  for(let index=0;index<count;index++){
    try{rows.push(await fakeClient(store,index,mkdtempSync(join(root,'member-')),true)())}
    catch(e){console.error('case',index);throw e}
    if((index+1)%100===0)console.log('completed',index+1);
  }
  assert.equal(new Set(rows.map(r=>r.owner)).size,count);
  const counts=Object.fromEntries(['preview','paid','restored','completed','refunded','pending','answers','returned','used'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]));
  const at=Date.parse('2027-01-15T00:30:00Z');
  const {TEST,LIVE}=snapshotForOperator(join(root,'company.sqlite'),()=>at);
  assert.equal(LIVE.orders,0);assert.equal(TEST.verified,9*unit);
  assert.equal(TEST.orders,10*unit);assert.equal(TEST.pending,unit);
  assert.equal(TEST.refunded,2*unit);assert.equal(TEST.retainedKRW,price*7*unit);
  assert.equal(TEST.scores,counts.answers);assert.equal(TEST.low,2*unit);
  assert.equal(TEST.windows.reduce((s,w)=>s+w.used,0),counts.used);
  assert.deepEqual(TEST.windows.map(w=>w.answers),[6,3,2,2].map(n=>n*unit));
  assert.deepEqual(TEST.windows.map(w=>w.checks),[7,4,3,0].map(n=>n*unit));
  assert.equal(TEST.exceptions+TEST.unconfirmedKRW+TEST.openReceipts,0);
  assert.equal(counts.restored,unit);assert.equal(counts.completed,unit*7);
  assert.equal(TEST.refundReasons.price,unit*2);
  assert.equal(TEST.verified,counts.paid);
  assert.equal(TEST.refunded,counts.refunded);
  const expired=snapshotForOperator(join(root,'company.sqlite'),()=>at+100*day);
  assert.equal(expired.TEST.scores,0);
  assert.equal(expired.TEST.windows.reduce((s,w)=>s+w.eligible,0),0);
  console.log('aggregate',JSON.stringify({counts,TEST,LIVE}));
});
