'use strict';
const {randomUUID}=require('node:crypto');
const {validDay}=require('./solio-order-shop.cjs');
const {production}=require('./solio-studio-production.cjs');
const {record}=require('./solio-daily-ledger.cjs');
const {title,installments,worth}=require('./solio-studio-flow.cjs');
const {made}=require('./solio-daily-fulfillment.cjs');
const money=n=>n.toLocaleString('ko-KR')+'원';
const check=(ok,msg='날짜와 금액을 다시 확인하세요.')=>{if(!ok)throw Error(msg);};
const day=s=>typeof s==='string'&&validDay(s)&&s>='2000-01-01';
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const name=s=>typeof s==='string'&&!!s.trim()&&s.length<=60&&!/[<>\p{Cc}]/u.test(s);
function scenario({price,count,cost,margin}){
  check(amount(price)&&price>0&&Number.isInteger(count)&&count>=1&&count<=999&&amount(cost)&&
    Number.isInteger(margin)&&margin>=0&&margin<=95,'수량과 금액, 목표 이익률 0~95%를 확인하세요.');
  const recommended=Math.ceil(cost*100/((100-margin)*count));
  return {profit:price*count-cost,recommended};
}
function snapshot(ctx,data){
  // 앞 판에서 「수제 쿠키 1개」로 만든 주문도 「수제 쿠키」와 함께 견준다
  const estimates=new Map(),orders=data.orders.filter(o=>o.confirmed),call=require('./solio-studio-orders.cjs').calls(ctx);
  production(ctx,orders,estimates);
  return orders.map(o=>{
    const r=record(data,o),e=estimates.get(o.id);
    const baseCost=r.expense?.total??e?.cost;
    const remake=require('./solio-daily-cycle.cjs').extra(r).cost;
    const cost=baseCost==null?null:baseCost+remake;
    const detail=r.expense?'직접 입력한 원가 '+money(baseCost):e?'재료 '+money(e.materials)+' / 작업과 수정 '+money(e.labor)+' / 기타 '+money(e.extra):'';
    // 품목이 여럿인 묶음은 한 품목의 주문과 섞어 견주지 않게 한 묶음으로 센다
    const kinds=made(o,r);
    return {id:o.id,version:o.version,item:call(title(o)),lines:o.lines,amount:worth(o,r),count:kinds.length>1?1:kinds[0].count,done:r.done||'',date:o.date,
      cost:amount(cost)?cost:null,breakdown:[detail,remake?'재제작 '+money(remake):''].filter(Boolean).join(' / '),
      payments:installments(o,r),paid:r.paid??null,due:r.due||''};
  });
}
function experiment(rows,v,today){
  const {item,title,a,b,c,d}=v;
  check(name(title)&&name(item)&&[a,b,c,d].every(day)&&a<=b&&b<c&&c<=d&&d<today&&
    Date.parse(b)-Date.parse(a)===Date.parse(d)-Date.parse(c),'같은 길이의 지난 두 기간을 겹치지 않게 지정하세요.');
  function totals(start,end){
    const selected=rows.filter(o=>o.item===item&&o.done>=start&&o.done<=end);
    check(selected.length,'두 기간에 모두 전달 완료한 해당 품목의 주문이 있어야 합니다.');
    const sales=selected.reduce((n,o)=>n+o.amount,0),count=selected.reduce((n,o)=>n+o.count,0);
    return {sales,count,profit:selected.every(o=>o.cost!==null)?sales-selected.reduce((n,o)=>n+o.cost,0):null};
  }
  return {item,title,a,b,c,d,first:totals(a,b),second:totals(c,d),asOf:today};
}
function modify(ctx,data,v){
  const f=data.daily.finance??={events:[],tests:[]};
  if(v.op==='balance'){
    check(Number.isSafeInteger(v.balance)&&Math.abs(v.balance)<=1e12&&day(v.date)&&v.date<=ctx.today);
    check(!f.lockedFrom||v.date>=f.lockedFrom,'지난 입금 기록을 정리한 기준일 이후를 선택하세요.');
    f.base={date:v.date,balance:v.balance};
  }else if(v.op==='clearOld'){
    check(v.approved===true&&f.base&&v.date===f.base.date);
    // 기준일과 같은 달에 받은 돈은 지우기 전에 합계만 남긴다. 이번 달 받은 돈(solio-daily-marks.cjs)이 정리한 만큼 줄어 보이지 않는다
    const all=data.daily.receipts||[],month=v.date.slice(0,7),gone=all.filter(e=>e.date<v.date&&e.date.startsWith(month));
    f.cleared={month,sum:(f.cleared?.month===month?f.cleared.sum:0)+gone.reduce((n,e)=>n+e.delta,0)};
    data.daily.receipts=all.filter(e=>e.date>=v.date);
    f.lockedFrom=v.date;
  }else if(v.op==='event'){
    check(f.base&&day(v.date)&&v.date>=f.base.date&&amount(v.amount)&&v.amount>0&&
      name(v.title)&&['수입','지출'].includes(v.kind)&&f.events.length<120,'기준일 이후의 일정과 양수 금액을 입력하세요. 최대 120개입니다.');
    check(!f.events.some(x=>x.date===v.date&&x.title===v.title&&x.kind===v.kind&&x.amount===v.amount),'같은 내역이 있습니다.');
    f.events.push({id:randomUUID(),date:v.date,kind:v.kind,title:v.title,amount:v.amount});
  }else if(v.op==='settle'){
    const entry=f.events.find(x=>x.id===v.id);
    check(entry&&entry.date<=ctx.today&&entry.date>=f.base.date&&!entry.actual&&v.approved===true,'처리 내역과 날짜를 확인하세요.');
    entry.actual=true;
  }else if(v.op==='trial'){
    check(f.tests.length<30,'실험은 30개까지 보관할 수 있습니다.');
    f.tests.push({...experiment(snapshot(ctx,data),v,ctx.today),id:randomUUID()});
  }else if(v.op==='remove'){
    check(['events','tests'].includes(v.list)&&f[v.list].some(x=>x.id===v.id)&&v.approved===true,'지울 기록을 확인하세요.');
    f[v.list]=f[v.list].filter(x=>x.id!==v.id);
  }else check(false);
  return {message:'가격이나 원본 장부를 변경하지 않고 저장했습니다.'};
}
function view(ctx,data){
  const f=data.daily.finance||{events:[],tests:[]},rows=snapshot(ctx,data),alerts=[],flow=[],omitted=[];
  let short=null,late=0;
  for(const o of rows){
    if(!o.done&&o.cost!==null&&o.amount<o.cost)alerts.push(o.item+'  '+o.id+' / 예상 손실 '+money(o.cost-o.amount));
  }
  if(f.base){
    const events=[],name=id=>rows.find(o=>o.id===id)?.item||data.orders.find(o=>o.id===id)?.item||'지운 주문';
    for(const e of f.events){
      if(e.date<f.base.date)continue;
      if(!e.actual&&e.date<ctx.today&&e.kind==='수입')continue;
      events.push({...e,delta:e.kind==='수입'?e.amount:-e.amount});
    }
    const overdue=f.events.filter(e=>!e.actual&&e.date>=f.base.date&&e.date<ctx.today);
    late=overdue.length;
    if(overdue.length)alerts.unshift('처리 여부를 확인할 지난 수입과 지출 '+overdue.length+'건');
    for(const e of data.daily.receipts||[])if(e.date>=f.base.date&&e.delta)
      events.push({...e,title:name(e.id)+(e.delta>0?' 받은 돈':' 돌려주거나 고친 돈'),actual:true,order:e.id});
    for(const o of rows){
      if(o.paid===o.amount)continue;
      if(o.payments?.length&&o.paid!=null){
        if(o.payments.some(p=>p.left&&p.date<ctx.today))omitted.push(o.id);
        for(const p of o.payments)if(p.left&&p.date>=ctx.today)
          events.push({title:o.item+' '+p.label,date:p.date,delta:p.left,order:o.id});
        continue;
      }
      if(o.paid==null||!o.due||o.due<ctx.today){omitted.push(o.id);continue;}
      events.push({title:o.item+' 남은 돈',date:o.due,delta:o.amount-o.paid,order:o.id});
    }
    let balance=f.base.balance;
    for(const [date,items] of Map.groupBy(events.sort((a,b)=>a.date.localeCompare(b.date)),e=>e.date)){
      const delta=items.reduce((a,b)=>a+b.delta,0);
      balance+=delta;
      flow.push({date,delta,balance,items:items.map(v=>({title:v.title,delta:v.delta,actual:!!v.actual,...(v.order?{order:v.order}:{})}))});
    }
    const prior=flow.filter(x=>x.date<ctx.today).at(-1)?.balance??f.base.balance;
    const shortage=[...(flow.some(x=>x.date===ctx.today)?[]:[{date:ctx.today,balance:prior}]),...flow.filter(x=>x.date>=ctx.today)].find(x=>x.balance<0);
    if(shortage)short={date:shortage.date,balance:shortage.balance};
    if(shortage)alerts.unshift(shortage.date+' 예상 잔액 '+money(shortage.balance)+' / 지급 일정 확인');
  }
  return {...f,rows,alerts,flow,omitted,oldCount:f.base?(data.daily.receipts||[]).filter(x=>x.date<f.base.date).length:0,today:ctx.today,shortage:short,overdue:late};
}
module.exports={view,modify,experiment,scenario};
