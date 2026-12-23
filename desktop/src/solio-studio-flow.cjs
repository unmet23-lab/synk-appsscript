'use strict';
const {deflateRawSync,inflateRawSync}=require('node:zlib');
const {error}=require('./solio-ops-files.cjs');
const maxOutputLength=3*1024*1024;
function unpack(shop,version){
  if(!Object.hasOwn(shop,'packed'))return shop;
  try{
    if(![3,4].includes(version)||typeof shop.packed!=='string'||'orders'in shop||'daily'in shop)throw Error();
    const {orders,daily}=JSON.parse(inflateRawSync(Buffer.from(shop.packed,'base64'),{maxOutputLength}));
    if(!daily||!Array.isArray(orders))throw Error();
    return {orders,daily,rules:shop.rules};
  }catch{throw error('BROKEN','보관 자료를 열 수 없습니다. 저장하지 않고 원본을 유지합니다.');}
}
function pack({orders,daily={},rules}){
  if(!daily||typeof daily!=='object'||Array.isArray(daily)||!Array.isArray(orders)||!Array.isArray(rules))
    throw error('BROKEN','가게 자료를 확인하세요.');
  const bytes=Buffer.from(JSON.stringify({orders,daily}));
  if(bytes.length>maxOutputLength)throw Error('가게별 보관 한도 3MB를 넘습니다. 보관함에서 지난 기록을 정리하세요.');
  if(bytes.length<48000&&orders.length<120)return {orders,daily,rules};
  return {rules,packed:deflateRawSync(bytes).toString('base64')};
}
function record(data,o){
  const r=data.daily?.records?.[o.id];
  return r?.version===o.version?r:{version:o.version};
}
function archived(data,o){
  const r=record(data,o);
  return !!(o.cancelled||o.confirmed&&r.delivered&&r.paid===(r.net??o.amount));
}
function installments(o,r){
  if(!r.plan||!o.confirmed)return [];
  const net=r.net??o.amount;
  let total=net,paid=r.paid??0;
  return r.plan.map(({rate,date},i)=>{
    const amount=i===2?total:Math.floor(net*rate/100);
    const settled=Math.min(amount,paid);
    total-=amount;paid-=settled;
    return {label:['계약금','중도금','잔금'][i],rate,date,amount,left:r.paid==null?null:amount-settled};
  });
}
function schedule(data){
  const fulfill=require('./solio-daily-fulfillment.cjs');
  return data.orders.flatMap(o=>fulfill.schedule(o,record(data,o)));
}
function amendment(orders,ctx,data,cmd,v,now){
  const base=data.orders.find(o=>o.id===v.id);
  const pending=base?.pending&&{...base.pending};
  const discard=cmd==='remove'&&v.discard===true;
  if(!discard&&!(cmd==='issue'&&v.amend===true)&&!(['check','accept'].includes(cmd)&&pending))return null;
  if(!base?.confirmed||base.cancelled||record(data,base).delivered)throw Error('납품 전 확정한 주문만 변경할 수 있습니다.');
  const r=record(data,base);
  if(r.parts?.length||r.returns?.length)throw Error('일부 전달한 주문은 주문 관리에서 남은 일정을 조정하세요.');
  if(discard){
    if(v.approved!==true||!pending||pending.version!==v.version)throw Error('폐기할 변경안을 다시 확인하세요.');
    delete base.pending;
    return {};
  }
  const temp={...data,orders:data.orders.slice()};
  if(cmd==='issue'){
    if(pending)throw Error('이전 변경안을 먼저 폐기하세요.');
    const result=orders.modify(ctx,temp,cmd,v,now,true);
    const next=temp.orders.at(-1);
    if(next.amount<r.paid&&v.reviewExcess!==r.paid-next.amount)throw Error('이미 받은 금액보다 적습니다. 환불 여부와 실제 수금액을 먼저 확인하세요.');
    if(next.tier||next.amount<r.paid)data.extended=true;
    base.serial=next.version;
    base.pending={...next,source:base.source,issuedAt:now};
    return result;
  }
  if(v.version!==pending.version)throw Error('최신 변경안과 회신을 다시 확인하세요.');
  const index=data.orders.indexOf(base);
  temp.orders[index]=pending;
  const result=orders.modify(ctx,temp,cmd,v,now);
  if(cmd==='accept'&&pending.change)base.pending=pending;
  if(cmd==='accept'&&pending.confirmed){
    if(pending.amount<r.paid)require('./solio-daily-fulfillment.cjs').excess(ctx,data,base,r,v,r.paid-pending.amount,now);
    else if(v.excess||v.refundChecked)throw Error('반환 조건이 바뀌었습니다. 최신 수금 내역을 다시 확인하세요.');
    const snapshot=({version,item,price,count,amount,date,time,lines,terms,rate})=>({version,item,price,count,amount,date,time,lines,terms,rate});
    const next={...r,version:pending.version,changes:[...(r.changes||[]),{before:snapshot(base),after:snapshot(pending),at:now}]};
    for(const key of ['sentAt','follow','steps','mail','answered'])delete next[key];
    if(pending.amount===r.paid)next.due='';
    (data.daily.records??={})[base.id]=next;
    if(data.daily.mobile)delete data.daily.mobile[base.id];
    data.orders[index]=pending;
  }
  return result;
}
module.exports={pack,unpack,record,archived,schedule,installments,amendment};
