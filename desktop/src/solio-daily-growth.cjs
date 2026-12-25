'use strict';
const {validDay,minute}=require('./solio-order-shop.cjs');
const advisor=require('./solio-daily-advisor.cjs');
const orders=require('./solio-studio-orders.cjs');
const {record,capture,keep}=require('./solio-daily-ledger.cjs');
const flow=require('./solio-studio-flow.cjs');
const {sold}=require('./solio-daily-fulfillment.cjs');
const {measure,recipes}=require('./solio-studio-production.cjs');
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
const say=d=>Number(d.slice(5,7))+'월 '+Number(d.slice(8))+'일';
const monthly=(m,today)=>(m.slice(0,4)===today.slice(0,4)?'':m.slice(0,4)+'년 ')+Number(m.slice(5,7))+'월';
function median(values){
  const sorted=[...values].sort((a,b)=>a-b),i=sorted.length>>1;
  return sorted.length%2?sorted[i]:Math.round((sorted[i-1]+sorted[i])/2);
}
// 뜸해진 손님인가. 앞 30일에 이틀 이상 주문했고, 최근 30일의 주문한 날과 주문 건수가 모두 절반 이하로 줄었을 때만 그렇게 본다.
// 하루에 여러 건을 맡긴 손님은 줄어든 것이 아니다. 글에 적을 건수도 여기서 함께 내어, 판정과 글이 서로 다른 셈을 하지 않게 한다
function slowing(today,done){
  const span=(from,to)=>{const list=done.filter(r=>between(r.done,plus(today,-from),plus(today,-to)));return {orders:list.length,days:new Set(list.map(r=>r.done)).size};};
  const was=span(59,30),now=span(29,0);
  return was.days>=2&&now.days*2<=was.days&&now.orders*2<=was.orders?{was:was.orders,now:now.orders}:null;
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
      revision:sum(done,r=>r.revision||0),issues:c.issues||0,renewal:c.renewal||'',asked:c.asked||'',slow:open?null:slowing(today,done)};
  });
}
// 되는 시간을 찾을 만큼 가게 규칙이 적혀 있는지. 모자라면 화면이 무엇을 적을지 보인다
function canOffer(ctx){
  try{
    const r=orders.settings(ctx);
    return r.leadMinutes!=null&&!!(r.hours||ctx.tables.예약가능?.length)&&!!(r.dayLimit||r.limit);
  }catch{return false;}
}
function slots(ctx,data,count,month=''){
  check(month===''||typeof month==='string'&&validDay(month+'-01'),'정기 견적의 달을 확인하세요.');
  check(Number.isInteger(count)&&count>0&&count<=999,'수량은 1부터 999 사이로 입력하세요.');
  const rules=orders.settings(ctx);
  check(rules.leadMinutes!=null&&(rules.hours||ctx.tables.예약가능?.length)&&(rules.dayLimit||rules.limit),
    '영업시간과 최소 준비시간, 제작 한도를 적어 두면 되는 시간을 찾아 드립니다.');
  const list=[],bookings=flow.schedule(data);
  const start=month&&month>ctx.today.slice(0,7)?month+'-01':ctx.today;
  for(let i=0;i<(month?31:14)&&list.length<5;i++){
    const day=plus(start,i);
    if(month&&day.slice(0,7)!==month)break;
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
  const recipeOf=recipes(ctx);
  return rows.filter(r=>r.confirmed&&(!r.done||r.balance!==0)).map(r=>{
    const start=r.leadMinutes==null?null:new Date((minute(r.date,r.time)-r.leadMinutes)*60000).toISOString().slice(0,16).replace('T',' ');
    // 일부를 먼저 건넨 주문은 남은 수량만 준비한다
    const parts=r.left?r.goods.filter(g=>g.left).map(g=>({item:g.item,count:g.left})):flow.goods(r);
    const recipe=parts.flatMap(p=>recipeOf(p.item).map(x=>({...x,units:p.count})));
    const sound=recipe.filter(x=>x.재료&&x.단위&&Number(x.사용수량)>0&&Number.isFinite(Number(x.사용수량)));
    // 여러 품목에 같은 재료가 들면 한 번에 합쳐 말한다. 적은 단위가 서로 다르면 살 재료와 같이 작은 단위로 말한다
    const materials=[...Map.groupBy(sound,x=>x.재료+' '+measure(x.단위)[0]).values()].map(all=>{
      const [first]=all,same=all.every(x=>x.단위===first.단위);
      return first.재료+' '+Number(all.reduce((n,x)=>n+Number(x.사용수량)*x.units*(same?1:Number(measure(x.단위)[1])),0).toFixed(6))+' '+(same?first.단위:measure(first.단위)[0]);
    });
    const due=!r.claim?'':'안녕하세요. '+r.item+' 주문의 '+r.claim.label+' '+won(r.claim.amount)+(r.claim.date>ctx.today?'을 '+say(r.claim.date)+'까지 보내 주시면 됩니다. 감사합니다.':
      '이 아직 확인되지 않아 연락드립니다. 보내 주시면 바로 확인하겠습니다. 감사합니다.');
    return {id:r.id,item:r.item,count:r.left??r.count,date:r.date,time:r.time,start,materials,missing:parts.some(p=>!recipeOf(p.item).length)||sound.length!==recipe.length,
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
  // 앞선 달에 건넨 것을 이달에 돌려드렸으면 이달의 이익에서 뺀다. 한 건에 남는 돈(avg)은 이달에 건넨 주문만으로 본다
  const own=missing?null:sum(delivered,r=>r.amount-r.cost),back=sum(rows.filter(r=>!delivered.includes(r)),r=>sum(r.sold.filter(x=>x.date?.startsWith(month)),x=>-x.amount));
  const profit=missing?null:own-back-goal.fixed;
  const gap=profit===null?null:Math.max(0,goal.net-profit);
  const avg=delivered.length&&!missing?Math.floor(own/delivered.length):null;
  const unit=goal.unit??avg;
  return {...goal,explicit:goal.unit,avg,unit,missing,back,profit,gap,needed:gap===0?0:gap!==null&&unit>0?Math.ceil(gap/unit):null};
}
function risks(today,people){
  for(const c of people){
    c.alerts=[];
    if(c.next&&days(c.next,today)>=Math.ceil(c.cycle/2))c.alerts.push('다시 주문할 때가 '+days(c.next,today)+'일 지남');
    if(c.slow)c.alerts.push('최근 30일 주문이 '+c.slow.was+'건에서 '+c.slow.now+'건으로 줄어듦');
    if(c.issues>=2)c.alerts.push('불만 '+c.issues+'건');
    if(c.renewal&&c.renewal<today)c.alerts.push('재계약하기로 한 날이 지남');
    c.call=reach(today,c);
  }
  people.sort((a,b)=>!a.call-!b.call||(a.next||'9999').localeCompare(b.next||'9999'));
}
// 지금 연락해 볼 까닭 하나. 오늘 목록도 이것만 줄로 세운다. 연락했다고 적은 손님은 한 달 동안,
// 다시 올 때가 한참 지난 손님은 더 올리지 않아 줄이 끝없이 남지 않는다
function reach(today,c){
  if(c.asked&&days(c.asked,today)<30)return null;
  if(between(c.renewal,plus(today,-30),today))return {why:'재계약하기로 한 날이 '+c.renewal+'입니다.',short:'재계약 '+c.renewal,
    draft:'안녕하세요. 지난번에 말씀하신 재계약 건으로 연락드립니다. 지금 조건 그대로 이어 가실지, 바꾸고 싶은 점이 있으신지 알려 주시면 준비하겠습니다. 감사합니다.'};
  const late=c.next?days(c.next,today):-1,back=late>=0&&late<=Math.max(30,c.cycle);
  if(c.open||!back&&!c.slow)return null;
  return {why:back?'보통 '+c.cycle+'일마다 주문하셨고, 지난 주문은 '+c.last+'입니다.':'최근 30일 주문이 그 앞 30일보다 줄었습니다. 지난 주문은 '+c.last+'입니다.',
    short:'지난 주문 '+c.last,draft:'안녕하세요. 지난번 '+c.item+', 마음에 드셨나요? 이번에도 필요하시면 원하시는 날짜를 알려 주세요. 되는 시간을 먼저 확인해 드리겠습니다.'};
}
function patterns(group){
  const ready=group.filter(s=>s.closed>=5).sort((a,b)=>b.rate-a.rate);
  if(ready.length<2||ready[0].won<2||ready[0].rate===ready[1].rate)return null;
  return ready[0];
}
function weekly(ctx,data,rows,people,jobs,plans){
  const end=plus(ctx.today,-((new Date(ctx.today).getUTCDay()+6)%7)-1);
  function period(end){
    const start=plus(end,-6),sold=rows.flatMap(r=>r.sold).filter(x=>between(x.date,start,end));
    return {start,end,count:rows.filter(r=>between(r.done,start,end)).length,sales:sum(sold.filter(x=>x.amount>0),x=>x.amount),back:sum(sold.filter(x=>x.amount<0),x=>-x.amount),
      received:data.daily.finance?.lockedFrom>start?null:sum((data.daily.receipts||[]).filter(e=>between(e.date,start,end)),e=>e.delta)};
  }
  const actions=[];
  const add=(text,id,section)=>actions.push({text,id,section});
  const overdue=rows.filter(r=>r.balance>0&&r.due&&r.due<=ctx.today).sort((a,b)=>a.due.localeCompare(b.due));
  if(overdue.length)add(overdue[0].item+' '+(overdue[0].claim?.label.replace('남은 금액','남은 돈')||'남은 돈')+' '+won(overdue[0].claim?.amount??overdue[0].balance)+' 받기',overdue[0].id);
  const urgent=jobs.find(j=>!j.done&&(j.start||j.date).slice(0,10)<=plus(ctx.today,6));
  if(urgent)add(urgent.item+' 만들어 건네기',urgent.id);
  const follow=rows.find(r=>r.step==='quiet');
  if(follow)add(follow.item+' 견적에 답이 왔는지 확인하기',follow.id);
  const lost=people.find(p=>p.call);
  if(lost)add(lost.code+' 손님께 연락하기',null,'고객');
  const next=people.find(p=>p!==lost&&between(p.next,ctx.today,plus(ctx.today,6)));
  if(next)add(next.code+' 손님 다음 주문 챙기기',next.id,'고객');
  const review=plans.find(p=>p.usage!=='사용 중');
  // 잇달아 두 달 넘게 낸 것만 다달이 나가는 돈이다. 한 달에 두 번 낸 것은 겹쳐 낸 것인지 보게 한다
  if(review)add(review.series>1?'다달이 나가는 '+review.title+' 아직 필요한지 보기':monthly(review.duplicate.at(-1),ctx.today)+'에 두 번 이상 나간 '+review.title+' 확인하기',null,'고정비');
  const missing=rows.find(r=>r.done&&r.cost==null);
  if(missing)add(missing.item+' 만드는 데 든 비용 적기',missing.id,'비용');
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
function modify(ctx,data,v,now){
  const d=data.daily;
  if(v.op==='goal'){
    check(valid(v.net)&&valid(v.fixed)&&(v.unit===null||valid(v.unit)&&v.unit>0),'목표 이익과 고정비, 한 건당 예상 이익을 확인하세요.');
    d.goal={month:ctx.today.slice(0,7),net:v.net,fixed:v.fixed,unit:v.unit};
  }else if(v.op==='retention'){
    const c=d.customers?.find(c=>c.code===v.code);
    check(c&&Number.isInteger(v.issues)&&v.issues>=0&&v.issues<=999&&(v.renewal===''||date(v.renewal)));
    c.issues=v.issues;c.renewal=v.renewal;
  }else if(v.op==='asked'){
    const c=d.customers?.find(c=>c.code===v.code);
    check(c&&v.approved===true);
    c.asked=ctx.today;
  }else if(v.op==='usage'){
    const event=d.finance?.events.find(e=>e.id===v.id&&e.actual&&e.kind==='지출');
    check(event&&['사용 중','미사용','확인 전'].includes(v.usage));
    const usage=d.usage??={};
    for(const key of Object.keys(usage))if(!d.finance.events.some(e=>expenseKey(e.title)===key))delete usage[key];
    usage[expenseKey(event.title)]=v.usage;
  }else{
    const o=data.orders.find(o=>o.id===v.id&&o.version===v.version&&!o.cancelled);
    check(o);
    const prior=v.op==='revision'?capture(data,o):null,r=record(data,o);
    if(v.op==='tag'){
      check(typeof v.channel==='string'&&v.channel.length<=30&&!orders.contact(v.channel)&&!/[<>]/.test(v.channel));
      r.channel=v.channel.trim();
    }else if(v.op==='revision'){
      check(o.confirmed&&!r.delivered&&!o.pending,'확정하고 아직 건네지 않은 주문에 적을 수 있습니다. 바꾸는 중인 조건이 있으면 먼저 정해 주세요.');
      const current=r.rework;
      if(v.correct===true){
        const reason=typeof v.reason==='string'?v.reason.trim():'';
        check(current&&v.approved===true&&v.used===current.used&&Number.isInteger(v.count)&&v.count>=0&&v.count<current.used,
          '지금 적힌 횟수보다 적게 적어 주세요.');
        check(!o.billed||v.count>=current.free+o.billed,'손님이 승인한 추가 비용이 있어 그 아래로는 줄일 수 없습니다.');
        check(reason&&reason.length<=80&&!orders.contact(reason)&&!/[<>]/.test(reason),'연락처 없이 고친 까닭을 80자 안에 적어 주세요.');
        const log=current.corrections??=[];
        check(log.length<80,'고친 기록이 80번을 넘었습니다. 앞의 기록을 확인해 주세요.');
        log.push({date:ctx.today,before:current.used,after:v.count,reason});
        current.used=v.count;
      }else if(v.add===true){
        check(current&&current.used<999&&v.used===current.used,'그사이 횟수가 바뀌었습니다. 다시 확인해 주세요.');
        current.used++;
      }else{
        check(!o.billed&&Number.isInteger(v.free)&&v.free>=0&&v.free<=999&&valid(v.price)&&v.price>0&&v.price<=1e9,'그냥 해 드리는 횟수와 한 번에 받을 금액을 확인하세요.');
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
    if(prior)keep(data,o,v.op,prior,now);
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
    return {...row,sold:sold(o,r),lines:o.lines,steps:r.steps,leadMinutes:o.leadMinutes,count:o.count,revision,
      cost:estimate?.cost??null,channel:r.channel,rate:o.rate};
  });
  const people=customers(today,rows,daily.ledger.customers).sort((a,b)=>(a.next||'9999').localeCompare(b.next||'9999'));
  const sent=rows.filter(r=>r.sentAt);
  const dates=sent.map(r=>localDay(new Date(r.sentAt))).sort();
  const period=dates.length?dates[0]+' ~ '+dates.at(-1):null;
  const bands=rates(sent,band),types=rates(sent,r=>{
    if(!r.code)return '손님을 적지 않음';
    const stamp=localDay(new Date(r.sentAt));
    return rows.some(o=>o.id!==r.id&&o.code===r.code&&o.done&&o.done<stamp)?'다시 온 손님':'처음 온 손님';
  });
  const jobs=tasks(ctx,rows),plans=recurring(receipts,today,d.usage||{});
  const goal=target(today,rows,d.goal);
  // 목표는 달마다 새로 정한다. 지난번에 적은 값은 화면이 칸에 미리 채우도록 함께 준다
  const before=d.goal&&!goal?{net:d.goal.net,fixed:d.goal.fixed,unit:d.goal.unit}:null;
  risks(today,people);
  const channels=rates(sent.filter(r=>r.channel),r=>r.channel);
  const conditions=rates(sent,r=>band(r)+(r.rate?', 급행':', 기본'));
  const bestChannel=patterns(channels),bestOffer=patterns(conditions);
  const week=weekly(ctx,data,rows,people,jobs,plans);
  return {today,people,bands,types,channels,conditions,jobs,plans,goal,before,bestChannel,bestOffer,week,period,offer:canOffer(ctx),stock:advisor.purchase(ctx,data),pricing:advisor.pricing(ctx,data)};
}
module.exports={view,modify,slots};
