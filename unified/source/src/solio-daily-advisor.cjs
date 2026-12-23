'use strict';
const {quantity}=require('./solio-studio-production.cjs');
const {minute,validDay}=require('./solio-order-shop.cjs');
const {availability,settings,catalog}=require('./solio-studio-orders.cjs');
const {schedule,record}=require('./solio-studio-flow.cjs');
const {localDay}=require('./solio-ops-sources.cjs');
const won=n=>n.toLocaleString('ko-KR')+'원';
const unit=q=>String(q/1000n)+((q%1000n)?'.'+String(q%1000n).padStart(3,'0').replace(/0+$/,''):'');
const active=(data,o)=>o.confirmed&&!o.cancelled&&!record(data,o).delivered;
const products=o=>o.lines?.filter(l=>!l.fee)||[o];
function purchase(ctx,data){
  const recipes=Map.groupBy(ctx.tables.원가||[],r=>r.메뉴);
  const inventory=Map.groupBy(ctx.tables.재고||[],r=>r.재료);
  const missing=new Set(),needs=new Map(),lines=[],request=[],suggestions=[],coverage=[];
  const booked=data.orders.filter(o=>active(data,o)).map(o=>require('./solio-daily-fulfillment.cjs').remaining(o,record(data,o)));
  for(const [k,o] of Object.entries(ctx.state))if(k.startsWith('order_')&&['reserved','paid'].includes(o?.stage))booked.push(o);
  for(const o of booked)for(const line of products(o)){
    const rows=recipes.get(line.item)||[];
    if(!rows.length||!Number.isSafeInteger(line.count)||line.count<1){missing.add(line.item+' 사용량 확인');continue;}
    for(const [name,group] of Map.groupBy(rows,r=>r.재료)){
      const r=group[0],used=quantity(r.사용수량),size=quantity(r.매입수량);
      const price=/^[1-9]\d{0,11}$/.test(r.매입금액)?BigInt(r.매입금액):null;
      const n=needs.get(name)||{u:r.단위,need:0n,size,price};
      if(!name||!r.단위||n.u!==r.단위||group.length!==1||!(used>0n))n.invalid=true;
      else n.need+=used*BigInt(line.count);
      if(!(size>0n)||!price||n.size!==size||n.price!==price)n.costMissing=true;
      needs.set(name,n);
    }
  }
  let total=0n;
  for(const [name,n] of needs){
    const all=inventory.get(name)||[],r=all[0];
    const have=all.length===1&&r.단위===n.u?quantity(r.현재고):null;
    if(n.invalid||have==null){missing.add((name||'재료명')+' 재고와 단위 확인');continue;}
    const covered=require('./solio-daily-fulfillment.cjs').supplies(data,name,n.u,have);
    if(!covered){missing.add(name+' 입고와 재고표 대조 필요');continue;}
    const available=have+covered.received;
    const diff=n.need-available-covered.incoming;
    if(covered.incoming||covered.received)coverage.push(name+'  보유 '+unit(available)+n.u+' / 입고 예정 '+unit(covered.incoming)+n.u);
    let detail=name+'  필요 '+unit(n.need)+n.u+' / 재고 '+unit(available)+n.u;
    if(diff<=0n)detail+=n.need>available?' / 입고 대기':' / 충분';
    else{
      detail+=' / 부족 '+unit(diff)+n.u;
      if(n.costMissing)missing.add(name+' 매입 단위와 가격 확인');
      else{
        const packs=(diff+n.size-1n)/n.size;
        total+=packs*n.price;
        const buy=name+' '+unit(packs*n.size)+n.u+' ('+packs+'묶음)';
        suggestions.push({item:name,unit:n.u,qty:unit(packs*n.size)});
        request.push(buy);detail+=' / 구입 '+packs+'묶음 '+won(packs*n.price);
      }
    }
    lines.push(detail);
  }
  return {count:booked.length,lines,suggestions,coverage,purchases:data.daily?.purchases||[],missing:[...missing],total:missing.size?null:won(total),
    draft:missing.size||!request.length?'':'안녕하세요. 아래 재료의 공급 가능일과 금액을 알려 주세요.\n'+request.join('\n')};
}
function delay(ctx,data,v){
  const original=data.orders.find(o=>o.id===v.id&&o.version===v.version&&active(data,o));
  const o=original&&require('./solio-daily-fulfillment.cjs').remaining(original,record(data,original));
  if(!o||!Number.isInteger(v.minutes)||v.minutes<1||v.minutes>10080)throw Error('미납품 주문과 지연 시간 1~10,080분을 확인하세요.');
  const list=schedule(data),rules=settings(ctx);
  const start=minute(o.date,o.time),end=Math.max(start,minute(ctx.today,ctx.nowHHmm))+v.minutes;
  const at=n=>new Date(n*60000).toISOString().slice(0,16).replace('T',' ');
  const others=list.filter(t=>!t.actual&&t.id!==o.id&&active(data,t)).concat(ctx.dailyBookings||[],
    Object.entries(ctx.state).filter(([k,t])=>k.startsWith('order_')&&['reserved','paid'].includes(t?.stage)).map(([,t])=>t));
  const lines=['기존 약속 '+at(start)+'  /  예상 전달 '+at(end)];
  for(const t of others){
    const due=minute(t.date,t.time);
    if(due>=start&&due-Math.max(t.leadMinutes||0,rules.leadMinutes||0)<=end)
      lines.push(t.item+'  '+at(due)+'  '+(due<=end?'전달 시각 겹침':'준비 시간 겹침'));
  }
  const options=[];
  if((rules.hours||ctx.tables.예약가능?.length)&&(o.leadMinutes??rules.leadMinutes)!=null){
    const candidates=new Set([end]);
    for(let t=Math.ceil(end/30)*30;t<=end+3*1440;t+=30)candidates.add(t);
    for(const window of ctx.tables.예약가능||[]){
      const t=minute(window.날짜,String(window.시작).padStart(5,'0'));
      if(t>=end&&t<=end+3*1440)candidates.add(t);
    }
    for(const stamp of [...candidates].sort((a,b)=>a-b)){
      if(options.length===3)break;
      const [date,time]=at(stamp).split(' ');
      if(!availability(ctx,list,{...o,date,time},false).reason&&!others.some(t=>{
        const due=minute(t.date,t.time);
        return due>=stamp&&due-Math.max(t.leadMinutes||0,rules.leadMinutes||0)<=stamp;
      }))options.push(at(stamp));
    }
  }
  return {lines,options,draft:'안녕하세요. '+at(start)+'에 약속드린 주문의 작업이 늦어지고 있습니다. 죄송합니다. '+
    (options.length?options.join(' 또는 ')+' 중 가능한 시간이 있으실까요?':'가능한 시간을 확인해 다시 연락드리겠습니다.')};
}
function statement(data,v){
  if(!data.daily.customers?.some(c=>c.code===v.code)||typeof v.month!=='string'||!/^\d{4}-\d{2}$/.test(v.month)||!validDay(v.month+'-01'))
    throw Error('고객과 거래 월을 선택하세요.');
  const rows=data.orders.map(o=>({o,r:record(data,o)})).filter(({o,r})=>o.confirmed&&!o.cancelled&&r.delivered&&r.code===v.code&&r.done?.startsWith(v.month+'-'))
    .sort((a,b)=>a.r.done.localeCompare(b.r.done));
  if(!rows.length)throw Error('이 달에 납품한 주문이 없습니다.');
  let sales=0n,paid=0n,known=true;
  const lines=[v.month+' 거래 명세  /  실제 납품일 기준','수금은 각 주문의 현재 누계입니다.'];
  for(const {o,r} of rows){
    sales+=BigInt(r.net??o.amount);
    if(r.paid==null)known=false;else paid+=BigInt(r.paid);
    const detail=(o.lines||[o]).map(l=>l.item+' × '+l.count+(Number.isSafeInteger(l.price)?' ('+won(l.price)+')':'')).join(', ');
    lines.push(r.done+'  '+detail+(o.rate?'  상품 급행료 '+o.rate+'%':'')+(r.closed?'  잔여 종료':'')+(r.net!=null?'  원견적 '+won(o.amount)+' / 정산 조정 '+won(o.amount-r.net):'')+'  합계 '+won(r.net??o.amount)+'  수금 '+(r.paid==null?'미확인':won(r.paid)));
  }
  lines.push('총 '+rows.length+'건  '+won(sales)+(known?'  수금 '+won(paid)+'  미수 '+won(sales-paid):'  수금 합계 확인 필요'));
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
  const groups=Map.groupBy(data.orders.filter(o=>!o.lines&&!o.rush&&!o.rate),o=>o.item);
  const lines=[];
  for(const entry of catalog(ctx)){
    const list=groups.get(entry.item)||[];
    const delivered=list.filter(o=>o.confirmed&&within(record(data,o).done));
    const known=delivered.filter(o=>record(data,o).expense);
    const sent=list.filter(o=>o.issuedAt&&within(localDay(new Date(o.issuedAt))));
    if(!sent.length&&!delivered.length)continue;
    const wins=sent.filter(o=>o.confirmed).length,changes=sent.filter(o=>o.change||record(data,o).changes?.length).length;
    const units=known.reduce((n,o)=>n+o.count,0);
    const cost=units?Math.ceil(known.reduce((n,o)=>n+record(data,o).expense.total,0)/units):null;
    const reason='발급 '+sent.length+'건, 확정 '+wins+'건, 변경 '+changes+'건 / 납품 '+delivered.length+'건, 원가 입력 '+known.length+'건';
    let action='자료를 더 모은 뒤 단가를 검토하세요.';
    if(known.length>=3&&known.length===delivered.length&&sent.length>=5){
      if(cost>=entry.price)action='손익분기 단가 '+won(cost)+'를 넘도록 가격을 조정하거나 기본 구성에서 비용이 큰 작업을 분리해 보세요.';
      else if(changes>=2)action='변경이 반복됩니다. 기본형과 추가 수정이 포함된 상품을 나눠 시험해 보세요.';
      else if(wins*10>=sent.length*7)action='확정 비율이 70% 이상입니다. 다음 견적에서 5% 올린 '+won(Math.ceil(entry.price*1.05))+'을 시험해 보세요.';
      else action='현재 단가를 유지하고 기본 구성과 선택 항목의 반응을 비교하세요.';
    }
    lines.push(entry.item+'  등록 '+won(entry.price)+' / 개당 원가 '+(cost==null?'미확인':won(cost))+'\n'+reason+'\n'+action);
  }
  return {period:start+' ~ '+ctx.today,lines};
}
module.exports={purchase,delay,statement,hourly,pricing};
