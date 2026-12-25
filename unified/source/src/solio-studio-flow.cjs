'use strict';
const {deflateRawSync,inflateRawSync}=require('node:zlib');
const {error}=require('./solio-ops-files.cjs');
const maxOutputLength=3*1024*1024;
function unpack(shop,version){
  if(!Object.hasOwn(shop,'packed')&&!Object.hasOwn(shop,'cycle'))return shop;
  try{
    if(![3,4,5].includes(version)||typeof shop.packed!=='string'||'orders'in shop||'daily'in shop)throw Error();
    if(Object.hasOwn(shop,'cycle')&&(version!==5||shop.cycle!==require('./solio-ops-sources.cjs').hash(shop.packed)))throw Error();
    const {orders,daily,cycle}=JSON.parse(inflateRawSync(Buffer.from(shop.packed,'base64'),{maxOutputLength}));
    if(!daily||!Array.isArray(orders)||!!shop.cycle!==!!cycle||cycle!==undefined&&cycle!=='cycle-v1')throw Error();
    return {orders,daily,rules:shop.rules,...(shop.cycle?{cycle:true}:{})};
  }catch{throw error('BROKEN','적어 둔 주문 자료를 열 수 없습니다. 원본은 그대로 두었습니다.');}
}
function pack({orders,daily={},rules,cycle}){
  if(!daily||typeof daily!=='object'||Array.isArray(daily)||!Array.isArray(orders)||!Array.isArray(rules))
    throw error('BROKEN','가게 자료를 확인하세요.');
  const bytes=Buffer.from(JSON.stringify({orders,daily,...(cycle?{cycle:'cycle-v1'}:{})}));
  if(bytes.length>maxOutputLength)throw Error('이 가게의 기록이 3MB를 넘었습니다. 지난 주문을 지워 자리를 비워 주세요.');
  if(!cycle&&bytes.length<48000&&orders.length<120)return {orders,daily,rules};
  const packed=deflateRawSync(bytes).toString('base64');
  return {rules,packed,...(cycle?{cycle:require('./solio-ops-sources.cjs').hash(packed)}:{})};
}
function record(data,o){
  const r=data.daily?.records?.[o.id];
  return r?.version===o.version?r:{version:o.version};
}
// 이 주문으로 받을 돈. 일부를 돌려주거나 남은 것을 하지 않기로 하면 처음 견적과 달라진다
const worth=(o,r)=>r.net??o.amount;
function archived(data,o){
  const r=record(data,o);
  return !!(o.cancelled||o.confirmed&&r.delivered&&r.paid===worth(o,r));
}
// 두 번이나 세 번에 나눠 받는다. 원 단위로 떨어지지 않는 돈은 마지막에 붙인다.
// 돌려드린 돈은 주문 금액과 받은 돈에서 함께 빠졌으므로, 둘 다에 되돌려 더한 뒤에 나눈다. 줄어든 돈으로 나누면 이미 다 받은 계약금이 다시 받을 돈으로 서고 손님께 독촉하는 글까지 나온다.
// amount가 적힌 회차는 주문 금액이 바뀌기 전에 다 받은 것이다(closed). 그 돈으로 닫혀 있고, 그래서 달라진 만큼은 마지막 회차가 받는다
const PARTS={2:['계약금','잔금'],3:['계약금','중도금','잔금']};
function installments(o,r){
  if(!PARTS[r.plan?.length]||!o.confirmed)return [];
  const back=(r.returns||[]).reduce((n,x)=>n+x.amount,0),whole=worth(o,r)+back;
  let total=whole,paid=(r.paid??0)+back;
  return r.plan.map(({rate,date,amount:kept},i,{length})=>{
    const amount=i===length-1?total:Math.min(total,kept??Math.floor(whole*rate/100));
    const settled=Math.min(amount,paid);
    total-=amount;paid-=settled;
    // 앞 판은 받은 돈을 적지 않은 채 회차를 정할 수 있었다. 그때도 회차의 날과 받을 돈은 선다
    return {label:PARTS[length][i],rate,date,amount,left:amount-settled,...(kept==null?{}:{closed:true})};
  });
}
// 주문 금액을 바꾸기 바로 앞에 부른다. 이미 다 받은 회차를 그 돈으로 닫아, 금액이 올라도 끝난 계약금을 더 받으라고 하지 않는다. 마지막 회차는 달라진 돈을 받아야 하므로 닫지 않는다.
// 덜 받은 회차와, 금액을 많이 내려 0원이 된 회차는 닫혀 있었더라도 푼다. 그래야 받지 않은 중도금이 받은 것으로 서거나 옛 금액에 묶이지 않고 새 금액의 비율로 다시 선다
function closed(o,r){
  const list=installments(o,r);
  return r.plan?.map(({rate,date},i)=>({rate,date,...(i<list.length-1&&list[i].amount&&!list[i].left?{amount:list[i].amount}:{})}));
}
// 나눠 받기를 다시 적는다. 앞에서부터 비율이 그대로인 회차는 닫힌 채로 두어, 받을 날만 옮기거나 잔금을 둘로 나눴다고 다 받은 계약금을 더 달라고 하지 않는다.
// 비율이 달라진 회차부터는 새로 나눈다. 화면의 미리보기(solio-work-model.mjs의 planOf)도 같은 규칙이다
function replan(r,plan){
  let same=true;
  return plan.map(({rate,date},i)=>{
    const old=r.plan?.[i];same=same&&old?.rate===rate;
    return {rate,date,...(same&&old.amount!=null&&i<plan.length-1?{amount:old.amount}:{})};
  });
}
// 돈을 받기로 한 다음 날. 나눠 받기로 했으면 아직 다 받지 못한 첫 회차의 날이다
function dueOf(o,r){
  const list=installments(o,r);
  return list.length?list.find(p=>p.left>0)?.date||'':r.due||'';
}
// 묶음은 첫 품목에 나머지 가짓수를 붙여 부른다. 배송비 같은 비용은 품목으로 세지 않는다
const goods=o=>o.lines?.filter(l=>!l.fee)||[o];
const title=o=>{const n=goods(o).length-1;return n>0?o.item+' 외 '+n+'가지':o.item;};
function schedule(data){
  return data.orders.flatMap(o=>require('./solio-daily-fulfillment.cjs').schedule(o,record(data,o)));
}
function amendment(orders,ctx,data,cmd,v,now){
  const base=data.orders.find(o=>o.id===v.id);
  const pending=base?.pending&&{...base.pending};
  const discard=cmd==='remove'&&v.discard===true;
  if(!discard&&!(cmd==='issue'&&v.amend===true)&&!(['check','accept'].includes(cmd)&&pending))return null;
  if(!base?.confirmed||base.cancelled||record(data,base).delivered)throw Error('확정하고 아직 건네지 않은 주문만 조건을 바꿀 수 있습니다.');
  const r=record(data,base);
  if(discard){
    if(v.approved!==true||!pending||pending.version!==v.version)throw Error('바꾸지 않기로 한 조건을 다시 확인하세요.');
    delete base.pending;
    return {};
  }
  if(r.parts?.length||r.returns?.length)throw Error('일부를 건넸거나 돌려드린 주문은 조건을 바꿀 수 없습니다. 더 받을 돈은 새 견적으로 보내 주세요.');
  const temp={...data,orders:data.orders.slice()};
  if(cmd==='issue'){
    // 답을 기다리던 변경안을 새 조건으로 갈아 끼울 때는 버릴 판(over)을 함께 받는다. 어느 하나라도 막히면 앞의 변경안이 그대로 남는다
    if(pending&&v.over!==pending.version)throw Error('답을 기다리는 변경안이 있습니다. 그 변경안부터 정해 주세요.');
    const result=orders.modify(ctx,temp,cmd,v,now,true);
    const next=temp.orders.at(-1);
    // 바꾼 금액보다 이미 많이 받았으면 돌려줄 돈(reviewExcess)을 알고 보내는 것인지 확인한다. 실제로 돌려준 것은 확정할 때 적는다
    const back=next.amount<r.paid?r.paid-next.amount:undefined;
    if(v.reviewExcess!==back)throw Error(back?'이미 받은 금액보다 적습니다. 확정할 때 돌려드릴 돈을 확인해 주세요.':'돌려드릴 돈이 바뀌었습니다. 바꾼 금액을 다시 확인해 주세요.');
    if(next.tier||next.amount<r.paid)data.extended=true;
    base.serial=next.version;
    base.pending={...next,source:base.source,issuedAt:now};
    return result;
  }
  if(v.version!==pending.version)throw Error('조건이 다시 바뀌었습니다. 지금 변경안을 확인해 주세요.');
  const index=data.orders.indexOf(base);
  temp.orders[index]=pending;
  const result=orders.modify(ctx,temp,cmd,v,now);
  if(cmd==='accept'&&pending.change)base.pending=pending;
  if(cmd==='accept'&&pending.confirmed){
    // 더 받은 돈을 돌려드리기 앞에서 닫는다. 손님이 낸 그대로의 계약금으로 닫힌다
    const plan=closed(base,r);
    if(pending.amount<r.paid)require('./solio-daily-fulfillment.cjs').excess(ctx,data,base,r,v,r.paid-pending.amount,now);
    else if(v.excess||v.refundChecked)throw Error('받은 돈이 바뀌었습니다. 돌려드릴 돈을 다시 확인해 주세요.');
    const snapshot=({version,item,price,count,amount,date,time,lines,terms,rate})=>({version,item,price,count,amount,date,time,lines,terms,rate});
    const next={...r,version:pending.version,changes:[...(r.changes||[]),{before:snapshot(base),after:snapshot(pending),at:now}]};
    for(const key of ['sentAt','follow','followAsked','steps','mail','answered'])delete next[key];
    if(plan)next.plan=plan;
    if(pending.amount===r.paid)next.due='';
    (data.daily.records??={})[base.id]=next;
    if(data.daily.mobile)delete data.daily.mobile[base.id];
    data.orders[index]=pending;
  }
  return result;
}
module.exports={pack,unpack,record,worth,archived,schedule,installments,closed,replan,dueOf,goods,title,amendment};
