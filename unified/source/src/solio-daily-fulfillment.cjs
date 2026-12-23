'use strict';
const {validDay}=require('./solio-order-shop.cjs');
const {quantity}=require('./solio-studio-production.cjs');
const check=(ok,msg='입력값과 최신 주문을 확인하세요.')=>{if(!ok)throw Error(msg);};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const won=n=>n.toLocaleString('ko-KR')+'원';
const day=d=>typeof d==='string'&&d>='2000-01-01'&&validDay(d);
const rec=(data,o)=>require('./solio-studio-flow.cjs').record(data,o);
const reason=v=>typeof v==='string'&&v.trim()&&v.length<=80&&!/[<>]/.test(v)&&!require('./solio-studio-orders.cjs').contact(v);
function risk(input,amount){
  if(!input)return null;
  const {spent,recovered}=input;
  check(money(spent)&&money(recovered)&&recovered<=spent,'회수 가능액은 이미 쓴 비용 이내로 적어 주세요.');
  const cost=spent-recovered;
  return {cost,loss:Math.max(0,cost-amount)};
}
module.exports={risk};

const products=o=>o.lines?o.lines.filter(x=>!x.fee):[o];
function goods(o,r){
  return products(o).map(({item,count,price},i)=>{
    const sent=r.delivered&&!r.closed?count:(r.parts||[]).reduce((n,x)=>n+x.qty[i],0);
    check(Number.isSafeInteger(sent)&&sent>=0&&sent<=count,'납품 수량 기록을 확인하세요.');
    return {item,count,price,left:count-sent};
  });
}
function remaining(o,r){
  if(!r.parts?.length||r.delivered)return o;
  const lines=goods(o,r).filter(g=>g.left).map(g=>({...g,count:g.left}));
  return {...o,...r.nextVisit,lines,count:lines.reduce((n,x)=>n+x.count,0)};
}
function schedule(o,r){
  if(!o.confirmed)return [o];
  if(!r.parts?.length)return [r.delivered&&r.done&&r.done!==o.date?{...o,date:r.done,time:''}:o];
  const visits=r.parts.map((x,i)=>({id:o.id+'-visit-'+i,date:x.date,time:'',count:x.qty.reduce((a,b)=>a+b,0),confirmed:true,actual:true}));
  if(!r.delivered)visits.push(remaining(o,r));
  return visits;
}
function part(ctx,data,o,r,v){
  const g=goods(o,r);
  check(!r.delivered&&day(v.date)&&v.date<=ctx.today&&(!r.parts?.length||v.date>=r.parts.at(-1).date),'실제 전달일을 이전 전달일부터 오늘까지로 확인하세요.');
  check(Array.isArray(v.qty)&&v.qty.length===g.length&&g.every((t,i)=>Number.isInteger(v.qty[i])&&v.qty[i]>=0&&v.qty[i]<=t.left),'품목별 남은 수량 이내로 적어 주세요.');
  check(v.qty.some(Boolean)&&g.some((t,i)=>t.left>v.qty[i]),'전부 전달한 경우 납품 완료를 사용하세요.');
  check(day(v.nextDate)&&v.nextDate>=v.date&&typeof v.nextTime==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.nextTime),'다음 전달 일정을 확인하세요.');
  const prior=r.nextVisit||o;
  (r.parts??=[]).push({date:v.date,qty:[...v.qty]});
  r.nextVisit={date:v.nextDate,time:v.nextTime};
  if(prior.date!==v.nextDate||prior.time!==v.nextTime){
    const all=data.orders.flatMap(t=>schedule(t,o===t?r:rec(data,t)));
    const {reason}=require('./solio-studio-orders.cjs').availability(ctx,all,remaining(o,r),false);
    check(!reason,reason);
  }
}
function finish(o,r,date,correct){
  if(!r.parts?.length)return;
  if(correct){
    check(!r.closed&&date>=r.parts.at(-2).date&&!r.returns?.length,'남은 주문 종료나 환불 기록, 앞선 납품일을 확인하세요.');
    r.parts.at(-1).date=date;
  }else{
    check(date>=r.parts.at(-1).date,'마지막 부분 납품일보다 이른 날짜입니다.');
    // A delivery entered late can precede a refund already recorded in the ledger.
    if(r.returns)r.returns=r.returns.map(x=>({...x,afterDelivery:x.date>date}));
    r.parts.push({date,qty:goods(o,r).map(t=>t.left)});
    delete r.nextVisit;
  }
}
Object.assign(module.exports,{goods,remaining,schedule,part,finish});

