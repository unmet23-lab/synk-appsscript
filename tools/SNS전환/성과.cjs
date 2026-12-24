'use strict';
const {createHash,privateDecrypt}=require('node:crypto');
const {시각읽기}=require('../사이트방문/방문셈.js');
const {ads}=require('./관측.cjs');
const day=86400000;
const date=t=>new Date(t+9*3600000).toISOString().slice(0,10);
const proof=o=>createHash('sha256').update('book-v1\n'+o.orderId+'\n'+o.createdAt).digest('hex');
const fields=['visits','signup','prereg','received','inquiries','consultations','pendingConsult','orders','reserved','ledgerPaid','payments','refunds','unverifiedPaid'];
const empty=()=>({...Object.fromEntries(fields.map(k=>[k,0])),revenue:{},ledgerRevenue:{}});
function sum(parts){
 const total=empty();
 for(const part of parts.filter(Boolean)){
   for(const key of fields)total[key]+=part[key];
   for(const field of ['ledgerRevenue','revenue'])for(const [c,v] of Object.entries(part[field]))total[field][c]=(total[field][c]||0)+v;
 }
 return total;
}
function aggregate({start,end,tags,placements,raw,items,orders,groups,privateKey}){
 if(!(start<end))throw Error('측정 기간 없음');
 const rows=placements.map(p=>{
  const row={key:p.key,group:groups[p.key]};
  for(const slot of ['profile','video']){
   const t=p[slot+'Start'];
   row[slot]=Number.isFinite(t)&&t<end&&Number.isInteger(p[slot])?{...empty(),since:Math.max(start,t),visits:p[slot]}:null;
  }
  return row;
 });
 const byKey=new Map(rows.map(x=>[x.key,x]));
 const excluded={conflicts:0,unassigned:0,unmatchedOrders:0,unknownForms:0,unknownPayments:0,ads:{}};
 function route(tag,t){
  const [key,slot]=tags.get(tag)||[];
  const target=byKey.get(key)?.[slot];
  if(target&&t>=target.since&&t<end)return target;
  excluded.unassigned++;
 }
 // 한 증거가 서로 다른 경로를 주장하면 어느 쪽에도 배분하지 않는다.
 const evidence=new Map();
 for(const r of raw){
  if(String(r.빼기||'').trim())continue;
  let x;try{x=JSON.parse(r.기록)}catch{continue}
  if(x?.판!=='sns-v1'||!['order','signup'].includes(x.종류)||!tags.has(x.경로)||
     typeof x.증거!=='string'||Object.keys(x).length!==4)continue;
  const t=시각읽기(r.타임스탬프,540);
  if(!(t>=start&&t<end))continue;
  if(x.종류==='order'){
    try{
      if(x.증거.length!==344)throw Error();
      const [digest,tag]=privateDecrypt({key:privateKey,oaepHash:'sha256'},Buffer.from(x.증거,'base64')).toString().split('|');
      if(tag!==x.경로)throw Error();
      x.증거=digest;
    }catch{excluded.unmatchedOrders++;continue}
  }
  if(!/^[0-9a-f]{64}$/.test(x.증거))continue;
  const id=x.종류+x.증거;
  if(!evidence.has(id))evidence.set(id,{tag:x.경로,t});
  else if(evidence.get(id)&&evidence.get(id).tag!==x.경로){evidence.set(id,null);excluded.conflicts++}
 }
 for(const [id,x] of evidence)if(x&&id.startsWith('signup')){
  const v=route(x.tag,x.t);if(v)v.signup++;
 }
 const seen=new Set();
 for(const r of items){
  const t=Date.parse(r.submittedAt||r.createdAt),id=r.responseId||r.id;
  if(!id||seen.has(id)||!(t>=start&&t<end)||r.deletedAt||r.classification?.isTest||
     ['privacy','test'].includes(r.classification?.category)||r.registration?.resubmitted||
     ['privacy','other'].includes(r.salesPurpose?.decision)||['withdrawn','deleted','duplicate','spam'].includes(r.status))continue;
  seen.add(id);
  const msg=String(r.message||''),pattern=/\[SYNK SNS ([a-z0-9-]{1,40})\]/g;
  const all=new Set([...msg.matchAll(pattern)].map(m=>m[1]));
  const reg=r.registration;
  if(reg?.source&&tags.has(reg.source))all.add(reg.source);
  if(!reg&&!msg.replace(pattern,'').trim())continue;
  // 광고로 온 문의는 어느 계정의 실적도 아니다. 광고 이름별로만 세고 편성에는 넣지 않는다.
  const ad=ads.find(x=>all.has(x)||reg?.source===x);
  if(ad){excluded.ads[ad]=(excluded.ads[ad]||0)+1;continue}
  if(all.size>1){excluded.conflicts++;continue}
  if(!all.size){excluded.unknownForms++;continue}
  const v=route([...all][0],t);if(!v)continue;
  if(reg){v.prereg++;if(!reg.hasNote)continue}
  v.received++;
  if(!r.salesOutcome)continue;
  v.inquiries++;
  const actual=r.salesOutcome.consultation;
  if(/^\d{4}-\d\d-\d\d$/.test(actual)&&actual>=date(t)&&actual<=date(end-1))v.consultations++;
  else if(actual!==false)v.pendingConsult++;
 }
 const used=new Set();
 for(const o of orders){
  const created=Date.parse(o.createdAt),paid=Date.parse(o.paidAt);
  if(!(created>=start&&created<end)||!o.orderId||used.has(o.orderId)||/test|sandbox|^qa$|^self$/i.test(o.source||''))continue;
  used.add(o.orderId);
  const id='order'+proof(o),x=evidence.get(id);
  if(!x||Math.abs(x.t-created)>600000){if(o.status==='PAID')excluded.unknownPayments++;continue}
  evidence.delete(id);
  const v=route(x.tag,created);if(!v)continue;
  v.orders++;
  if(o.status==='RESERVED')v.reserved++;
  if(o.refundedAt||o.status==='REFUNDED'){v.refunds++;continue}
  if(o.status!=='PAID')continue;
  if(!(paid>=created&&paid<end)||o.refundingAt||o.pgCancelledAt||o.pgMismatch||o.pgConflicts?.length||
     !Number.isSafeInteger(o.amount)||o.amount<=0||!['KRW','USD','MNT'].includes(o.currency)||
     o.settledCurrency!==o.currency||o.settledAmount!==o.amount||
     !(o.pgProvider==='manual'||(o.mode==='pg_live'&&['portone-v2','toss'].includes(o.pgProvider)&&o.pgPaymentId&&!/test|sandbox/i.test(o.pgPaymentId)))){
     v.unverifiedPaid++;continue;
  }
  v.ledgerPaid++;v.ledgerRevenue[o.currency]=(v.ledgerRevenue[o.currency]||0)+o.amount;
  // 관리자 목록에서 결제사의 실거래와 시험키를 가를 수 없다면 원장 금액만 별도 표시한다.
  if(o.pgProvider!=='manual'&&o.liveProof!==true){v.unverifiedPaid++;continue}
  v.payments++;v.revenue[o.currency]=(v.revenue[o.currency]||0)+o.amount;
 }
 excluded.unmatchedOrders=[...evidence].filter(([k,v])=>k.startsWith('order')&&v).length;
 for(const r of rows)r.total=r.profile||r.video?sum([r.profile,r.video]):null;
 return {start,end,rows,excluded,total:sum(rows.map(r=>r.total))};
}
module.exports={date,day,aggregate,proof,sum};
