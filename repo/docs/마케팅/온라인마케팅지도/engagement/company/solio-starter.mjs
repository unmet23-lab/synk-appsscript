// Separate from the book store. A browser ticket can open a payment window only.
// The native bearer and a fresh server-side payment lookup are the fulfillment boundary.
import { createHash, randomBytes } from 'node:crypto';
import {refundPolicy,canSubmit,requestFullCancellation,makeReconciler,refundStatus} from './solio-refunds.mjs';
import { verifyPortoneWebhook } from './book-store.mjs';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';

const APP = '/api/native/solio/starter/';
const SITE = '/api/store/solio-starter/';
const ROW = 'solioStarterOrders', INDEX = 'solioStarterPayments';
const ARCHIVE='solioStarterHistory';
const orderRef=row=>hash('solio/order/'+row.key+'/'+row.id);
const TITLE = '솔리오 AI 업무 환경 세팅';
const PRICE = 490000, TERMS = 'starter-v1', TTL = 15 * 60000;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const PAYMENT = /^solio_[0-9a-f]{32}$/;
const hash = text => createHash('sha256').update(text).digest('hex');
const dayOf = (stamp,days=0) => new Date(stamp+32400000+days*86400000).toISOString().slice(0,10);
const hex = n => randomBytes(n).toString('hex');

// Survey time comes from the verified original order, never from the device.
const SURVEYS='solioStarterFeedback';
const life=90*86400000;
const reasons=['none','price','setup','fit','error','support','other'];
function openDay(row,at){
  if(!Number.isSafeInteger(row?.paidAt)||row.paidAt<=0||!Number.isSafeInteger(at)||
    at<row.paidAt||at>=row.paidAt+life||!row.tx||row.conflict||row.otherStores||row.review||row.reviewChannel)return null;
  if(row.refund&&['paid','cancelled'].includes(row.phase))return -1;
  if(row.phase!=='paid')return null;
  return [30,7,0].find(day=>dayOf(at)>=dayOf(row.paidAt,day))??null;
}
function surveyFields(body){
  need(body.consent===true,400,'CONSENT');
  need([-1,0,7,30].includes(body.day)&&Number.isInteger(body.rating)&&body.rating>=1&&body.rating<=5&&
    reasons.includes(body.reason)&&typeof body.used==='boolean'&&typeof body.orderRef==='string',400);
}
export function expireStarterFeedback(store,at){
  if(!Number.isSafeInteger(at)||at<=0)return;
  return store.removeWhere(SURVEYS,"json_type(body,'$.expiresAt')='integer' AND json_extract(body,'$.expiresAt')<=?",at);
}

class StarterError extends Error {
  constructor(status,code) { super(code); this.status=status; }
}
function need(condition,status=400,code='INVALID_INPUT') {
  if (!condition) throw new StarterError(status,code);
}
function exact(obj,keys) {
  need(obj && Object.getPrototypeOf(obj)===Object.prototype && Object.keys(obj).length===keys.length &&
    keys.every(k=>Object.hasOwn(obj,k)));
}
function config(env) {
  const read = k => typeof env['SOLIO_STARTER_'+k]==='string'?env['SOLIO_STARTER_'+k].trim():'';
  const mode=read('MODE'), test=mode==='TEST';
  const testUser=read('TEST_ACCOUNT').toLowerCase();
  const termsUrl=read('TERMS_URL');
  const validTerms=/^https:\/\/synk\.im\/shift\/solio\/[a-z0-9-]+\/?$/.test(termsUrl);
  const session=prefix=>{
    const value=k=>read(prefix+k);
    const storeId=value('STORE_ID'),channelKey=value('CHANNEL_KEY');
    const secret=value('API_SECRET'),webhook=value('WEBHOOK_SECRET');
    if (!/^store-[a-zA-Z0-9_-]{8,120}$/.test(storeId) || !/^channel-key-[a-zA-Z0-9_-]{8,120}$/.test(channelKey) ||
        !secret || !webhook || value('CHANNEL_TYPE')!==mode) return null;
    return {storeId,channelKey,secret,webhook,tag:hash(JSON.stringify([mode,storeId,channelKey]))};
  };
  const current=session(''),previous=session('PREVIOUS_');
  const enabled=!!current && read('SELL')==='1' && (test ? UUID.test(testUser) :
    mode==='LIVE' && read('LIVE_APPROVED')==='490000-KRW-starter-v1' && validTerms);
  const historicalPrefixes=Object.keys(env).map(k=>/^SOLIO_STARTER_(PREVIOUS[1-9][0-9]*_)STORE_ID$/.exec(k)?.[1]).filter(Boolean);
  const history=[previous,...historicalPrefixes.map(session)].filter(Boolean);
  const settled=new Set(read('SETTLED_STORES').split(',').map(k=>k.trim()).filter(Boolean));
  const retired=new Set(history.filter(c=>c.tag!==current?.tag&&
    read('PREVIOUS_RETIRED').split(',').map(k=>k.trim()).includes(c.channelKey)).map(c=>c.tag));
  return {mode,test,current,history,retired,settled,enabled,testUser,termsUrl:validTerms?termsUrl:null};
}