function reference(d,raw){
  check(typeof raw==='string'&&/^[a-z0-9-]{1,40}$/i.test(raw),'거래 번호는 영문, 숫자와 하이픈으로 40자까지 적어 주세요.');
  const ref=raw.toUpperCase();
  check(!(d.references||[]).includes(ref),'이미 기록한 거래 번호입니다.');
  (d.references??=[]).push(ref);
  return ref;
}
function post(ctx,data,o,r,{amount,date,op,ref,why},now){
  check(money(r.paid)&&money(amount)&&amount<=r.paid,'실제 받은 금액과 반환액을 확인하세요.');
  check(day(date)&&date<=ctx.today&&(!r.received||date>=r.received)&&
    (!data.daily.finance?.base||date>=data.daily.finance.base.date),'직전 입금과 잔고 기준일 이후 날짜를 확인하세요.');
  const before=r.paid;
  if(amount){
    require('./solio-daily-ledger.cjs').cash(data.daily,o.id,date,-amount);
    r.received=date;
    r.paid-=amount;
  }
  (r.history??=[]).push({op,before,after:r.paid,date,at:now,reason:why,ref});
  data.extended=true;
}
function settle(ctx,data,o,r,v,now){
  check(o.confirmed&&!o.pending&&v.approved===true&&reason(v.reason),'변경안과 정산 상태를 확인하고 사유를 80자 이내로 적으세요.');
  const why=v.reason.trim(),net=r.net??o.amount;
  if(v.op==='closeRest'){
    check(!r.delivered&&r.parts?.length&&money(r.paid)&&money(v.amount)&&v.amount<=net&&
      v.refund===Math.max(0,r.paid-v.amount),'합의한 최종 금액과 초과 입금 반환액을 대조하세요.');
    post(ctx,data,o,r,{amount:v.refund,date:ctx.today,op:v.op,why},now);
    r.closed={date:ctx.today,amount:v.amount,refund:v.refund,reason:why};
    r.net=v.amount;r.done=ctx.today;r.delivered=true;delete r.nextVisit;
  }else{
    const line=goods(o,r).find(l=>l.item===v.item);
    const returned=(r.returns||[]).filter(x=>x.item===v.item);
    check(line&&Number.isInteger(v.qty)&&v.qty>0&&v.qty+returned.reduce((s,x)=>s+x.qty,0)<=line.count-line.left,
      '실제로 전달한 상품에서 앞서 환불한 수량을 빼고 확인하세요.');
    const max=Math.round(line.price*v.qty*(100+(o.rate||0))/100);
    check(money(v.amount)&&v.amount>0&&v.amount<=Math.min(net,max)&&day(v.date)&&v.date>=(r.done||r.parts.at(-1).date),
      '실제 전달 이후의 환불일과 해당 수량의 금액을 확인하세요.');
    const ref=reference(data.daily,v.ref);
    post(ctx,data,o,r,{amount:v.amount,date:v.date,op:v.op,ref,why},now);
    (r.returns??=[]).push({qty:v.qty,item:v.item,amount:v.amount,date:v.date,ref,reason:why,afterDelivery:!!r.delivered});
    r.net=net-v.amount;
  }
  if(r.net===r.paid)r.due='';
}
function excess(ctx,data,o,r,v,amount,now){
  check(v.excess===amount&&v.refundChecked===true,'이미 받은 금액보다 적습니다. 실제 초과 입금 반환액을 대조하세요.');
  const ref=reference(data.daily,v.ref);
  post(ctx,data,o,r,{amount,date:ctx.today,op:'excess',ref,why:'변경 견적 초과 입금 반환'},now);
}
Object.assign(module.exports,{settle,excess});

