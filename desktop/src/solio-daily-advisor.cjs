'use strict';
// 주문에서 저절로 나오는 도움말: 살 재료, 늦어질 때의 다른 시각, 한 달 거래 명세, 시간당 수익, 다음 달 가격.
// 저장하거나 보내지 않는다. 자료가 모자라면 셈하지 않고 무엇이 없는지 말한다
const {quantity,measure,unit,recipes}=require('./solio-studio-production.cjs');
const {minute,validDay}=require('./solio-order-shop.cjs');
const {availability,settings,offers,unitOf,calls}=require('./solio-studio-orders.cjs');
const {goods,record,schedule,title,worth}=require('./solio-studio-flow.cjs');
const {made,remaining,supplies}=require('./solio-daily-fulfillment.cjs');
const {localDay}=require('./solio-ops-sources.cjs');
const {whenKo}=require('./solio-when-text.cjs');
const won=n=>n.toLocaleString('ko-KR')+'원';
const say=day=>Number(day.slice(5,7))+'월 '+Number(day.slice(8,10))+'일';
const active=(data,o)=>o.confirmed&&!o.cancelled&&!record(data,o).delivered;
// 확정하고 아직 건네지 않은 주문에 드는 재료. 무게와 부피는 준비표와 같이 작은 단위로 바꿔 셈한다
function purchase(ctx,data){
  const recipeOf=recipes(ctx),inventory=Map.groupBy(ctx.tables.재고||[],r=>r.재료);
  const missing=new Set(),needs=new Map(),items=[],request=[],allocations=[],risks=[];
  // 일부를 먼저 건넨 주문은 아직 남은 수량만 센다
  const booked=data.orders.filter(o=>active(data,o)).map(o=>remaining(o,record(data,o)));
  for(const [k,o] of Object.entries(ctx.state))if(k.startsWith('order_')&&['reserved','paid'].includes(o?.stage))booked.push(o);
  for(const o of booked)for(const line of goods(o)){
    const rows=recipeOf(line.item);
    if(!rows.length||!Number.isSafeInteger(line.count)||line.count<1){missing.add(line.item+'에 드는 재료가 재료표에 없습니다.');continue;}
    for(const [name,group] of Map.groupBy(rows,r=>r.재료)){
      const r=group[0],used=quantity(r.사용수량),[small,times]=measure(r.단위),size=(quantity(r.매입수량)??0n)*times;
      const price=/^[1-9]\d{0,11}$/.test(r.매입금액)?BigInt(r.매입금액):null;
      const n=needs.get(name)||{small,unit:String(r.단위??'').trim(),times,need:0n,size,price};
      if(!name||!small||n.small!==small||group.length!==1||!(used>0n))n.invalid=true;
      else{
        const qty=used*times*BigInt(line.count);
        const start=minute(o.date,o.time)-(o.leadMinutes||0);
        // 시간이 비어 있는 외부 주문은 정해진 날짜의 맨 앞에 둔다. 날짜까지 없을 때만 오늘로 본다.
        const prep=Number.isFinite(start)?new Date(start*60000).toISOString():validDay(o.date)?o.date:ctx.today;
        (n.jobs??=[]).push({id:o.id||o.ref,item:line.item,date:prep.slice(0,10),time:prep.slice(11,16),qty});
        n.need+=qty;
      }
      if(!(size>0n)||!price||n.size!==size||n.price!==price)n.unpriced=true;
      needs.set(name,n);
    }
  }
  let total=0n;
  for(const [name,n] of needs){
    const all=inventory.get(name)||[],[kept,times]=measure(all[0]?.단위);
    const amount=all.length===1&&kept===n.small?quantity(all[0].현재고):null;
    if(n.invalid){missing.add((name||'이름 없는 재료')+'의 쓰는 양과 단위를 재료표에서 확인해 주세요.');continue;}
    if(amount==null){missing.add(name+(all.length?'의 재고와 단위를 재고표에서 확인해 주세요.':'의 재고를 적어 주세요.'));continue;}
    // 발주한 재료는 준비일에 맞춰 도착할 때만 살 양에서 뺀다. 받은 것은 재고표에 옮겨 적기 전까지 가진 것으로 센다
    const arrivals=[],bought=supplies(data,name,n.small,amount*times,amount,arrivals);
    if(!bought){missing.add(name+'의 재고가 바뀌었습니다. 받은 재료를 재고표에 적었는지 확인해 주세요.');continue;}
    // 재료표에 적은 단위로 말한다. 그 단위로는 나누어떨어지지 않는 적은 양이면 작은 단위로 말해 0으로 줄지 않게 한다
    const say=q=>q%n.times?[unit(q),n.small]:[unit(q/n.times),n.unit],tell=q=>say(q).join('');
    const have=amount*times+bought.received;
    // 나중에 올 물건은 앞 날짜의 부족분을 메우지 못한다. 예정일이 지난 발주는 입고 확인 전까지 보류한다.
    const incoming=arrivals.filter(a=>a.date>=ctx.today).sort((a,b)=>a.date.localeCompare(b.date));
    let at=0,available=have,short=0n,onHand=have;
    n.jobs.sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||String(a.id||'').localeCompare(String(b.id||'')));
    for(const j of n.jobs){
      while(at<incoming.length&&incoming[at].date<=j.date)available+=incoming[at++].qty;
      const taken=available<j.qty?available:j.qty;
      const stocked=onHand<taken?onHand:taken;
      available-=taken;
      onHand-=stocked;
      short+=j.qty-taken;
      const row={name,id:j.id||'',date:j.date,item:j.item,need:tell(j.qty),held:tell(stocked),due:tell(taken-stocked),short:j.qty>taken?tell(j.qty-taken):''};
      allocations.push(row);
      if(row.short){
        const urgent='안녕하세요. '+name+' '+row.short+'을 '+j.date+'까지 받을 수 있을까요? 기존 발주를 앞당길 수 있는지도 알려 주세요.';
        const split='안녕하세요. '+j.item+'에 필요한 재료가 늦어지고 있습니다. 준비된 수량부터 먼저 받으실 수 있을까요? 가능 수량과 남은 일정을 확인해 다시 알려 드리겠습니다.';
        const delay='안녕하세요. '+j.item+'의 재료 도착이 늦어져 일정을 조정할 수 있을지 여쭙습니다. 편하신 날짜와 시간을 알려 주시면 확인 후 답드리겠습니다.';
        risks.push({...row,urgent,split,delay});
      }
    }
    const item={name,need:tell(n.need),have:tell(have),coming:bought.incoming?tell(bought.incoming):'',short:short>0n?tell(short):'',buy:'',packs:0,cost:null,order:null};
    if(short>0n&&bought.incoming>0n){
      const unused=bought.incoming+have-n.need+short;
      if(unused>0n)item.late=tell(unused<short?unused:short);
    }
    if(short>0n&&n.unpriced)missing.add(name+'의 사 오는 양과 값을 재료표에서 확인해 주세요.');
    else if(short>0n){
      const packs=(short+n.size-1n)/n.size,cost=packs*n.price;
      total+=cost;
      Object.assign(item,{buy:tell(packs*n.size),packs:Number(packs),cost:won(cost)});
      request.push(name+' '+item.buy+' ('+packs+'묶음)');
    }
    // 주문했다고 적을 때 먼저 채워 둘 양과 단위
    if(short>0n){const [qty,u]=say(item.packs?BigInt(item.packs)*n.size:short);item.order={qty,unit:u};}
    items.push(item);
  }
  return {count:booked.length,items,allocations,risks,purchases:data.daily?.purchases||[],missing:[...missing],total:missing.size?null:won(total),
    draft:missing.size||!request.length?'':'안녕하세요. 아래 재료를 언제 받을 수 있는지, 모두 얼마인지 알려 주세요.\n\n'+request.join('\n')};
}
// 작업이 늦어질 때 뒤의 주문과 겹치는지, 대신 되는 시각이 언제인지 본다. 약속은 바꾸지 않는다
function delay(ctx,data,v){
  const whole=data.orders.find(o=>o.id===v.id&&o.version===v.version&&active(data,o)),o=whole&&remaining(whole,record(data,whole));
  if(!o||!Number.isInteger(v.minutes)||v.minutes<1||v.minutes>10080)throw Error('아직 건네지 않은 주문인지, 늦어지는 시간이 1분에서 7일 사이인지 확인하세요.');
  const list=schedule(data),rules=settings(ctx);
  const start=minute(o.date,o.time),end=Math.max(start,minute(ctx.today,ctx.nowHHmm))+v.minutes;
  const at=n=>new Date(n*60000).toISOString().slice(0,16).replace('T',' ');
  // 이미 건넨 부분(actual)은 겹칠 약속이 아니다
  const others=list.filter(t=>!t.actual&&t.id!==o.id&&active(data,t)).concat(ctx.dailyBookings||[],
    Object.entries(ctx.state).filter(([k,t])=>k.startsWith('order_')&&['reserved','paid'].includes(t?.stage)).map(([,t])=>t));
  const clashes=[];
  for(const t of others){
    const due=minute(t.date,t.time);
    if(due>=start&&due-Math.max(t.leadMinutes||0,rules.leadMinutes||0)<=end)
      clashes.push({item:title(t),at:at(due),why:due<=end?'전달 시각 겹침':'준비 시간 겹침'});
  }
  // 남은 약속만 바꿀 때와 달리 정기 견적은 해당 달의 조건만 다시 제안할 수 있다.
  const month=whole.sourceMonth&&!record(data,whole).parts?.length?whole.sourceMonth:'';
  let monthEnd=false;
  const options=[],known=!!((rules.hours||ctx.tables.예약가능?.length)&&(o.leadMinutes??rules.leadMinutes)!=null);
  if(known){
    const candidates=new Set([end]);
    for(let t=Math.ceil(end/30)*30;t<=end+3*1440;t+=30)candidates.add(t);
    for(const window of ctx.tables.예약가능||[]){
      const t=minute(window.날짜,String(window.시작).padStart(5,'0'));
      if(t>=end&&t<=end+3*1440)candidates.add(t);
    }
    for(const stamp of [...candidates].sort((a,b)=>a-b)){
      if(options.length===3)break;
      const [date,time]=at(stamp).split(' ');
      if(month&&date.slice(0,7)!==month){monthEnd=true;break;}
      if(!availability(ctx,list,{...o,date,time},false).reason&&!others.some(t=>{
        const due=minute(t.date,t.time);
        return due>=stamp&&due-Math.max(t.leadMinutes||0,rules.leadMinutes||0)<=stamp;
      }))options.push(at(stamp));
    }
  }
  const told=s=>whenKo(s.slice(0,10),s.slice(11));
  return {from:at(start),to:at(end),known,...(monthEnd?{monthEnd}:{}),clashes,lines:['기존 약속 '+at(start)+', 예상 전달 '+at(end),...clashes.map(c=>c.item+' '+c.at+' '+c.why)],options,
    draft:'안녕하세요. '+told(at(start))+'에 약속드린 '+title(o)+' 작업이 늦어지고 있습니다. 죄송합니다. '+
      (options.length?options.map(told).join(' 또는 ')+' 중에 괜찮으신 시간이 있을까요?':'가능한 시간을 확인해 바로 다시 연락드리겠습니다.')};
}
// 손님 한 분의 한 달 거래 명세. 건넨 날로 달을 가르고, 메모와 원가, 다른 손님의 것은 넣지 않는다
function statement(data,v,ctx){
  if(!data.daily.customers?.some(c=>c.code===v.code)||typeof v.month!=='string'||!/^\d{4}-\d{2}$/.test(v.month)||!validDay(v.month+'-01'))
    throw Error('손님과 달을 골라 주세요.');
  const rows=data.orders.map(o=>({o,r:record(data,o)})).filter(({o,r})=>o.confirmed&&!o.cancelled&&r.delivered&&r.code===v.code&&r.done?.startsWith(v.month+'-'))
    .sort((a,b)=>a.r.done.localeCompare(b.r.done));
  if(!rows.length)throw Error('이 달에 건넨 주문이 없습니다.');
  let sales=0n,paid=0n,known=true;
  const lines=[Number(v.month.slice(0,4))+'년 '+Number(v.month.slice(5))+'월 거래 명세','건넨 날 기준이며, 받은 돈은 오늘까지의 합계입니다.',''];
  for(const {o,r} of rows){
    sales+=BigInt(worth(o,r));
    if(r.paid==null)known=false;else paid+=BigInt(r.paid);
    // 남은 것을 하지 않기로 했으면 실제로 건넨 수량을 적는다. 배송비 같은 비용 줄은 그대로 둔다.
    // 건넨 만큼의 값과 다른 금액으로 정했거나 돈을 돌려드렸으면 얼마인지도 적는다. 줄을 더하고 뺀 값이 언제나 합계와 맞는다
    const net=worth(o,r),given=require('./solio-daily-fulfillment.cjs').portions(o,r),fees=(o.lines||[]).filter(l=>l.fee);
    const parts=r.closed||r.residualChanges?.length?given.concat(fees):o.lines||[o];
    const cost=list=>list.reduce((n,l)=>n+l.price*l.count,0),fair=Math.round(cost(given)*(100+(o.rate||0))/100)+cost(fees);
    const gone=(r.returns||[]).reduce((n,x)=>n+x.amount,0),gap=net+gone-fair;
    const why=[net===o.amount?'':'처음 금액 '+won(o.amount),!r.closed?'':!gap?'건넨 만큼만 정산':'건넨 만큼의 값 '+won(fair)+(gap>0?'에 '+won(gap)+'을 더해':'에서 '+won(-gap)+'을 빼고')+' 정함',
      gone?'돌려드린 돈 '+won(gone)+'을 뺌':''].filter(Boolean).join(', ');
    const detail=parts.map(l=>l.item+' '+l.count+(ctx?unitOf(ctx,l.item):'개')+(Number.isSafeInteger(l.price)?' ('+won(l.price)+'씩)':'')).join(', ');
    lines.push(say(r.done)+'  '+detail+(o.rate?', 급행료 '+o.rate+'%':''),'합계 '+won(net)+(why?' ('+why+')':'')+
      ', 받은 돈 '+(r.paid==null?'확인 중':won(r.paid)),'');
  }
  lines.push('모두 '+rows.length+'건, '+won(sales),known?'받은 돈 '+won(paid)+', 미수 '+won(sales-paid):'받은 돈은 확인한 뒤 알려 드리겠습니다.');
  return {text:lines.join('\n')};
}
function hourly(amount,e){
  if(!e||e.consult==null||e.travel==null)return null;
  const minutes=e.minutes+e.revision+e.consult+e.travel;
  return minutes?Math.floor((amount-e.material-e.extra)*60/minutes):null;
}
function pricing(ctx,data){
  const start=new Date(Date.parse(ctx.today)-89*86400000).toISOString().slice(0,10);
  const within=d=>d>=start&&d<=ctx.today;
  const call=calls(ctx),groups=Map.groupBy(data.orders.filter(o=>!o.lines&&!o.rush&&!o.rate),o=>call(o.item));
  const items=[];
  for(const entry of offers(ctx)){
    const list=groups.get(entry.item)||[];
    const delivered=list.filter(o=>o.confirmed&&within(record(data,o).done));
    const known=delivered.filter(o=>record(data,o).expense);
    const sent=list.filter(o=>o.issuedAt&&within(localDay(new Date(o.issuedAt))));
    if(!sent.length&&!delivered.length)continue;
    const wins=sent.filter(o=>o.confirmed).length,changes=sent.filter(o=>o.change||record(data,o).changes?.length).length;
    const units=known.reduce((n,o)=>n+made(o,record(data,o)).reduce((n,g)=>n+g.count,0),0);
    const spent=known.reduce((n,o)=>n+require('./solio-daily-cycle.cjs').expense(record(data,o)).total,0),cost=units?Math.ceil(spent/units):null;
    const reason='견적 '+sent.length+'건 가운데 '+wins+'건 확정, '+changes+'건은 조건이 바뀜. 건넨 '+delivered.length+'건 가운데 '+known.length+'건에 든 비용을 적음';
    const ready=known.length>=3&&known.length===delivered.length&&sent.length>=5;
    let action='자료를 더 모은 뒤에 가격을 정하세요. 견적 다섯 건과 건넨 주문 세 건의 비용이 있으면 제안해 드립니다.',tone='',next=null;
    if(ready){
      // 원 단위로 올린 cost가 아니라 실제로 든 돈으로 견준다
      const left=entry.price*units-spent;
      if(left<=0){tone='bad';action=(left<0?'팔수록 손해입니다. ':'지금 가격으로는 남는 것이 없습니다. ')+won(cost)+'보다 높게 받거나, 비용이 큰 작업을 따로 떼어 받아 보세요.';}
      else if(changes>=2)action='조건이 자주 바뀝니다. 기본 상품과 수정이 포함된 상품을 나눠 보세요.';
      else if(wins*10>=sent.length*7){next=Math.ceil(entry.price*1.05);action='열에 일곱 넘게 확정됩니다. 다음 견적에서 5% 올린 '+won(next)+'을 받아 보세요.';}
      else action='지금 가격을 그대로 두고, 구성에서 뺄 것과 더할 것을 견주어 보세요.';
    }
    items.push({item:entry.item,price:entry.price,cost,ready,reason,action,tone,next});
  }
  return {from:start,items,lines:items.map(x=>[x.item,x.reason,x.action].join('\n'))};
}
module.exports={purchase,delay,statement,hourly,pricing};
