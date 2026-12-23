'use strict';
const {validDay,minute}=require('./solio-order-shop.cjs');
const advisor=require('./solio-daily-advisor.cjs');
const orders=require('./solio-studio-orders.cjs');
const {record}=require('./solio-daily-ledger.cjs');
const {localDay}=require('./solio-ops-sources.cjs');
const check=(ok,msg='입력값과 주문 상태를 확인하세요.')=>{if(!ok)throw Error(msg);};
const DAY=86400000;
const plus=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10);
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/DAY);
const sum=(a,f)=>a.reduce((s,r)=>s+f(r),0);
const won=n=>n.toLocaleString('ko-KR')+'원';
const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const between=(d,a,b)=>!!d&&d>=a&&d<=b;
const date=d=>typeof d==='string'&&validDay(d)&&d>='2000-01-01';
function median(values){
  const sorted=[...values].sort((a,b)=>a-b),i=sorted.length>>1;
  return sorted.length%2?sorted[i]:Math.round((sorted[i-1]+sorted[i])/2);
}
// Dates, not order counts: two cupcakes on one day do not imply a one-day interval.
function customers(today,rows,clients){
  const byCode=Map.groupBy(rows.filter(r=>r.code&&r.state!=='취소'),r=>r.code);
  return clients.map(c=>{
    const list=byCode.get(c.code)||[],done=list.filter(r=>r.done).sort((a,b)=>a.done.localeCompare(b.done));
    const dates=[...new Set(done.map(r=>r.done))];
    const cycle=dates.length>=3?median(dates.slice(1).map((d,i)=>days(dates[i],d))):null;
    const open=list.some(r=>!r.done&&(r.confirmed||r.state==='회신 대기'||r.state==='수정 요청'));
    const next=cycle&&!open?plus(dates.at(-1),cycle):null;
    const sales=sum(done,r=>r.amount),missing=done.filter(r=>r.cost==null).length;
    const cost=!done.length||missing?null:sum(done,r=>r.cost);
    const profit=cost===null?null:sales-cost;
    return {code:c.code,days:dates.length,count:done.length,open,cycle,next,
      id:(done.at(-1)||list.at(-1))?.id,item:done.at(-1)?.item,last:dates.at(-1),
      estimate:cycle?median(done.map(r=>r.amount)):null,sales,cost,profit,missing,
      margin:sales&&profit!=null?Math.round(profit/sales*1000)/10:null,
      revision:sum(done,r=>r.revision||0),issues:c.issues||0,renewal:c.renewal||'',
      prior:dates.filter(d=>between(d,plus(today,-59),plus(today,-30))).length,
      recent:dates.filter(d=>between(d,plus(today,-29),today)).length};
  });
}
function slots(ctx,data,count){
  check(Number.isInteger(count)&&count>0&&count<=999,'수량은 1부터 999 사이로 입력하세요.');
  const rules=orders.settings(ctx);
  check(rules.leadMinutes!=null&&(rules.hours||ctx.tables.예약가능?.length)&&(rules.dayLimit||rules.limit),
    '먼저 영업시간 또는 예약표, 최소 준비시간과 제작 한도를 설정하세요.');
  const list=[],bookings=require('./solio-studio-flow.cjs').schedule(data);
  for(let i=0;i<14&&list.length<5;i++){
    const day=plus(ctx.today,i);
    for(let step=0;step<48;step++){
      const time=String(step>>1).padStart(2,'0')+':'+(step%2?'30':'00');
      const tryOrder={date:day,time,count,leadMinutes:rules.leadMinutes};
      if(orders.availability(ctx,bookings,tryOrder,false).reason)continue;
      const planned=bookings.filter(o=>o.confirmed&&o.date===day).concat((ctx.dailyBookings||[]).filter(o=>o.date===day),
        Object.entries(ctx.state).filter(([k,r])=>k.startsWith('order_')&&['reserved','paid','picked'].includes(r?.stage)&&r.date===day).map(([,r])=>r));
      list.push({date:day,time,booked:sum(planned,r=>r.count)});break;
    }
  }
  return {list,limit:rules.dayLimit,hourly:rules.limit,lead:rules.leadMinutes};
}
function rates(sent,label){
  return [...Map.groupBy(sent,label)].map(([name,group])=>{
    const won=group.filter(r=>r.confirmed).length;
    const waiting=group.filter(r=>r.state==='회신 대기'||r.state==='수정 요청').length;
    const closed=group.length-waiting;
    return {name,total:group.length,won,waiting,closed,rate:closed?Math.round(won/closed*100):null};
  }).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name));
}
const band=r=>r.amount<100000?'10만 원 미만':r.amount<500000?'10만 원 이상 50만 원 미만':'50만 원 이상';
function tasks(ctx,rows){
  return rows.filter(r=>r.confirmed&&(!r.done||r.balance!==0)).map(r=>{
    const start=r.leadMinutes==null?null:new Date((minute(r.date,r.time)-r.leadMinutes)*60000).toISOString().slice(0,16).replace('T',' ');
    const parts=r.lines?.filter(l=>!l.fee)||[r];
    const recipe=parts.flatMap(p=>(ctx.tables.원가||[]).filter(x=>x.메뉴===p.item).map(x=>({...x,units:p.count})));
    const materials=recipe.filter(x=>x.재료&&x.단위&&Number(x.사용수량)>0&&Number.isFinite(Number(x.사용수량)))
      .map(x=>x.재료+' '+Number((Number(x.사용수량)*x.units).toFixed(6))+' '+x.단위);
    const payment=r.payments?.find(p=>p.left>0);
    const due=r.balance>0?'안녕하세요. '+r.item+' '+(payment?.label||'잔금')+' '+won(payment?.left??r.balance)+(r.due?'의 '+r.due+' 입금 일정':' 입금 일정')+'을 확인 부탁드립니다. 감사합니다.':'';
    return {id:r.id,item:r.item,count:r.count,date:r.date,time:r.time,start,materials,missing:parts.some(p=>!recipe.some(x=>x.메뉴===p.item))||materials.length!==recipe.length,
      checked:r.steps||[],done:r.done,due:r.due,balance:r.balance,draft:due};
  }).sort((a,b)=>(a.start||a.date).localeCompare(b.start||b.date));
}
const expenseKey=s=>'expense:'+s.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g,'');
function recurring(events,today,used){
  const paid=events.filter(e=>e.actual&&e.kind==='지출'&&e.date<=today);
  const signals=[];
  for(const [id,items] of Map.groupBy(paid,e=>expenseKey(e.title))){
    if(id==='expense:')continue;
    const sorted=items.slice().sort((a,b)=>a.date.localeCompare(b.date)),last=sorted.at(-1);
    const byMonth=Map.groupBy(sorted,e=>e.date.slice(0,7));
    const duplicate=[...byMonth.values()].filter(group=>group.length>1).map(group=>group[0].date.slice(0,7));
    const months=[...byMonth.keys()].map(s=>+s.slice(0,4)*12+ +s.slice(5));
    let series=1;
    for(let j=months.length-1;j>0&&months[j]===months[j-1]+1;j--)series++;
    if(series<2&&!duplicate.length)continue;
    signals.push({title:last.title,id:last.id,amount:last.amount,series,duplicate,last:last.date,
      usage:used[id]||'',count:items.length});
  }
  return signals;
}
function target(today,rows,goal){
  const month=today.slice(0,7);
  if(!goal||goal.month!==month)return null;
  const delivered=rows.filter(r=>r.done?.startsWith(month));
  const missing=delivered.filter(r=>r.cost==null).length;
  const profit=missing?null:sum(delivered,r=>r.amount-r.cost)-goal.fixed;
  const gap=profit===null?null:Math.max(0,goal.net-profit);
  const avg=delivered.length&&!missing?Math.floor((profit+goal.fixed)/delivered.length):null;
  const unit=goal.unit??avg;
  return {...goal,explicit:goal.unit,avg,unit,missing,profit,gap,needed:gap===0?0:gap!==null&&unit>0?Math.ceil(gap/unit):null};
}
function risks(today,people){
  for(const c of people){
    c.alerts=[];
    if(c.next&&days(c.next,today)>=Math.ceil(c.cycle/2))c.alerts.push('예상일보다 '+days(c.next,today)+'일 지연');
    if(!c.open&&c.prior>=2&&c.recent*2<=c.prior)c.alerts.push('30일 주문일 '+c.prior+'일에서 '+c.recent+'일로 감소');
    if(c.issues>=2)c.alerts.push('불만 '+c.issues+'건');
    if(c.renewal&&c.renewal<today)c.alerts.push('재계약 예정일 '+c.renewal+' 경과');
  }
}
function patterns(group){
  const ready=group.filter(s=>s.closed>=5).sort((a,b)=>b.rate-a.rate);
  if(ready.length<2||ready[0].won<2||ready[0].rate===ready[1].rate)return null;
  return ready[0];
}
function weekly(ctx,data,rows,people,jobs,plans){
  const end=plus(ctx.today,-((new Date(ctx.today).getUTCDay()+6)%7)-1);
  function period(end){
    const start=plus(end,-6),delivered=rows.filter(r=>between(r.done,start,end));
    return {start,end,count:delivered.length,sales:sum(delivered,r=>r.amount),
      received:data.daily.finance?.lockedFrom>start?null:sum((data.daily.receipts||[]).filter(e=>between(e.date,start,end)),e=>e.delta)};
  }
  const actions=[];
  const add=(text,id,section)=>actions.push({text,id,section});
  const overdue=rows.filter(r=>r.balance>0&&r.due&&r.due<=ctx.today).sort((a,b)=>a.due.localeCompare(b.due));
  if(overdue.length)add(overdue[0].item+' 잔금 '+won(overdue[0].balance)+' 확인',overdue[0].id);
  const urgent=jobs.find(j=>!j.done&&(j.start||j.date).slice(0,10)<=plus(ctx.today,6));
  if(urgent)add(urgent.item+' 제작과 납품 확인',urgent.id);
  const follow=rows.find(r=>r.pending);
  if(follow)add(follow.item+' 견적 회신 확인',follow.id);
  const lost=people.find(p=>p.alerts.length);
  if(lost)add(lost.code+' '+lost.alerts[0],null,'고객');
  const next=people.find(p=>p!==lost&&p.next&&p.next<=plus(ctx.today,6));
  if(next)add(next.code+' 재주문 일정 검토',next.id,'고객');
  const review=plans.find(p=>p.usage!=='사용 중');
  if(review)add(review.title+' 고정비 점검',null,'고정비');
  const missing=rows.find(r=>r.done&&r.cost==null);
  if(missing)add(missing.item+' 원가 확인',missing.id);
  return {last:period(end),prior:period(plus(end,-7)),actions:actions.slice(0,3)};
}
function costOf(v){
  const consult=v.consult===undefined?0:v.consult,travel=v.travel===undefined?0:v.travel;
  check([v.material,v.minutes,v.revision,consult,travel,v.hour,v.extra].every(valid)&&v.minutes+v.revision+consult+travel<=600000,'재료비와 작업 시간, 수정 시간, 시급, 기타비용을 확인하세요. 해당 없으면 0으로 적으세요.');
  const labor=Number((BigInt(v.minutes+v.revision+consult+travel)*BigInt(v.hour)+59n)/60n);
  const total=v.material+labor+v.extra;
  check(valid(total),'주문별 원가는 1조 원 이내로 적어 주세요.');
  return total;
}
function modify(ctx,data,v){
  const d=data.daily;
  if(v.op==='goal'){
    check(valid(v.net)&&valid(v.fixed)&&(v.unit===null||valid(v.unit)&&v.unit>0),'목표 이익과 고정비, 한 건당 예상 이익을 확인하세요.');
    d.goal={month:ctx.today.slice(0,7),net:v.net,fixed:v.fixed,unit:v.unit};
  }else if(v.op==='retention'){
    const c=d.customers?.find(c=>c.code===v.code);
    check(c&&Number.isInteger(v.issues)&&v.issues>=0&&v.issues<=999&&(v.renewal===''||date(v.renewal)));
    c.issues=v.issues;c.renewal=v.renewal;
  }else if(v.op==='usage'){
    const event=d.finance?.events.find(e=>e.id===v.id&&e.actual&&e.kind==='지출');
    check(event&&['사용 중','미사용','확인 전'].includes(v.usage));
    const usage=d.usage??={};
    for(const key of Object.keys(usage))if(!d.finance.events.some(e=>expenseKey(e.title)===key))delete usage[key];
    usage[expenseKey(event.title)]=v.usage;
  }else{
    const o=data.orders.find(o=>o.id===v.id&&o.version===v.version&&!o.cancelled);
    check(o);
    const r=record(data,o);
    if(v.op==='tag'){
      check(typeof v.channel==='string'&&v.channel.length<=30&&!orders.contact(v.channel)&&!/[<>]/.test(v.channel));
      r.channel=v.channel.trim();
    }else if(v.op==='revision'){
      check(o.confirmed&&!r.delivered&&!o.pending,'납품 전 변경안이 없는 주문에서 기록하세요.');
      const current=r.rework;
      if(v.correct===true){
        const reason=typeof v.reason==='string'?v.reason.trim():'';
        check(current&&v.approved===true&&v.used===current.used&&Number.isInteger(v.count)&&v.count>=0&&v.count<current.used,
          '현재 횟수보다 작은 정수로 입력하고 내용을 확인하세요.');
        check(!o.billed||v.count>=current.free+o.billed,'고객이 승인한 추가 비용은 횟수 정정으로 취소할 수 없습니다.');
        check(reason&&reason.length<=80&&!orders.contact(reason)&&!/[<>]/.test(reason),'개인정보 없이 정정 사유를 80자까지 적어 주세요.');
        const log=current.corrections??=[];
        check(log.length<80,'정정 기록이 80건입니다. 기존 이력을 먼저 확인하세요.');
        log.push({date:ctx.today,before:current.used,after:v.count,reason});
        current.used=v.count;
      }else if(v.add===true){
        check(current&&current.used<999&&v.used===current.used,'현재 수정 횟수를 확인하세요.');
        current.used++;
      }else{
        check(!o.billed&&Number.isInteger(v.free)&&v.free>=0&&v.free<=999&&valid(v.price)&&v.price>0&&v.price<=1e9,'무료 횟수와 초과 단가를 확인하세요.');
        r.rework={...current,free:v.free,price:v.price,used:current?.used||0};
      }
    }else if(v.op==='cost'){
      check(o.confirmed);
      if(v.clear===true)delete r.expense;
      else r.expense={total:costOf(v),...(v.consult===undefined&&v.travel===undefined?{}:{consult:v.consult??0,travel:v.travel??0}),material:v.material,minutes:v.minutes,revision:v.revision,hour:v.hour,extra:v.extra};
    }else if(v.op==='step'){
      check(o.confirmed&&!r.delivered&&['준비물','제작'].includes(v.step)&&typeof v.checked==='boolean');
      const keys=new Set(r.steps||[]);
      if(v.checked)keys.add(v.step);else keys.delete(v.step);
      r.steps=[...keys];
    }else check(false);
    (d.records??={})[o.id]=r;
  }
  return {message:'이 가게에 반영했습니다.'};
}
function view(ctx,data,daily){
  const today=ctx.today,d=data.daily,receipts=d.finance?.events||[];
  const estimates=new Map(daily.finance.rows.map(r=>[r.id,r]));
  const byId=new Map(data.orders.map(o=>[o.id,o]));
  const rows=daily.ledger.rows.map(row=>{
    const o=byId.get(row.id),r=record(data,o),estimate=estimates.get(o.id);
    const labor=(ctx.tables.작업비||[]).find(a=>a.건번호===o.id);
    const revision=r.expense?.revision??(estimate?.cost!=null?Number(labor?.수정분):null);
    return {...row,lines:o.lines,steps:r.steps,leadMinutes:o.leadMinutes,count:o.count,revision,
      cost:estimate?.cost??null,channel:r.channel,rate:o.rate};
  });
  const people=customers(today,rows,daily.ledger.customers).sort((a,b)=>(a.next||'9999').localeCompare(b.next||'9999'));
  const sent=rows.filter(r=>r.sentAt);
  const dates=sent.map(r=>localDay(new Date(r.sentAt))).sort();
  const period=dates.length?dates[0]+' ~ '+dates.at(-1):null;
  const bands=rates(sent,band),types=rates(sent,r=>{
    if(!r.code)return '고객 코드 없음';
    const stamp=localDay(new Date(r.sentAt));
    return rows.some(o=>o.id!==r.id&&o.code===r.code&&o.done&&o.done<stamp)?'기존 고객':'첫 거래 후보';
  });
  const jobs=tasks(ctx,rows),plans=recurring(receipts,today,d.usage||{});
  const goal=target(today,rows,d.goal);
  risks(today,people);
  const channels=rates(sent.filter(r=>r.channel),r=>r.channel);
  const conditions=rates(sent,r=>band(r)+(r.rate?' / 급행':' / 기본'));
  const bestChannel=patterns(channels),bestOffer=patterns(conditions);
  const week=weekly(ctx,data,rows,people,jobs,plans);
  return {stock:advisor.purchase(ctx,data),pricing:advisor.pricing(ctx,data),today,people,bands,types,channels,conditions,jobs,plans,goal,bestChannel,bestOffer,week,period};
}
module.exports={view,modify,slots};