function tier(item,input,prior){
  const v=input===undefined?prior:input;
  if(v==null)return null;
  check(Number.isInteger(v.min)&&v.min>=2&&v.min<=999&&money(v.regular)&&v.regular<=1e9&&
    money(v.sale)&&v.sale>0&&v.sale<v.regular,'할인 기준 수량, 정상가와 할인 단가를 확인하세요.');
  return {item,min:v.min,regular:v.regular,sale:v.sale};
}
function collect(ctx,data,v,now){
  const d=data.daily;
  check(v.approved===true&&day(v.date)&&v.date<=ctx.today&&money(v.amount)&&v.amount>0&&
    d.customers?.some(c=>c.code===v.code)&&Array.isArray(v.allocations)&&v.allocations.length>=2&&v.allocations.length<=120,
    '고객과 입금일, 금액을 확인하고 주문 두 건 이상을 선택하세요.');
  const ref=reference(d,v.ref);
  const ids=new Set();
  let sum=0;
  const ledger=require('./solio-daily-ledger.cjs');
  for(const a of v.allocations){
    const o=data.orders.find(o=>o.id===a?.id&&o.version===a.version);
    check(o?.confirmed&&!o.cancelled&&!ids.has(o.id)&&money(a.amount)&&a.amount>0,'중복이나 변경된 주문, 배분액을 확인하세요.');
    const r=rec(data,o);
    check(r.code===v.code&&a.amount<=(r.net??o.amount)-(r.paid??0),'고객 코드와 주문별 미수금을 확인하세요.');
    check(r.paid!=null||v.verifiedEmpty===true,'미확인 주문의 앞선 입금이 없는지 확인하세요.');
    ids.add(o.id);sum+=a.amount;
    ledger.modify(ctx,data,{op:'deposit',id:o.id,version:o.version,approved:true,amount:a.amount,received:v.date,due:r.due||''},now);
    rec(data,o).history.at(-1).ref=ref;
  }
  check(sum===v.amount,'배분 합계가 실제 입금액과 다릅니다.');
  data.extended=true;
  return {message:ids.size+'건에 '+won(sum)+'을 나눠 기록했습니다.'};
}
Object.assign(module.exports,{tier,collect});

function stock(ctx,data,v){
  const list=data.daily.purchases??=[];
  check(v.approved===true&&typeof v.ref==='string'&&/^[a-z0-9-]{1,40}$/i.test(v.ref),'발주 번호와 확인 표시를 점검하세요.');
  const ref=v.ref.toUpperCase(),row=list.find(x=>x.ref===ref);
  if(v.op==='buy'){
    const {item,unit,qty,eta}=v;
    check(!row&&reason(item)&&reason(unit)&&day(eta)&&quantity(qty)>0n,'재료, 단위, 발주 번호, 수량과 입고 예정일을 확인하세요.');
    const inv=inventory(ctx,item,unit);
    check(inv!=null,'재고표에서 재료의 이름과 단위를 먼저 확인하세요.');
    list.push({ref,item,unit,qty,eta,date:ctx.today,state:'ordered'});
  }else{
    check(row,'해당 발주를 찾을 수 없습니다.');
    if(v.op==='ship'&&row.state==='ordered')row.state='shipping';
    else if(v.op==='voidBuy'&&['ordered','shipping'].includes(row.state))row.state='cancelled';
    else if(v.op==='receive'&&['ordered','shipping'].includes(row.state)){
      const have=inventory(ctx,row.item,row.unit);
      check(have!=null&&typeof v.posted==='boolean','재고표와 대조해 입고분을 반영했는지 확인하세요.');
      row.received=ctx.today;
      row.state=v.posted?'posted':'received';
      row.base=String(have);
    }else if(v.op==='reconcile'&&row.state==='received')row.state='posted';
    else check(false,'이미 처리한 발주입니다.');
  }
  data.extended=true;
  return {message:'발주 기록을 저장했습니다. 재고표 원본과 거래처에는 변경을 보내지 않았습니다.'};
}
function inventory(ctx,item,u){
  const all=(ctx.tables.재고||[]).filter(r=>r.재료===item);
  return all.length===1&&all[0].단위===u?quantity(all[0].현재고):null;
}
function supplies(data,name,u,have){
  let incoming=0n,received=0n;
  for(const row of data.daily?.purchases||[]){
    if(row.item!==name||['posted','cancelled'].includes(row.state))continue;
    if(row.unit!==u||row.state==='received'&&String(have)!==row.base)return null;
    if(row.state==='received')received+=quantity(row.qty);
    else incoming+=quantity(row.qty);
  }
  return {incoming,received};
}
Object.assign(module.exports,{stock,supplies});