async function readBody(req,limit) {
  need(/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''),415);
  const parts=[];let size=0;
  for await (const part of req.iterator({destroyOnReturn:false})) {
    size+=part.length;
    if(size>limit){ req.resume();throw new StarterError(413,'TOO_LARGE'); }
    parts.push(part);
  }
  return Buffer.concat(parts);
}
function decode(raw) {
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)); }
  catch { throw new StarterError(400,'INVALID_INPUT'); }
}

export function createSolioStarterRoutes({store,identity,send,env=process.env,fetcher=globalThis.fetch,
  clientAddress=createClientAddress(),now=Date.now,stopping=()=>false}) {
  const cfg=config(env);
  const policy=refundPolicy(env,cfg,TERMS);
  const attempts=createAttemptLimiter({limit:100,windowMs:60000,maxEntries:3000,now});
  const orders=createAttemptLimiter({limit:10,windowMs:60000,maxEntries:3000,now});
  const owners=new Map();
  const read=key=>store.get(ROW,key);
  const index=id=>store.get(INDEX,id)?.key;
  const validMode=cfg.mode==='LIVE'||cfg.test;
  function channel(row){
    const ch=[cfg.current,...cfg.history].find(c=>c&&c.tag===row.channel);
    need(validMode&&row.mode===cfg.mode&&ch,503,'CHANNEL_UNAVAILABLE');
    return ch;
  }
  function serial(key,work){
    const prior=owners.get(key);
    need(!prior||prior.n<8,429,'RATE_LIMITED');
    const queue=prior||{n:0,last:Promise.resolve()};
    queue.n++;owners.set(key,queue);
    const job=queue.last.then(()=>{need(!stopping(),503,'UNAVAILABLE');return work()});
    const end=()=>{if(--queue.n===0)owners.delete(key)};
    queue.last=job.then(end,end);
    return job;
  }
  // Re-read inside the synchronous store transaction, never hold it across the gateway.
  function update(row,patch){
    return store.transaction(()=>{
      const cur=read(row.key);
      need(cur?.id===row.id && cur.rev===row.rev && cur.channel===row.channel,409,'RELOAD');
      const next={...cur,...patch,rev:cur.rev+1};
      store.put(ROW,row.key,next);
      return next;
    });
  }
  function init(key,replace=null) {
    return store.transaction(()=>{
      const old=read(key);
      if(replace){
        need(old?.id===replace.id&&old.rev===replace.rev&&old.phase==='cancelled'&&
          !store.get(ARCHIVE,old.id),409,'RELOAD');
        store.put(ARCHIVE,old.id,{...old,digest:null,expires:0,archivedAt:now()});
      }else if(old)return old;
      const id='solio_'+hex(16);
      need(!index(id),409,'RELOAD');
      const row={id,key,rev:1,mode:cfg.mode,channel:cfg.current.tag,amount:PRICE,currency:'KRW',
        terms:TERMS,consented:now(),issued:false,phase:'pending',checks:[],
        ...(policy&&now()>=policy.start?{refundPolicy:policy.tag}:{})};
      store.put(INDEX,id,{key});store.put(ROW,key,row);
      return row;
    });
  }
  async function lookup(row,ch,formerStore=false,proof=null) {
    let r,p;
    try {
      const url='https://api.portone.io/payments/'+encodeURIComponent(row.id)+'?storeId='+encodeURIComponent(ch.storeId);
      r=await fetcher(url,{headers:{Authorization:'PortOne '+ch.secret},method:'GET',signal:AbortSignal.timeout(10000),redirect:'error'});
      p=await r.json();
    } catch {throw new StarterError(503,'GATEWAY_PENDING')}
    if(r.status===404&&p?.type==='PAYMENT_NOT_FOUND'&&!row.paidAt)return {phase:'pending',absent:true};
    need(r.status===200,503,'GATEWAY_PENDING');
    need(p?.id===row.id&&p.storeId===ch.storeId&&
      p.currency==='KRW'&&p.amount?.total===PRICE&&row.amount===PRICE&&row.currency==='KRW'&&p.orderName===TITLE,
      409,'PAYMENT_MISMATCH');
    // A READY/FAILED attempt may not yet have a selected payment channel.
    // Permit only the original unfulfilled attempt to retry the exact same ID
    // on this active channel. Never use this branch to grant, move or cancel.
    if(p.channel==null&&!row.paidAt&&!row.tx&&!row.prior&&!row.conflict&&!row.review&&!row.blockRetry&&
      !row.otherStores&&row.channel===cfg.current?.tag&&ch.tag===row.channel&&p.amount.cancelled===0&&
      (p.status==='READY'||p.status==='FAILED'))return {phase:p.status==='FAILED'?'failed':'pending'};
    need(p.channel?.type===row.mode&&typeof p.channel.key==='string',409,'PAYMENT_MISMATCH');
    const receipt=typeof p.transactionId==='string'&&p.transactionId.length>0&&p.transactionId.length<=200?hash(p.transactionId):null;
    let formerTag=null;
    if(p.channel.key!==ch.channelKey){
      // Reusing paymentId within one store may still report the prior attempt.
      const prior=hash(JSON.stringify([row.mode,ch.storeId,p.channel.key]));
      need(row.prior?.includes(prior),409,'PAYMENT_MISMATCH');
      if(p.status==='CANCELLED'||p.status==='PARTIAL_CANCELLED'||p.amount.cancelled>0)
        return {phase:'cancelled',priorChannel:prior,receipt};
      // The old store's webhook secret may serve more than one of its retired
      // channels. Validate a late payment below, never grant it to the current store.
      if(formerStore&&p.status==='PAID')formerTag=prior;
      else if(!['READY','FAILED'].includes(p.status)||row.paidAt)
        return {phase:'hold',priorChannel:prior,receipt};
    }
    if(p.status==='CANCELLED'||p.status==='PARTIAL_CANCELLED'||p.amount.cancelled>0){
      need(!row.tx||receipt===row.tx,409,'PAYMENT_MISMATCH');
      return {phase:'cancelled',receipt,fullCancellation:p.status==='CANCELLED'&&p.amount.cancelled===PRICE&&!!receipt};
    }
    if(p.status==='PAID'){
      const paidAt=Date.parse(p.paidAt);
      need(Number.isFinite(paidAt)&&paidAt>0&&p.amount.cancelled===0&&p.amount.paid===PRICE&&
        typeof p.transactionId==='string'&&p.transactionId.length>0&&p.transactionId.length<=200&&
        (!row.tx||row.tx===hash(p.transactionId)),409,'PAYMENT_MISMATCH');
      if(formerTag)return {phase:'paid',priorChannel:formerTag,receipt};
      if(proof)Object.assign(proof,{paidAt,tx:receipt,card:p.method?.type==='PaymentMethodCard'&&
        (p.cancellations===undefined||Array.isArray(p.cancellations)&&p.cancellations.length===0)&&
        p.amount.discount===0&&p.amount.taxFree===0});
      return {phase:'paid',paidAt:row.paidAt||paidAt,tx:hash(p.transactionId)};
    }
    // The provider can report amount.paid equal to the requested amount while still READY.
    // Only PAID, with a verified receipt above, can deliver materials.
    if(!row.paidAt&&['READY','FAILED'].includes(p.status))return {phase:p.status==='FAILED'?'failed':'pending'};
    return {phase:'hold'};
  }
  // A conflict prevents checkout and fulfillment, never the receipt lookup that closes it.
  function reconcilePrior(row,tag,result){
    const {phase}=result;
    const receipt=result.receipt||result.tx||null;
    if(row.phase==='cancelled')return row;
    const previous=row.conflict;
    if(previous?.tag===tag&&previous.receipt&&phase==='cancelled')
      need(previous.receipt===receipt,409,'PAYMENT_MISMATCH');
    const conflict={tag,receipt:receipt||(previous?.tag===tag?previous.receipt:null),state:phase==='cancelled'?'cancelled':'hold'};
    if(row.paidAt){
      if(previous?.tag===tag&&previous.state==='cancelled')return row;
      return update(row,{conflict});
    }
    if(phase==='cancelled'&&(!row.reviewChannel||tag===row.reviewChannel))
      return update(row,{phase:'cancelled',review:false,conflict,digest:null,expires:0});
    if(row.review)return row;
    return update(row,{review:true,conflict,reviewChannel:tag,phase:'hold',digest:null,expires:0});
  }
  // Different stores can each have a receipt with this paymentId. Retired-store
  // notifications can freeze retries but never close or replace the active receipt.
  function recordOtherStore(row,tag,result){
    const old=row.otherStores?.[tag];
    if(old?.state==='cancelled')return row;
    const receipt=result.receipt||result.tx;
    need(receipt&&(!old?.receipt||old.receipt===receipt),409,'PAYMENT_MISMATCH');
    const state=result.phase;
    if(old?.state===state)return row;
    const otherStores={...row.otherStores,[tag]:{state,receipt}};
    if(row.paidAt||row.phase==='cancelled')return update(row,{otherStores});
    return update(row,{otherStores,phase:'hold',digest:null,expires:0,blockRetry:true});
  }
  function simpleCancellation(row){
    return row.channel===cfg.current?.tag && !row.prior && !row.review && !row.reviewChannel &&
      !row.conflict && !row.otherStores && !row.blockRetry && !!(row.tx||row.receipt);
  }
  // A partial cancellation may later settle in full. Never reactivate a cancelled
  // order or reuse its id, even when the provider temporarily reports another state.
  async function verifyCancelled(row){
    const proof=await lookup(row,channel(row));
    need(!stopping(),503,'UNAVAILABLE');
    return proof.fullCancellation===true&&proof.receipt===(row.tx||row.receipt);
  }
  async function sync(row,source='app',proof=null){
    if(row.phase==='cancelled'){
      // The original channel can now be historical. Reading its own receipt
      // grants neither a fresh order nor permission to send another refund.
      const knownReceipt=!!row.receipt&&(!row.tx||row.receipt===row.tx)&&!row.conflict&&!row.otherStores;
      if((source==='app'||source==='webhook')&&!row.fullCancellation&&(knownReceipt||simpleCancellation(row))){
        try{if(await verifyCancelled(row))return update(row,{fullCancellation:true})}
        catch(err){if(source==='webhook')throw err}
      }
      return row;
    }
    const ch=channel(row);
    const next=await lookup(row,ch,false,proof);
    need(!stopping(),503,'UNAVAILABLE');
    if(next.priorChannel)return reconcilePrior(row,next.priorChannel,next);
    if(row.review&&!['paid','cancelled'].includes(next.phase))return row;
    if(source==='paid-event' && !['paid','cancelled'].includes(next.phase))
      throw new StarterError(503,'GATEWAY_PENDING');
    if(row.blockRetry&&!['paid','cancelled'].includes(next.phase))return row;
    if(next.phase==='paid'||next.phase==='cancelled')Object.assign(next,{review:false,reviewChannel:null,blockRetry:false});
    if(row.phase===next.phase&&!!row.absent===!!next.absent)return row;
    next.absent=!!next.absent;
    if(!['pending','failed'].includes(next.phase))Object.assign(next,{digest:null,expires:0});
    return update(row,next);
  }
  function canMove(row){
    return cfg.enabled && cfg.retired.has(row.channel) && !row.paidAt &&
      (cfg.current.storeId===channel(row).storeId||cfg.settled.has(channel(row).storeId)) &&
      (!row.issued || Number.isSafeInteger(row.lastIssued)&&now()-row.lastIssued>=TTL);
  }
  function invitation(row){
    const day=openDay(row,now());
    if(day===null)return {};
    try{
      // Only the current authenticated order's completed rounds may leave
      // the server. Do not include answers, rating, reason or timestamps.
      const ref=orderRef(row);
      const surveyAnswered=(day===-1?[-1]:[0,7,30].filter(n=>n<=day)).filter(n=>{
        const answer=store.get(SURVEYS,ref+'/'+n);
        return answer&&answer.orderRef===ref&&answer.day===n&&answer.mode===row.mode&&
          answer.consentVersion===1&&answer.expiresAt===row.paidAt+life;
      });
      return {...(surveyAnswered.length?{surveyAnswered}:{}),...(surveyAnswered.includes(day)?{}:{surveyDay:day})};
    }catch{return {}} // A missing optional invitation must not interrupt an order.
  }
  function feedback(key,body){
    surveyFields(body);
    return store.transaction(()=>{
      const row=read(key),at=now();
      need(row&&row.mode===cfg.mode&&orderRef(row)===body.orderRef,409,'RELOAD');
      const day=openDay(row,at);
      need(day!==null,409,'EXPIRED');
      need(day===body.day,409,'RELOAD');
      const {rating,reason,used}=body;
      const id=body.orderRef+'/'+day,prior=store.get(SURVEYS,id);
      if(prior){
        need(prior.rating===rating&&prior.reason===reason&&prior.used===used,409,'RELOAD');
      }else{
        store.put(SURVEYS,id,{mode:row.mode,orderRef:body.orderRef,day,rating,reason,used,
          consentVersion:1,at,expiresAt:row.paidAt+life});
      }
      return {ok:true,submitted:true,orderRef:body.orderRef,day};
    });
  }
  function view(row){
    const paid=row?.phase==='paid';
    const phase=!row?(cfg.enabled?'offer':'closed'):
      ['pending','failed'].includes(row.phase)&&(!cfg.enabled||
      (cfg.retired.has(row.channel)&&(row.issued||row.prior)&&!canMove(row)))?'hold':row.phase;
    return {ok:true,phase,test:cfg.test,price:PRICE,termsVersion:TERMS,termsUrl:cfg.termsUrl,
      ...(row&&['paid','cancelled','hold'].includes(phase)?{orderRef:orderRef(row),...invitation(row),
        canReorder:cfg.enabled&&phase==='cancelled'&&simpleCancellation(row)&&row.fullCancellation===true,
        ...(row.refund?{refundReceipt:row.refund.number,requestedAt:row.refund.at,refundStatus:refundStatus(row,now())}:{})}:{}),
      days:paid?[0,7,30].map(day=>({day,date:dayOf(row.paidAt,day),due:dayOf(now())>=dayOf(row.paidAt,day),done:row.checks.includes(day)})):[]};
  }
  async function native(req,action) {
    const body=decode(await readBody(req,2048));
    exact(body,action==='feedback'?['account','orderRef','day','rating','reason','used','consent']:action==='refund'?['account','orderRef','confirm']:action==='reorder'?['account','orderRef','consent','termsVersion']:action==='order'?['account','consent','termsVersion']:action==='check'?['account','day']:['account']);
    let owner;
    try {owner=await identity(req)}
    catch(e){throw new StarterError([401,403].includes(e.status)?e.status:503,'LOGIN')}
    need(typeof owner==='string'&&UUID.test(owner)&&body.account===owner.toLowerCase(),403,'ACCOUNT_CHANGED');
    const user=owner.toLowerCase();
    if(!validMode||(cfg.test&&user!==cfg.testUser)){
      need(action==='state',403,'CLOSED');
      return {ok:true,phase:'closed',test:false,days:[],price:PRICE};
    }
    const key=hash('starter/'+cfg.mode+'/'+user);
    if(action==='refund')need(body.confirm===true,400,'CONSENT');
    if(action==='order'||action==='reorder'){
      need(cfg.enabled,403,'CLOSED');
      need(body.consent===true&&body.termsVersion===TERMS,400,'CONSENT');
      orders.reserve(key);
    }
    return serial(key,async()=>{
      if(action==='feedback')return feedback(key,body);
      let row=read(key);
      if(action==='refund'||action==='reorder')need(row&&body.orderRef===orderRef(row),409,'RELOAD');
      // No checkout payload issued yet: there cannot be a transaction from that window.
      const unopened=row?.issued===false && row.phase==='pending' && !row.paidAt && !row.prior;
      const move=unopened && row.channel!==cfg.current?.tag && cfg.enabled;
      const proof=action==='refund'?{}:null;
      if(row&&!move)row=await sync(row,'app',proof);
      if(action==='refund'){
        if(row.refund)return view(row);
        need(row.phase==='paid',409,'NOT_PAID');
        const at=now();
        const claimed=canSubmit(row,proof,policy,cfg,TERMS,at);
        // A successful compare-and-swap is the only path that may send money.
        row=update(row,{refund:{number:hex(12),at,claimed}});
        if(!claimed||stopping())return view(row);
        let result='unreachable';
        try{result=await requestFullCancellation(row,channel(row),fetcher)}
        catch{/* Possibly accepted. The durable claim prevents a second POST. */}
        const current=read(key);
        need(current?.id===row.id&&current.refund?.number===row.refund.number,409,'RELOAD');
        row=current;
        if(result!=='processing'&&row.phase==='paid')
          row=update(row,{refund:{...row.refund,reason:result,review:result!=='unreachable'}});
        if(!stopping()){
          try{row=await sync(row)}
          catch{/* State/periodic reads reconcile an interrupted response. */}
        }
        return view(row);
      }
      if(action==='order'||action==='reorder'){
        if(action==='reorder'){
          need(row.phase==='cancelled'&&simpleCancellation(row)&&row.fullCancellation&&await verifyCancelled(row),409,'RELOAD');
          row=init(key,row);
        }else if(!row)row=init(key);
        if(!['pending','failed'].includes(row.phase))return view(row);
        let migration={};
        if(move)migration={channel:cfg.current.tag,absent:false};
        else if(cfg.retired.has(row.channel)){
          if(!canMove(row))return view(row);
          row=await sync(row);
          if(!['pending','failed'].includes(row.phase))return view(row);
          migration={channel:cfg.current.tag,issued:false,prior:[...new Set([...(row.prior||[]),row.channel])],absent:false};
        }
        const ticket=row.id+'.'+hex(32);
        row=update(row,{...migration,digest:hash(ticket),expires:now()+TTL,terms:TERMS,consented:now()});
        return {...view(row),ticket};
      }
      if(action==='check'){
        need(row?.phase==='paid',403,'NOT_PAID');
        need(view(row).days.some(d=>d.day===body.day&&d.due),409,'NOT_DUE');
        if(!row.checks.includes(body.day))row=update(row,{checks:[...row.checks,body.day]});
      }
      return view(row);
    });
  }
  async function checkout(req) {
    const input=decode(await readBody(req,1024));exact(input,['ticket']);
    const {ticket}=input;
    need(cfg.enabled && typeof ticket==='string' && /^solio_[0-9a-f]{32}\.[0-9a-f]{64}$/.test(ticket),403,'EXPIRED');
    const id=ticket.split('.')[0],key=index(id);
    if(cfg.test)need(key===hash('starter/TEST/'+cfg.testUser),403,'EXPIRED');
    need(key,403,'EXPIRED');
    return serial(key,async()=>{
      const current=read(key);
      const valid=r=>r?.id===id&&r.terms===TERMS&&r.mode===cfg.mode&&r.digest===hash(ticket)&&r.expires>now()&&['pending','failed'].includes(r.phase);
      need(valid(current),403,'EXPIRED');
      need(!cfg.retired.has(current.channel),409,'CHANNEL_UNAVAILABLE');
      const row=await sync(current);
      need(valid(row),403,'EXPIRED');
      const ch=channel(row);
      const lastIssued=now(),remainingMs=row.expires-lastIssued;
      need(remainingMs>0&&remainingMs<=TTL,403,'EXPIRED');
      update(row,{issued:true,lastIssued});
      return {ok:true,test:cfg.test,remainingMs,payment:{storeId:ch.storeId,channelKey:ch.channelKey,paymentId:id,
        orderName:TITLE,totalAmount:PRICE,currency:'KRW',payMethod:'CARD'}};
    });
  }
  async function webhook(req) {
    const raw=await readBody(req,65536);
    const signed=c=>!!c&&verifyPortoneWebhook(raw,req.headers,c.webhook,{now:now()});
    need([cfg.current,...cfg.history].some(signed),401,'INVALID_SIGNATURE');
    const input=decode(raw), id=input?.data?.paymentId;
    if(typeof id!=='string'||!PAYMENT.test(id))return {ok:true};
    const key=index(id);
    if(!key)return {ok:true};
    return serial(key,async()=>{
      const row=read(key);
      if(row?.id!==id){
        const archive=store.get(ARCHIVE,id);
        need(archive?.id===id&&archive.key===key&&archive.phase==='cancelled'&&
          archive.fullCancellation===true&&signed(channel(archive)),401,'INVALID_SIGNATURE');
        return {ok:true};
      }
      const current=channel(row);
      // A payment notice from a previously settled store must not grant this order.
      const previous=cfg.history.filter(c=>row.prior?.includes(c.tag)&&signed(c));
      const former=previous.find(c=>c.storeId!==current.storeId&&input.data?.storeId===c.storeId);
      if(former){
        const cancel=['Transaction.Cancelled','Transaction.PartialCancelled'].includes(input.type);
        if(input.type==='Transaction.Paid'||cancel){
          const prior=await lookup({...row,paidAt:null,tx:null},former,true);
          need(!stopping(),503,'UNAVAILABLE');
          need(prior.phase==='cancelled'||(!cancel&&prior.phase==='paid'),503,'GATEWAY_PENDING');
          recordOtherStore(row,prior.priorChannel||former.tag,prior);
        }
        return {ok:true};
      }
      need(input.data?.storeId==null||input.data.storeId===current.storeId,409,'PAYMENT_MISMATCH');
      need(signed(current)||previous.some(c=>c.storeId===current.storeId),401,'INVALID_SIGNATURE');
      // CancelPending acknowledges initiation only. Wait for completion or
      // the next verified single-payment lookup before changing the entitlement.
      if(input.type==='Transaction.CancelPending')return {ok:true};
      const next=await sync(row,input.type==='Transaction.Paid'?'paid-event':'webhook');
      if(input.type==='Transaction.Cancelled'&&(row.refund||row.phase==='cancelled'&&row.receipt)&&
         !next.fullCancellation)throw new StarterError(503,'GATEWAY_PENDING');
      if(['Transaction.Cancelled','Transaction.PartialCancelled'].includes(input.type)&&next.phase!=='cancelled')throw new StarterError(503,'GATEWAY_PENDING');
      return {ok:true};
    });
  }
  async function route(req,res,url) {
    const path=url.pathname;
    if(!path.startsWith(APP)&&!path.startsWith(SITE))return false;
    const browser=path===SITE+'checkout',hook=path===SITE+'webhook',action=path.slice(APP.length);
    res.setHeader('Cache-Control','no-store');
    try {
      need(!url.search,400);
      if(browser){
        const origin=req.headers.origin;
        need(origin==='https://synk.im'||origin==='https://www.synk.im',403,'ORIGIN');
        res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
        res.setHeader('Access-Control-Allow-Headers','Content-Type');
        res.setHeader('Access-Control-Allow-Methods','POST');
        if(req.method==='OPTIONS'){send(res,204,null);return true}
      }
      need(req.method==='POST',405,'METHOD');
      need(!stopping(),503,'UNAVAILABLE');
      attempts.reserve(clientAddress(req));
      need(browser||hook||path.startsWith(APP)&&['state','order','check','refund','reorder','feedback'].includes(action),404,'NOT_FOUND');
      const out=browser?await checkout(req):hook?await webhook(req):await native(req,action);
      send(res,200,out);
    } catch(e){
      if(!req.readableEnded)req.resume();
      if(!res.headersSent&&!res.destroyed){
        const [status,code]=e instanceof StarterError?[e.status,e.message]:e.status===429?[429,'RATE_LIMITED']:[503,'UNAVAILABLE'];
        if(code==='PAYMENT_MISMATCH'||code==='UNAVAILABLE'||code==='CHANNEL_UNAVAILABLE')
          console.warn('[solio-starter]',status,code);
        send(res,status,{ok:false,code});
      }
    }
    return true;
  }
  // Without a merchant no survey can be submitted. Only previously stored
  // feedback needs maintenance when the channel has since been turned off.
  if(!validMode&&store.count(SURVEYS)===0)return route;
  const reconcile=validMode&&makeReconciler({store,kind:ROW,mode:cfg.mode,serial,read,sync,stopping,now});
  let purgeAt=0;
  route.reconcile=async()=>{
    if(stopping())return;
    const at=now();
    if(at>=purgeAt){
      try{expireStarterFeedback(store,at);purgeAt=at+3600000}
      catch{console.warn('[solio-starter] feedback expiry deferred')}
    }
    if(reconcile)return reconcile();
  };
  return route;
}