function monthEnd(data,v){
  const {code,month}=v;
  check(data.daily.customers?.some(c=>c.code===code)&&typeof month==='string'&&/^\d{4}-\d{2}$/.test(month)&&day(month+'-01'),'고객과 정산 월을 선택하세요.');
  const missing=[],lines=[];
  let opening=0n,sales=0n,paid=0n,refund=0n,correction=0n;
  function entry(date,kind,value){
    if(!day(date)||!Number.isSafeInteger(value)){missing.push('기록 날짜 또는 금액 확인 필요');return;}
    if(!value||date.slice(0,7)>month)return;
    const n=BigInt(value);
    if(date.slice(0,7)<month)opening+=kind==='sale'?n:-n;
    else if(kind==='sale')sales+=n;
    else if(kind==='correct')correction+=n;
    else if(n<0n)refund-=n;
    else paid+=n;
  }
  for(const o of data.orders){
    const r=rec(data,o);
    if(r.code!==code||!o.confirmed&&!o.cancelled)continue;
    const history=(r.history||[]).filter(h=>['deposit','payment','correct','closeRest','refundPart','excess'].includes(h.op));
    let running=0;
    for(const h of history){
      if((h.before??0)!==running)missing.push(o.item);
      entry(h.date,h.op==='correct'?'correct':'cash',h.after-(h.before??0));
      running=h.after;
    }
    if(o.cancelled&&r.paid==null&&!history.length)continue;
    if(r.paid==null||running!==r.paid)missing.push(o.item);
    if(o.cancelled){
      if(r.paid){
        if(!r.cancelDay||r.refunded==null){missing.push(o.item);continue;}
        entry(r.cancelDay,'cash',-r.refunded);
        entry(r.cancelDay,'sale',r.paid-r.refunded);
      }
    }else if(r.delivered){
      const later=(r.returns||[]).filter(x=>x.afterDelivery);
      entry(r.done,'sale',(r.net??o.amount)+later.reduce((s,x)=>s+x.amount,0));
      for(const x of later)entry(x.date,'sale',-x.amount);
    }
  }
  const closing=opening+sales-paid+refund-correction;
  lines.push(month+' 월말 정산  /  최종 납품일 기준','보관된 주문과 현재 고객 연결 기준입니다. 선입금은 음수로 표시합니다.');
  if(missing.length)return {text:lines.concat('입금일 또는 수금 이력이 부족해 합계를 보류했습니다. '+[...new Set(missing)].join(', ')).join('\n'),complete:false};
  lines.push('전월 이월  '+won(opening),'순매출  '+won(sales),'입금  '+won(paid),'실제 반환  '+won(refund),'입금 정정  '+won(correction),
    '다음 달 이월  '+won(closing)+(closing<0n?' (선입금)':closing>0n?' (미수금)':' (정산 완료)'));
  return {text:lines.join('\n'),complete:true,closing:String(closing)};
}
function profitability(data,code){
  let total=0,minutes=0,profit=0,margin=0,missing=0;
  for(const o of data.orders){
    const r=rec(data,o);
    if(!o.confirmed||!r.delivered||r.code!==code)continue;
    total++;
    const e=r.expense;
    if(!e||e.consult==null||e.travel==null||!(e.minutes+e.revision+e.consult+e.travel)){missing++;continue;}
    minutes+=e.minutes+e.revision+e.consult+e.travel;
    profit+=(r.net??o.amount)-e.total;
    margin+=(r.net??o.amount)-e.material-e.extra;
  }
  return {total,missing,minutes,profit:minutes?profit:null,hourly:minutes?Math.round(margin*60/minutes):null};
}
function forecast(v,amount){
  if(!v)return null;
  const {cost,minutes,hour}=v;
  check(money(cost)&&Number.isSafeInteger(minutes)&&minutes>0&&minutes<=600000&&money(hour)&&hour>0,'예상 비용, 작업 시간과 목표 시급을 확인하세요.');
  const target=Number(BigInt(cost)+(BigInt(hour)*BigInt(minutes)+59n)/60n);
  check(money(target),'목표 금액이 견적 한도를 넘습니다.');
  return {target,margin:amount-cost,hourly:Math.round((amount-cost)*60/minutes),difference:amount-target};
}
Object.assign(module.exports,{monthEnd,profitability,forecast});
